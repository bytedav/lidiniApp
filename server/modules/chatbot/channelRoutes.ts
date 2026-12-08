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
import {
  DEFAULT_META_CLOUD_API_VERSION,
  META_CLOUD_PROVIDER_KEY,
  buildStoredMetaIntegrationConfigJson,
  exchangeMetaEmbeddedSignupCode,
  extractMetaConfigFromIntegrationJson,
  getGlobalMetaCloudConfig,
  listMetaWabaPhoneNumbers,
  normalizeMetaPhoneNumber,
  resolveStoreMetaCloudConfig,
  resolveWhatsappTransportForStore,
  subscribeMetaAppToWaba,
  triggerMetaCoexistenceInitialSync,
  verifyMetaCredentials,
} from '../../chatbot/metaCloudClient';
import type { ChatbotConfigRecord } from '../../chatbot/chatbotStoreRepo';
import {
  getActiveTypingConversationIds,
  publishStoreEvent,
  subscribeStoreEvents,
} from '../../chatbot/chatbotRealtime';
import {
  domainEventBus,
  invalidateStoreFeatureFlagsCache,
  maskSecretValue,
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
  metaCloudConfigRequestSchema,
  metaEmbeddedSignupRequestSchema,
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
  resolveWebhookBaseUrl,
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

      const transport = await resolveWhatsappTransportForStore(
        prisma,
        store.id,
        cfg.evolutionInstanceName
      );
      const resolvedMeta =
        transport.provider === 'meta_cloud'
          ? transport.metaConfig
          : await resolveStoreMetaCloudConfig(prisma, store.id);

      return sendWithConditionalEtag(req, res, {
        success: true,
        evolutionConfigured: evoCfg.isConfigured,
        metaConfigured: resolvedMeta.isConfigured,
        whatsappProvider: transport.provider,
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
      if (typeof (prisma as any)?.storeIntegration?.updateMany === 'function') {
        await prisma.storeIntegration
          .updateMany({
            where: { storeId: store.id, providerKey: META_CLOUD_PROVIDER_KEY },
            data: { isConnected: false },
          })
          .catch(() => {});
      }
      const updated = await unlinkAndDeleteInstance(store.id, cfg.evolutionInstanceName);

      return res.json({ success: true, config: updated });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al desvincular WhatsApp' });
    }
  });

  router.get('/meta/status', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res);
      if (!authCtx) return;
      const { store } = authCtx;

      const { baseUrl } = resolveWebhookBaseUrl(req);
      const webhookUrl = `${baseUrl}/api/chatbot/meta/webhook/${encodeURIComponent(store.id)}`;
      const globalWebhookUrl = `${baseUrl}/api/chatbot/meta/webhook`;

      const row =
        typeof (prisma as any)?.storeIntegration?.findUnique === 'function'
          ? await prisma.storeIntegration
              .findUnique({
                where: {
                  storeId_providerKey: { storeId: store.id, providerKey: META_CLOUD_PROVIDER_KEY },
                },
                select: { isConnected: true, externalLabel: true, configJson: true, connectedAt: true },
              })
              .catch(() => null)
          : null;

      const storedRaw =
        row?.configJson && typeof row.configJson === 'object'
          ? (row.configJson as Record<string, any>)
          : null;
      const storeMeta = extractMetaConfigFromIntegrationJson(storedRaw, {
        allowEnvAppFallback: false,
      });
      const globalMeta = getGlobalMetaCloudConfig();
      const activeMeta = await resolveStoreMetaCloudConfig(prisma, store.id);

      return res.json({
        success: true,
        status: {
          connected: Boolean(row?.isConnected && storeMeta?.isConfigured) || globalMeta.isConfigured,
          source: row?.isConnected && storeMeta?.isConfigured ? 'store' : globalMeta.isConfigured ? 'env' : 'none',
          isStoreConfigured: Boolean(row?.isConnected && storeMeta?.isConfigured),
          isEnvConfigured: globalMeta.isConfigured,
          phoneNumberId: activeMeta.phoneNumberId || '',
          businessAcctId: activeMeta.businessAcctId || '',
          appId: activeMeta.appId || globalMeta.appId || '',
          embeddedSignupConfigId: globalMeta.embeddedSignupConfigId || '',
          embeddedSignupReady: Boolean(
            globalMeta.appId && globalMeta.appSecret && globalMeta.embeddedSignupConfigId
          ),
          connectionMode: activeMeta.connectionMode || null,
          apiVersion: activeMeta.apiVersion || DEFAULT_META_CLOUD_API_VERSION,
          hasAccessToken: Boolean(activeMeta.accessToken),
          accessTokenMasked: activeMeta.accessToken ? maskSecretValue(activeMeta.accessToken) : '',
          hasAppSecret: Boolean(activeMeta.appSecret),
          appSecretMasked: activeMeta.appSecret ? maskSecretValue(activeMeta.appSecret) : '',
          hasWebhookVerificationToken: Boolean(activeMeta.webhookVerificationToken),
          displayPhone: activeMeta.displayPhone || row?.externalLabel || null,
          verifiedName: activeMeta.verifiedName || null,
          qualityRating: activeMeta.qualityRating || null,
          connectedAt: row?.connectedAt ? new Date(row.connectedAt).toISOString() : null,
          webhookUrl,
          globalWebhookUrl,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error consultando estado de Meta Cloud API',
      });
    }
  });

  router.post('/meta/embedded-signup', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store, auth } = authCtx;

      const parsed = metaEmbeddedSignupRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Solicitud de registro insertado inválida.',
        });
      }

      if (typeof (prisma as any)?.storeIntegration?.upsert !== 'function') {
        return res.status(503).json({
          success: false,
          error: 'Base de datos no disponible para guardar la conexión de WhatsApp Business.',
        });
      }

      const globalMeta = getGlobalMetaCloudConfig();
      if (!globalMeta.appId || !globalMeta.appSecret) {
        return res.status(503).json({
          success: false,
          error:
            'Falta configurar M4D_APP_ID o M4D_APP_SECRET en el servidor para completar Embedded Signup.',
        });
      }

      const apiVersion = globalMeta.apiVersion || DEFAULT_META_CLOUD_API_VERSION;
      const tokenRes = await exchangeMetaEmbeddedSignupCode({
        code: parsed.data.code,
        appId: globalMeta.appId,
        appSecret: globalMeta.appSecret,
        apiVersion,
      });

      if (!tokenRes.ok || !tokenRes.accessToken) {
        return res.status(400).json({
          success: false,
          error:
            tokenRes.error ||
            'No se pudo intercambiar el código OAuth de Meta por un Access Token.',
        });
      }

      const accessToken = tokenRes.accessToken;
      const wabaId = String(parsed.data.wabaId || '').trim();
      let phoneNumberId = String(parsed.data.phoneNumberId || '').trim();
      let listedPhoneMeta: {
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
      } | null = null;

      if (wabaId) {
        const subRes = await subscribeMetaAppToWaba({
          wabaId,
          accessToken,
          apiVersion,
        });
        if (!subRes.ok) {
          console.warn(
            `[Meta Embedded Signup] Advertencia suscribiendo app al WABA ${wabaId} (tienda ${store.id}): ${subRes.error}`
          );
        }

        if (!phoneNumberId) {
          const phonesRes = await listMetaWabaPhoneNumbers({
            wabaId,
            accessToken,
            apiVersion,
          });
          if (phonesRes.ok && phonesRes.phones.length > 0) {
            const firstPhone = phonesRes.phones[0];
            phoneNumberId = String(firstPhone.id || '').trim();
            listedPhoneMeta = firstPhone;
          }
        }
      }

      if (!phoneNumberId) {
        return res.status(400).json({
          success: false,
          error:
            'Meta no devolvió el Phone Number ID de la cuenta seleccionada. Asegúrate de finalizar todos los pasos en la ventana emergente de Meta.',
        });
      }

      const phoneNumberIdNum = Number(phoneNumberId);
      const verifyCfg = {
        source: 'store' as const,
        isConfigured: Number.isSafeInteger(phoneNumberIdNum) && Boolean(accessToken),
        accessToken,
        phoneNumberId,
        phoneNumberIdNum: Number.isSafeInteger(phoneNumberIdNum) ? phoneNumberIdNum : undefined,
        businessAcctId: wabaId,
        appId: globalMeta.appId,
        appSecret: globalMeta.appSecret,
        embeddedSignupConfigId: globalMeta.embeddedSignupConfigId,
        connectionMode: parsed.data.connectionMode,
        apiVersion,
        webhookVerificationToken: globalMeta.webhookVerificationToken,
        displayPhone: null,
        verifiedName: null,
        qualityRating: null,
      };

      const verification = await verifyMetaCredentials(verifyCfg);
      if (!verification.ok && !listedPhoneMeta) {
        return res.status(400).json({
          success: false,
          error:
            verification.error ||
            'No se pudo validar el número de WhatsApp Business conectado con Meta.',
        });
      }

      const displayPhone =
        verification.displayPhoneNumber || listedPhoneMeta?.display_phone_number || null;
      const verifiedName = verification.verifiedName || listedPhoneMeta?.verified_name || null;
      const qualityRating = verification.qualityRating || listedPhoneMeta?.quality_rating || null;

      const configJson = buildStoredMetaIntegrationConfigJson({
        accessToken,
        phoneNumberId,
        businessAcctId: wabaId,
        appId: globalMeta.appId,
        connectionMode: parsed.data.connectionMode,
        apiVersion,
        displayPhone,
        verifiedName,
        qualityRating,
      });

      const externalLabel = displayPhone || verifiedName || phoneNumberId;
      await prisma.storeIntegration.upsert({
        where: {
          storeId_providerKey: { storeId: store.id, providerKey: META_CLOUD_PROVIDER_KEY },
        },
        create: {
          storeId: store.id,
          providerKey: META_CLOUD_PROVIDER_KEY,
          isConnected: true,
          externalLabel: externalLabel.slice(0, 120),
          configJson,
          connectedAt: new Date(),
        },
        update: {
          isConnected: true,
          externalLabel: externalLabel.slice(0, 120),
          configJson,
          connectedAt: new Date(),
        },
      });

      const normalizedPhone = displayPhone ? normalizeMetaPhoneNumber(displayPhone) : null;
      markStoreConnected(store.id);
      const nextCfg = await updateChatbotConfig(prisma, store.id, {
        connectionStatus: 'connected',
        hasConnectedBefore: true,
        evolutionInstanceName: null,
        lastQrCode: null,
        lastQrAt: null,
        disconnectNotifiedAt: null,
        ...(normalizedPhone ? { connectedPhone: normalizedPhone } : {}),
      });
      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });

      if (parsed.data.connectionMode === 'coexistence') {
        void triggerMetaCoexistenceInitialSync({
          phoneNumberId,
          accessToken,
          apiVersion,
        }).catch(() => {});
      }

      void domainEventBus.emit(
        'agent.config_changed',
        {
          storeId: store.id,
          scope: 'channel',
          actor: auth.user?.email || 'owner',
          changedAt: new Date().toISOString(),
        },
        'chatbot'
      );

      const { baseUrl } = resolveWebhookBaseUrl(req);
      return res.json({
        success: true,
        config: nextCfg,
        meta: {
          phoneNumberId,
          businessAcctId: wabaId,
          connectionMode: parsed.data.connectionMode,
          displayPhone,
          verifiedName,
          qualityRating,
          apiVersion,
          webhookUrl: `${baseUrl}/api/chatbot/meta/webhook/${encodeURIComponent(store.id)}`,
        },
      });
    } catch (err: any) {
      console.error('[Chatbot /meta/embedded-signup]', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error completando la vinculación oficial de WhatsApp Business.',
      });
    }
  });

  router.put('/meta/config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store, auth } = authCtx;

      const parsed = metaCloudConfigRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || 'Configuración de Meta Cloud API inválida',
        });
      }

      if (typeof (prisma as any)?.storeIntegration?.upsert !== 'function') {
        return res.status(503).json({
          success: false,
          error: 'Base de datos no disponible para guardar credenciales de Meta Cloud API',
        });
      }

      const existingRow = await prisma.storeIntegration
        .findUnique({
          where: {
            storeId_providerKey: { storeId: store.id, providerKey: META_CLOUD_PROVIDER_KEY },
          },
          select: { configJson: true },
        })
        .catch(() => null);
      const existingRaw =
        existingRow?.configJson && typeof existingRow.configJson === 'object'
          ? (existingRow.configJson as Record<string, any>)
          : null;
      const existingCfg = extractMetaConfigFromIntegrationJson(existingRaw, {
        allowEnvAppFallback: false,
      });

      const accessToken =
        String(parsed.data.accessToken || '').trim() || existingCfg?.accessToken || '';
      if (!accessToken) {
        return res.status(400).json({
          success: false,
          error: 'Ingresa el Access Token permanente de tu app de WhatsApp Cloud API.',
        });
      }

      const globalMeta = getGlobalMetaCloudConfig();
      const phoneNumberId = parsed.data.phoneNumberId;
      const businessAcctId =
        String(parsed.data.businessAcctId || '').trim() || existingCfg?.businessAcctId || '';
      const appId = String(parsed.data.appId || '').trim() || existingCfg?.appId || '';
      const appSecret =
        String(parsed.data.appSecret || '').trim() || existingCfg?.appSecret || '';
      const apiVersion =
        String(parsed.data.apiVersion || '').trim() ||
        existingCfg?.apiVersion ||
        globalMeta.apiVersion ||
        DEFAULT_META_CLOUD_API_VERSION;
      const webhookVerificationToken =
        String(parsed.data.webhookVerificationToken || '').trim() ||
        existingCfg?.webhookVerificationToken ||
        '';

      const phoneNumberIdNum = Number(phoneNumberId);
      const verifyCfg = {
        source: 'store' as const,
        isConfigured: Number.isSafeInteger(phoneNumberIdNum) && Boolean(accessToken),
        accessToken,
        phoneNumberId,
        phoneNumberIdNum: Number.isSafeInteger(phoneNumberIdNum) ? phoneNumberIdNum : undefined,
        businessAcctId: businessAcctId || globalMeta.businessAcctId,
        appId: appId || globalMeta.appId,
        appSecret: appSecret || globalMeta.appSecret,
        apiVersion,
        webhookVerificationToken:
          webhookVerificationToken || globalMeta.webhookVerificationToken,
        displayPhone: null,
        verifiedName: null,
        qualityRating: null,
      };

      let displayPhone: string | null = null;
      let verifiedName: string | null = null;
      let qualityRating: string | null = null;

      if (parsed.data.verifyBeforeSave !== false) {
        const verification = await verifyMetaCredentials(verifyCfg);
        if (!verification.ok) {
          return res.status(400).json({
            success: false,
            error: verification.error || 'No se pudo validar las credenciales con Meta Graph API.',
          });
        }
        displayPhone = verification.displayPhoneNumber || null;
        verifiedName = verification.verifiedName || null;
        qualityRating = verification.qualityRating || null;
      }

      const configJson = buildStoredMetaIntegrationConfigJson({
        accessToken,
        phoneNumberId,
        businessAcctId,
        appId,
        appSecret,
        apiVersion,
        webhookVerificationToken,
        displayPhone,
        verifiedName,
        qualityRating,
      });

      const externalLabel = displayPhone || verifiedName || phoneNumberId;
      await prisma.storeIntegration.upsert({
        where: {
          storeId_providerKey: { storeId: store.id, providerKey: META_CLOUD_PROVIDER_KEY },
        },
        create: {
          storeId: store.id,
          providerKey: META_CLOUD_PROVIDER_KEY,
          isConnected: true,
          externalLabel: externalLabel.slice(0, 120),
          configJson,
          connectedAt: new Date(),
        },
        update: {
          isConnected: true,
          externalLabel: externalLabel.slice(0, 120),
          configJson,
          connectedAt: new Date(),
        },
      });

      const normalizedPhone = displayPhone ? normalizeMetaPhoneNumber(displayPhone) : null;
      markStoreConnected(store.id);
      const nextCfg = await updateChatbotConfig(prisma, store.id, {
        connectionStatus: 'connected',
        hasConnectedBefore: true,
        evolutionInstanceName: null,
        lastQrCode: null,
        disconnectNotifiedAt: null,
        ...(normalizedPhone ? { connectedPhone: normalizedPhone } : {}),
      });
      publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });

      void domainEventBus.emit(
        'agent.config_changed',
        {
          storeId: store.id,
          scope: 'channel',
          actor: auth.user?.email || 'owner',
          changedAt: new Date().toISOString(),
        },
        'chatbot'
      );

      const { baseUrl } = resolveWebhookBaseUrl(req);
      return res.json({
        success: true,
        config: nextCfg,
        meta: {
          phoneNumberId,
          displayPhone,
          verifiedName,
          qualityRating,
          apiVersion,
          webhookUrl: `${baseUrl}/api/chatbot/meta/webhook/${encodeURIComponent(store.id)}`,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error guardando configuración de Meta Cloud API',
      });
    }
  });

  router.post('/meta/test', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const resolved = await resolveStoreMetaCloudConfig(prisma, authCtx.store.id);
      if (!resolved.isConfigured) {
        return res.status(400).json({
          success: false,
          error: 'Meta Cloud API aún no está configurado para esta tienda ni en el servidor.',
        });
      }
      const verification = await verifyMetaCredentials(resolved);
      if (!verification.ok) {
        return res.status(400).json({
          success: false,
          error: verification.error || 'No se pudo verificar la conexión con Meta Cloud API.',
        });
      }
      return res.json({
        success: true,
        ...verification,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error verificando Meta Cloud API',
      });
    }
  });

  router.delete('/meta/config', async (req, res) => {
    try {
      const authCtx = await resolveAuthorizedStoreLite(req, res, { requireManager: true });
      if (!authCtx) return;
      const { store } = authCtx;

      if (typeof (prisma as any)?.storeIntegration?.updateMany === 'function') {
        await prisma.storeIntegration
          .updateMany({
            where: { storeId: store.id, providerKey: META_CLOUD_PROVIDER_KEY },
            data: { isConnected: false, externalLabel: null },
          })
          .catch(() => {});
      }

      const cfg = await getOrCreateChatbotConfig(prisma, store.id);
      let nextCfg = cfg;
      if (!cfg.evolutionInstanceName) {
        nextCfg = await updateChatbotConfig(prisma, store.id, {
          connectionStatus: 'disconnected',
          connectedPhone: null,
          lastQrCode: null,
        });
        publishStoreEvent({ type: 'config:updated', storeId: store.id, config: nextCfg });
      }

      return res.json({ success: true, config: nextCfg });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Error desconectando Meta Cloud API',
      });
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
