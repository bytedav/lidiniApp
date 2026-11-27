import express from 'express';
import {
  getEvolutionConfig,
  normalizeEvolutionInstanceName,
  createOrFetchEvolutionInstance,
  fetchEvolutionQrCode,
  getEvolutionConnectionState,
  findEvolutionGoInstance,
  ensureEvolutionAdvancedSettings,
  hasAllRequiredEvolutionEvents,
  setEvolutionWebhook,
} from '../../chatbot/evolutionClient';
import type { ChatbotConfigRecord } from '../../chatbot/chatbotStoreRepo';
import {
  getActiveTypingConversationIds,
  publishStoreEvent,
  subscribeStoreEvents,
} from '../../chatbot/chatbotRealtime';
import {
  domainEventBus,
  invalidateStoreFeatureFlagsCache,
  sendWithConditionalEtag,
} from '../../core';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  autoResumeExpiredConversations,
  getAgentConfigForStore,
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  listConversationsForStore,
  listTagsForStore,
  normalizeExcludedPhonesList,
  normalizeSellerResumeMode,
  normalizeSellerWhenOccurs,
  reactivatePausedConversations,
  saveAgentConfigForStore,
  syncAutoResumeForChangedPauseRulesInRepo,
  syncExcludedConversationsToPersonal,
  updateChatbotConfig,
  updateSellerConfig,
} from './chatbotRepo';
import {
  updateExcludedPhonesRequestSchema,
  updateSellerConfigRequestSchema,
} from './chatbotSchemas';
import {
  LIVE_STATUS_CHECK_INTERVAL_MS,
  QR_RENEW_COOLDOWN_MS,
  QR_STALE_RENEW_MS,
  buildWebhookUrl,
  cancelAllChatbotDebounceForStore,
  invalidateAllChatbotRuntimeCaches,
  isSameQrPayload,
  type ChatbotRuntime,
} from './chatbotRuntime';

export function registerChatbotChannelRoutes(router: express.Router, runtime: ChatbotRuntime) {
  const {
    prisma,
    lastLiveStatusCheckByStore,
    lastQrResetAttemptAtByStore,
    qrRenewInFlightByStore,
    invalidateStoreCache,
    runChatbotRetentionCleanup,
    cancelPendingDebounceForExcludedPhones,
    markStoreConnected,
    shouldSyncEvolutionWebhook,
    markEvolutionWebhookSynced,
    clearDisconnectedInstanceConfig,
    unlinkAndDeleteInstance,
    verifyOrRecoverWhatsappConnection,
    renewStoreQrSession,
    resolveAuthorizedStoreLite,
  } = runtime;

  router.get('/events', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const unsubscribe = subscribeStoreEvents(authCtx.store.id, res);
      req.on('close', () => {
        unsubscribe();
      });
    } catch {
      if (!res.headersSent) res.status(500).end();
    }
  });

  router.get('/status', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;
      const evoCfg = getEvolutionConfig();

      void runChatbotRetentionCleanup(false).catch(() => {});

      const rawLimit = Number(req.query.messagesLimit);
      const messagesLimit =
        Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.max(Math.trunc(rawLimit), 1), 150) : 1;

      let [cfg, conversations, tags] = await Promise.all([
        getOrCreateChatbotConfig(prisma, store.id),
        listConversationsForStore(prisma, store.id, { messagesLimit }),
        listTagsForStore(prisma, store.id),
      ]);

      const shouldAutoResume = cfg.isEnabled && cfg.sellerActive && cfg.channels.whatsapp;
      const nowMs = Date.now();
      const normalizedExcluded = normalizeExcludedPhonesList(cfg.excludedPhones);

      // Persistir auto-resume y exclusiones en segundo plano sin bloquear la respuesta GET del inbox.
      if (shouldAutoResume) {
        void autoResumeExpiredConversations(prisma, store.id, cfg.excludedPhones).catch(() => {});
      }
      if (normalizedExcluded.length > 0) {
        void syncExcludedConversationsToPersonal(prisma, store.id, normalizedExcluded).catch(() => {});
      }

      if (shouldAutoResume || normalizedExcluded.length > 0) {
        conversations = conversations.map((c) => {
          if (c.completed) return c;
          const isExcluded =
            normalizedExcluded.length > 0 &&
            isPhoneExcludedFromBot(normalizedExcluded, c.customerPhone, c.realPhone);
          if (isExcluded && (c.mode !== 'PERSONAL' || c.autoResumeAt !== null)) {
            return { ...c, mode: 'PERSONAL', autoResumeAt: null };
          }
          if (
            shouldAutoResume &&
            !isExcluded &&
            c.mode === 'PERSONAL' &&
            c.autoResumeAt &&
            new Date(c.autoResumeAt).getTime() <= nowMs
          ) {
            return { ...c, mode: 'IA', pauseReason: null, autoResumeAt: null };
          }
          return c;
        });
      }

      if (
        cfg.connectionStatus === 'disconnected' &&
        (cfg.evolutionInstanceName || cfg.connectedPhone)
      ) {
        const staleInstance = cfg.evolutionInstanceName;
        cfg = {
          ...cfg,
          evolutionInstanceName: null,
          connectedPhone: null,
          lastQrCode: null,
          lastQrAt: null,
        };
        void unlinkAndDeleteInstance(store.id, staleInstance).catch(() => {});
      }

      if (
        evoCfg.isConfigured &&
        cfg.evolutionInstanceName &&
        cfg.connectionStatus !== 'disconnected'
      ) {
        const lastCheck = lastLiveStatusCheckByStore.get(store.id) || 0;
        const shouldCheckLive =
          cfg.connectionStatus !== 'connected' ||
          Date.now() - lastCheck > LIVE_STATUS_CHECK_INTERVAL_MS;
        if (shouldCheckLive) {
          lastLiveStatusCheckByStore.set(store.id, Date.now());
          const instanceName = cfg.evolutionInstanceName;
          const webhookTarget = buildWebhookUrl(store.id, req);
          void (async () => {
            try {
              const liveState = await getEvolutionConnectionState(instanceName);
              if (liveState.notFound) {
                if (cfg.connectionStatus === 'connected') {
                  await verifyOrRecoverWhatsappConnection({
                    store,
                    instanceName,
                    webhookUrl: webhookTarget.webhookUrl,
                    reason: 'status_poll',
                  });
                } else {
                  await clearDisconnectedInstanceConfig(store.id);
                }
                return;
              }
              if (liveState.ok && liveState.state) {
                if (liveState.state === 'open') {
                  const needsConnectUpdate = cfg.connectionStatus !== 'connected';
                  const needsPhoneSync = Boolean(
                    liveState.phone && liveState.phone !== cfg.connectedPhone
                  );
                  if (needsConnectUpdate) {
                    markStoreConnected(store.id);
                  }
                  if (needsConnectUpdate || needsPhoneSync) {
                    const nextCfg = await updateChatbotConfig(prisma, store.id, {
                      connectionStatus: 'connected',
                      hasConnectedBefore: true,
                      connectedPhone: liveState.phone || cfg.connectedPhone || null,
                      lastQrCode: null,
                      disconnectNotifiedAt: null,
                    });
                    publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
                  }
                  const summary = await findEvolutionGoInstance(instanceName).catch(() => null);
                  if (
                    webhookTarget.isReachable &&
                    shouldSyncEvolutionWebhook(store.id, webhookTarget.webhookUrl)
                  ) {
                    const registeredWebhook = summary?.webhook || liveState.webhook || null;
                    const missingEvents = summary
                      ? !hasAllRequiredEvolutionEvents(summary.events)
                      : false;
                    if (registeredWebhook !== webhookTarget.webhookUrl || missingEvents) {
                      await setEvolutionWebhook(instanceName, webhookTarget.webhookUrl).catch(
                        () => {}
                      );
                    }
                    markEvolutionWebhookSynced(store.id, webhookTarget.webhookUrl);
                  }
                  if (summary && (!summary.ignoreGroups || !summary.ignoreStatus)) {
                    await ensureEvolutionAdvancedSettings(instanceName, summary.id).catch(
                      () => false
                    );
                  }
                } else if (liveState.state === 'close' && cfg.connectionStatus === 'connected') {
                  await verifyOrRecoverWhatsappConnection({
                    store,
                    instanceName,
                    webhookUrl: webhookTarget.webhookUrl,
                    reason: 'status_poll',
                  });
                }
              }
            } catch {
              /* ignore background check failure */
            }
          })();
        }
      }

      return sendWithConditionalEtag(req, res, {
        success: true,
        evolutionConfigured: evoCfg.isConfigured,
        config: cfg,
        conversations,
        tags,
        typingConversationIds: getActiveTypingConversationIds(store.id),
      });
    } catch (err: any) {
      console.error('[Chatbot /status]', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error cargando estado del chatbot' });
    }
  });

  router.post('/connect', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, store.id);
      const evoCfg = getEvolutionConfig();

      if (!evoCfg.isConfigured) {
        return res.status(400).json({
          success: false,
          evolutionConfigured: false,
          error:
            'Evolution Go aún no está configurado en el servidor (EVOLUTION_GO_URL y EVOLUTION_GO_API_KEY).',
        });
      }

      const instanceName =
        cfg.evolutionInstanceName || normalizeEvolutionInstanceName(store.username || store.id);

      const { webhookUrl, isReachable } = buildWebhookUrl(store.id, req);
      if (!isReachable) {
        console.warn(
          `[Chatbot Webhook] Atención: no se detectó URL pública alcanzable para este backend (fallback actual: ${webhookUrl.split('?')[0]}). Configura WEBHOOK_BASE_URL o abre el panel desde el dominio desplegado de este servidor.`
        );
      }

      lastQrResetAttemptAtByStore.set(store.id, Date.now());
      const evoRes = await createOrFetchEvolutionInstance(instanceName, webhookUrl);

      if (!evoRes.ok) {
        await clearDisconnectedInstanceConfig(store.id);
        return res.status(502).json({
          success: false,
          error: evoRes.error || 'No se pudo iniciar la instancia en Evolution Go',
        });
      }

      if (evoRes.state === 'open') {
        markStoreConnected(store.id);
        cfg = await updateChatbotConfig(prisma, store.id, {
          evolutionInstanceName: instanceName,
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          connectedPhone: evoRes.phone || null,
          lastQrCode: null,
          disconnectNotifiedAt: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
        return res.json({ success: true, config: cfg, qr: null });
      }

      const qrPayload = evoRes.qrBase64 || evoRes.qrCode || null;
      cfg = await updateChatbotConfig(prisma, store.id, {
        evolutionInstanceName: instanceName,
        connectionStatus: 'qr',
        connectedPhone: null,
        lastQrCode: qrPayload,
        lastQrAt: qrPayload ? new Date() : null,
      });
      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });

      return res.json({
        success: true,
        config: cfg,
        qrBase64: evoRes.qrBase64 || null,
        qrCode: evoRes.qrCode || null,
      });
    } catch (err: any) {
      console.error('[Chatbot /connect]', err);
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al vincular WhatsApp' });
    }
  });

  router.get('/qr', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;

      let cfg = await getOrCreateChatbotConfig(prisma, store.id);
      const evoCfg = getEvolutionConfig();
      if (!evoCfg.isConfigured) {
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }
      if (!cfg.evolutionInstanceName) {
        if (cfg.connectionStatus === 'qr' || cfg.connectionStatus === 'connecting') {
          cfg = await clearDisconnectedInstanceConfig(store.id);
        }
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }

      const inFlight = qrRenewInFlightByStore.get(store.id);
      if (inFlight) {
        const renewed = await inFlight;
        return res.json({ success: true, ...renewed });
      }

      const stateRes = await getEvolutionConnectionState(cfg.evolutionInstanceName);
      if (stateRes.notFound) {
        const resetCfg = await clearDisconnectedInstanceConfig(store.id);
        return res.json({ success: true, config: resetCfg, qrBase64: null, qrCode: null });
      }
      if (stateRes.ok && stateRes.state === 'open') {
        markStoreConnected(store.id);
        if (
          cfg.connectionStatus !== 'connected' ||
          (stateRes.phone && stateRes.phone !== cfg.connectedPhone) ||
          cfg.lastQrCode
        ) {
          cfg = await updateChatbotConfig(prisma, store.id, {
            connectionStatus: 'connected',
            hasConnectedBefore: true,
            connectedPhone: stateRes.phone || cfg.connectedPhone || null,
            lastQrCode: null,
            disconnectNotifiedAt: null,
          });
          publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
        }
        return res.json({ success: true, config: cfg, connected: true });
      }

      if (cfg.connectionStatus === 'connected') {
        return res.json({ success: true, config: cfg, connected: true });
      }

      if (!stateRes.ok) {
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }

      if (stateRes.state === 'connecting' || stateRes.loggedIn) {
        return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
      }

      const qrRes = await fetchEvolutionQrCode(cfg.evolutionInstanceName);
      if (qrRes.notFound) {
        const resetCfg = await clearDisconnectedInstanceConfig(store.id);
        return res.json({ success: true, config: resetCfg, qrBase64: null, qrCode: null });
      }

      const latestBeforeWrite = await getOrCreateChatbotConfig(prisma, store.id);
      if (latestBeforeWrite.connectionStatus === 'connected') {
        return res.json({ success: true, config: latestBeforeWrite, connected: true });
      }
      if (!latestBeforeWrite.evolutionInstanceName || latestBeforeWrite.connectionStatus === 'disconnected') {
        return res.json({ success: true, config: latestBeforeWrite, qrBase64: null, qrCode: null });
      }

      const fetchedPayload = qrRes.qrBase64 || qrRes.qrCode || null;
      const lastQrAtMs = latestBeforeWrite.lastQrAt
        ? new Date(latestBeforeWrite.lastQrAt).getTime()
        : 0;
      const qrAgeMs =
        Number.isFinite(lastQrAtMs) && lastQrAtMs > 0 ? Date.now() - lastQrAtMs : Infinity;
      const sameAsExisting = isSameQrPayload(
        latestBeforeWrite.lastQrCode,
        qrRes.qrBase64,
        qrRes.qrCode
      );

      if (fetchedPayload && !sameAsExisting) {
        cfg = await updateChatbotConfig(prisma, store.id, {
          connectionStatus: 'qr',
          lastQrCode: fetchedPayload,
          lastQrAt: new Date(),
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
        return res.json({
          success: true,
          config: cfg,
          qrBase64: qrRes.qrBase64 || null,
          qrCode: qrRes.qrCode || null,
        });
      }

      if (fetchedPayload && sameAsExisting && qrAgeMs < QR_STALE_RENEW_MS) {
        if (latestBeforeWrite.connectionStatus !== 'qr') {
          cfg = await updateChatbotConfig(prisma, store.id, { connectionStatus: 'qr' });
        } else {
          cfg = latestBeforeWrite;
        }
        return res.json({
          success: true,
          config: cfg,
          qrBase64: qrRes.qrBase64 || null,
          qrCode: qrRes.qrCode || null,
        });
      }

      const lastResetMs = lastQrResetAttemptAtByStore.get(store.id) || 0;
      if (Date.now() - lastResetMs >= QR_RENEW_COOLDOWN_MS) {
        const { webhookUrl } = buildWebhookUrl(store.id, req);
        const renewed = await renewStoreQrSession({
          storeId: store.id,
          storeUsername: store.username,
          cfg: latestBeforeWrite,
          webhookUrl,
        });
        return res.json({ success: true, ...renewed });
      }

      if (latestBeforeWrite.lastQrCode && (!fetchedPayload || qrAgeMs >= QR_STALE_RENEW_MS)) {
        cfg = await updateChatbotConfig(prisma, store.id, {
          connectionStatus: 'qr',
          lastQrCode: null,
          lastQrAt: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: cfg });
      }

      return res.json({ success: true, config: cfg, qrBase64: null, qrCode: null });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando QR' });
    }
  });

  router.post('/disconnect', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;

      const cfg = await getOrCreateChatbotConfig(prisma, store.id);
      const updated = await unlinkAndDeleteInstance(store.id, cfg.evolutionInstanceName);

      return res.json({ success: true, config: updated });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al desvincular WhatsApp' });
    }
  });

  router.put('/excluded-phones', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;

      const parsed = updateExcludedPhonesRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'El formato de números excluidos no es válido',
        });
      }

      const normalizedPhones = normalizeExcludedPhonesList(parsed.data.excludedPhones);
      const nextCfg = await updateChatbotConfig(prisma, store.id, {
        excludedPhones: normalizedPhones,
      });

      cancelPendingDebounceForExcludedPhones(store.id, normalizedPhones);
      const personalConversationIds = await syncExcludedConversationsToPersonal(
        prisma,
        store.id,
        normalizedPhones
      );

      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      for (const convId of personalConversationIds) {
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: convId,
          patch: { mode: 'PERSONAL', autoResumeAt: null },
        });
      }

      return res.json({ success: true, config: nextCfg, personalConversationIds });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error guardando números excluidos',
      });
    }
  });

  router.put('/seller-config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store, auth } = authCtx;

      const parsedBody = updateSellerConfigRequestSchema.safeParse(req.body || {});
      const body = parsedBody.success ? parsedBody.data : req.body || {};
      const patchInput: {
        sellerActive?: boolean;
        channels?: Record<string, boolean>;
        rules?: Record<string, string>;
      } = {};

      if (typeof body.sellerActive === 'boolean') {
        patchInput.sellerActive = body.sellerActive;
      }
      if (body.channels && typeof body.channels === 'object') {
        const cleanChannels: Record<string, boolean> = {};
        if (typeof body.channels.whatsapp === 'boolean') {
          cleanChannels.whatsapp = body.channels.whatsapp;
        }
        patchInput.channels = cleanChannels;
      }
      if (body.rules && typeof body.rules === 'object') {
        const cleanRules: Record<string, string> = {};
        const allowedRuleKeys = [
          'manualResumeMode',
          'handoffWhenOccurs',
          'handoffResumeMode',
          'saleWhenOccurs',
          'cellReplyWhenOccurs',
          'cellReplyResumeMode',
          'historyWhenOccurs',
          'historyResumeMode',
        ];
        for (const key of allowedRuleKeys) {
          if (typeof body.rules[key] === 'string' && body.rules[key].trim()) {
            const rawVal = body.rules[key].trim().slice(0, 120);
            cleanRules[key] = key.endsWith('WhenOccurs')
              ? normalizeSellerWhenOccurs(rawVal)
              : normalizeSellerResumeMode(rawVal);
          }
        }
        patchInput.rules = cleanRules;
      }

      const prevCfg = await getOrCreateChatbotConfig(prisma, store.id);
      const nextCfg: ChatbotConfigRecord = await updateSellerConfig(prisma, store.id, patchInput);
      const syncedAutoResumes = await syncAutoResumeForChangedPauseRulesInRepo(prisma, store.id, {
        prevRules: prevCfg.rules,
        nextRules: nextCfg.rules,
        excludedPhones: nextCfg.excludedPhones,
      });

      if (typeof patchInput.rules?.handoffWhenOccurs === 'string') {
        try {
          const currentBundle = await getAgentConfigForStore(
            prisma,
            store.id,
            store.businessName,
            store.username
          );
          const nextPause = nextCfg.rules.handoffWhenOccurs !== 'No se pausa por este motivo';
          const draftDiffers = currentBundle.messages.pauseOnTransfer !== nextPause;
          const publishedDiffers = Boolean(
            currentBundle.publishedSnapshot &&
              currentBundle.publishedSnapshot.messages.pauseOnTransfer !== nextPause
          );
          if (draftDiffers || publishedDiffers) {
            await saveAgentConfigForStore(prisma, store.id, {
              storeName: store.businessName,
              storeSlug: store.username,
              patch: {
                messages: {
                  ...currentBundle.messages,
                  pauseOnTransfer: nextPause,
                },
              },
              publish: Boolean(currentBundle.publishedSnapshot),
            });
          }
        } catch {
          /* non-fatal sync */
        }
      }

      invalidateStoreCache(store.id);
      invalidateAllChatbotRuntimeCaches(store.id);
      invalidateStoreContextCache(store.id);
      if (typeof patchInput.sellerActive === 'boolean') {
        invalidateStoreFeatureFlagsCache(store.id);
      }
      if (!nextCfg.isEnabled || !nextCfg.sellerActive || !nextCfg.channels.whatsapp) {
        cancelAllChatbotDebounceForStore(store.id);
      }

      const resumedIds =
        nextCfg.isEnabled && nextCfg.sellerActive && nextCfg.channels.whatsapp
          ? await autoResumeExpiredConversations(prisma, store.id, nextCfg.excludedPhones)
          : [];
      const resumedSet = new Set(resumedIds);

      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      for (const convId of resumedIds) {
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: convId,
          patch: { mode: 'IA', pauseReason: null, autoResumeAt: null },
        });
      }
      for (const item of syncedAutoResumes) {
        if (resumedSet.has(item.conversationId)) continue;
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: item.conversationId,
          patch: { autoResumeAt: item.autoResumeAt },
        });
      }

      void domainEventBus.emit(
        'agent.config_changed',
        {
          storeId: store.id,
          scope: 'seller_config',
          sellerActive: nextCfg.sellerActive,
          actor: auth.user?.email || 'owner',
          changedAt: new Date().toISOString(),
        },
        'chatbot'
      );

      return res.json({ success: true, config: nextCfg });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error guardando configuración del vendedor',
      });
    }
  });

  router.post('/seller-config/reactivate-paused', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store, auth } = authCtx;

      const nextCfg = await updateSellerConfig(prisma, store.id, { sellerActive: true });
      const reactivatedIds = await reactivatePausedConversations(
        prisma,
        store.id,
        nextCfg.excludedPhones
      );

      invalidateStoreCache(store.id);
      invalidateStoreFeatureFlagsCache(store.id);
      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      for (const convId of reactivatedIds) {
        publishStoreEvent({
          type: 'conversation:updated',
          storeId: store.id,
          conversationId: convId,
          patch: { mode: 'IA', autoResumeAt: null },
        });
      }

      void domainEventBus.emit(
        'agent.config_changed',
        {
          storeId: store.id,
          scope: 'seller_config',
          sellerActive: true,
          actor: auth.user?.email || 'owner',
          changedAt: new Date().toISOString(),
        },
        'chatbot'
      );

      return res.json({ success: true, config: nextCfg, reactivatedIds });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error reactivando conversaciones pausadas',
      });
    }
  });
}
