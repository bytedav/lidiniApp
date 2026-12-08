import express from 'express';
import { withDistributedLock } from '../../core';
import {
  deleteEvolutionInstance,
  getEvolutionConfig,
  listAllEvolutionGoInstances,
  normalizeWhatsappNumber,
  normalizeWhatsappTarget,
  sendQueuedEvolutionAlert,
} from '../../chatbot/evolutionClient';
import {
  META_CLOUD_PROVIDER_KEY,
  resolveWhatsappTransportForStore,
  sendMetaTextMessage,
} from '../../chatbot/metaCloudClient';
import type { ChatbotConversationRecord } from '../../chatbot/chatbotStoreRepo';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import {
  appendChatMessage,
  autoResumeExpiredConversations,
  findAdminChatbotConfigsWithStoreInRepo,
  findAllChatbotConfigInstanceStatesInRepo,
  findConnectedChatbotConfigsWithStoreInRepo,
  findConversationIdByStoreAndPhoneCandidateInRepo,
  findLatestConversationIdByRealPhoneInRepo,
  findOrderWithStoreForNotificationInRepo,
  findStoreIdsWithExpiredAutoResumeInRepo,
  getConversationById,
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  markChatbotHealthCheckAtInRepo,
  updateChatbotConfig,
  updateConversationFields,
} from './chatbotRepo';
import {
  NOTIFIED_ORDER_STATUSES,
  buildWebhookUrl,
  generatePersonalizedOrderStatusAlert,
  type ChatbotRuntime,
} from './chatbotRuntime';

export function registerChatbotAdminAndMonitor(
  adminRouter: express.Router,
  runtime: ChatbotRuntime
) {
  const {
    deps,
    prisma,
    runChatbotRetentionCleanup,
    clearDisconnectedInstanceConfig,
    verifyOrRecoverWhatsappConnection,
  } = runtime;
  const { getVerifiedAdminUser } = deps;

  adminRouter.get('/overview', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res
          .status(adminCheck.status || 403)
          .json({ success: false, error: adminCheck.error });
      }

      const evoCfg = getEvolutionConfig();
      const evoListRes = evoCfg.isConfigured
        ? await listAllEvolutionGoInstances()
        : { ok: false, instances: [] };
      const evoByName = new Map(evoListRes.instances.map((it) => [it.name, it]));

      const configs: any[] = [];
      if (process.env.DATABASE_URL) {
        const rows = await findAdminChatbotConfigsWithStoreInRepo(prisma);

        const matchedInstanceNames = new Set<string>();
        for (const r of rows) {
          if (!r.evolutionInstanceName) continue;

          if (evoListRes.ok) {
            const evoInst = evoByName.get(r.evolutionInstanceName);
            if (!evoInst) {
              await clearDisconnectedInstanceConfig(r.storeId);
              continue;
            }

            matchedInstanceNames.add(r.evolutionInstanceName);
            const livePhone = evoInst.jid ? normalizeWhatsappNumber(String(evoInst.jid)) : null;
            const liveStatus =
              evoInst.connected && evoInst.loggedIn
                ? 'connected'
                : r.connectionStatus === 'connected' && evoInst.loggedIn
                  ? 'connected'
                  : r.connectionStatus;

            if (livePhone !== r.connectedPhone || liveStatus !== r.connectionStatus) {
              await updateChatbotConfig(prisma, r.storeId, {
                connectionStatus: liveStatus,
                connectedPhone: livePhone || r.connectedPhone || null,
                ...(liveStatus === 'connected'
                  ? { hasConnectedBefore: true, lastQrCode: null }
                  : {}),
              });
            }

            configs.push({
              id: r.id,
              storeId: r.storeId,
              storeName: r.store.businessName,
              storeUsername: r.store.username,
              connectedPhone: livePhone || null,
              email: r.store.email,
              connectionStatus: liveStatus,
              evolutionInstanceName: r.evolutionInstanceName,
            });
          } else {
            if (r.connectionStatus === 'disconnected') continue;
            configs.push({
              id: r.id,
              storeId: r.storeId,
              storeName: r.store.businessName,
              storeUsername: r.store.username,
              connectedPhone: r.connectedPhone || null,
              email: r.store.email,
              connectionStatus: r.connectionStatus,
              evolutionInstanceName: r.evolutionInstanceName,
            });
          }
        }

        if (evoListRes.ok) {
          for (const evoInst of evoListRes.instances) {
            if (matchedInstanceNames.has(evoInst.name)) continue;
            const livePhone = evoInst.jid ? normalizeWhatsappNumber(String(evoInst.jid)) : null;
            configs.push({
              id: `evo-${evoInst.id || evoInst.name}`,
              storeId: '',
              storeName: evoInst.name,
              storeUsername: evoInst.name,
              connectedPhone: livePhone || null,
              email: '',
              connectionStatus: evoInst.connected && evoInst.loggedIn ? 'connected' : 'qr',
              evolutionInstanceName: evoInst.name,
            });
          }
        }
      }

      return res.json({
        success: true,
        evolutionConfigured: evoCfg.isConfigured,
        configs,
      });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error cargando chatbot admin' });
    }
  });

  adminRouter.post('/disconnect', async (req, res) => {
    try {
      const adminCheck = await getVerifiedAdminUser(req, res);
      if (!adminCheck.authorized) {
        return res
          .status(adminCheck.status || 403)
          .json({ success: false, error: adminCheck.error });
      }

      const storeId = typeof req.body?.storeId === 'string' ? req.body.storeId.trim() : '';
      const instanceName =
        typeof req.body?.instanceName === 'string' ? req.body.instanceName.trim() : '';

      if (!storeId && !instanceName) {
        return res
          .status(400)
          .json({ success: false, error: 'Se requiere storeId o instanceName' });
      }

      if (instanceName && getEvolutionConfig().isConfigured) {
        await deleteEvolutionInstance(instanceName).catch(() => false);
      }

      let targetName = instanceName || storeId;
      if (storeId && process.env.DATABASE_URL) {
        const store = await prisma.store
          .findUnique({ where: { id: storeId }, select: { username: true } })
          .catch(() => null);
        if (store?.username) targetName = store.username;
        if (typeof (prisma as any)?.storeIntegration?.updateMany === 'function') {
          await prisma.storeIntegration
            .updateMany({
              where: { storeId, providerKey: META_CLOUD_PROVIDER_KEY },
              data: { isConnected: false },
            })
            .catch(() => {});
        }
        await clearDisconnectedInstanceConfig(storeId);
        publishStoreEvent({
          type: 'config:updated',
          storeId,
          config: { connectionStatus: 'disconnected', connectedPhone: null, lastQrCode: null },
        });
      }

      if (process.env.DATABASE_URL) {
        await prisma.adminAuditLog
          .create({
            data: {
              adminUserId: adminCheck.user?.id || null,
              action: 'EDITAR_CONFIG_SAAS',
              targetEntity: storeId ? 'Store' : 'SaasSetting',
              targetId: storeId || instanceName,
              targetName,
              details: {
                operation: 'admin_force_disconnect_whatsapp',
                storeId: storeId || null,
                instanceName: instanceName || null,
                executedBy: adminCheck.user?.email || null,
              },
              ip: String(req.ip || '').slice(0, 120) || null,
              userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
            },
          })
          .catch(() => {});
      }

      return res.json({ success: true, disconnected: true, storeId: storeId || null, instanceName: instanceName || null });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, error: err?.message || 'Error al desconectar instancia WhatsApp' });
    }
  });

  async function notifyOrderStatusChangeToWhatsapp(
    orderId: string,
    newStatus: string
  ): Promise<void> {
    try {
      if (!process.env.DATABASE_URL) return;
      const isRejectionStatus = newStatus === 'Rechazado';
      if (!isRejectionStatus && !NOTIFIED_ORDER_STATUSES.has(newStatus)) return;

      const order = await findOrderWithStoreForNotificationInRepo(prisma, orderId);
      if (!order || !order.store) return;

      if (isRejectionStatus) {
        const payCfgDelegate = (prisma as any)?.storePaymentConfig;
        const payCfg =
          typeof payCfgDelegate?.findUnique === 'function'
            ? await payCfgDelegate
                .findUnique({
                  where: { storeId: order.store.id },
                  select: { notifyBuyerRejection: true },
                })
                .catch(() => null)
            : null;
        if (payCfg && payCfg.notifyBuyerRejection === false) {
          return;
        }
      }

      const cfg = await getOrCreateChatbotConfig(prisma, order.store.id);
      if (
        !cfg.isEnabled ||
        (!isRejectionStatus && !cfg.sellerActive) ||
        !cfg.channels.whatsapp ||
        cfg.connectionStatus !== 'connected'
      ) {
        return;
      }

      let conv: ChatbotConversationRecord | null = null;
      if (order.chatbotConversationId) {
        conv = await getConversationById(prisma, order.chatbotConversationId);
      } else if (order.customerPhone) {
        const cleanTarget = normalizeWhatsappTarget(order.customerPhone);
        const cleanDigits = normalizeWhatsappNumber(order.customerPhone);
        const candidates = Array.from(
          new Set(
            [
              cleanTarget,
              cleanDigits,
              cleanDigits ? `${cleanDigits}@s.whatsapp.net` : '',
              cleanDigits ? `${cleanDigits}@lid` : '',
            ].filter(Boolean)
          )
        );
        for (const candidate of candidates) {
          const foundId = await findConversationIdByStoreAndPhoneCandidateInRepo(
            prisma,
            order.store.id,
            candidate
          );
          if (foundId) {
            conv = await getConversationById(prisma, foundId);
            break;
          }
        }
        if (!conv && cleanDigits) {
          const foundId = await findLatestConversationIdByRealPhoneInRepo(
            prisma,
            order.store.id,
            cleanDigits
          );
          if (foundId) {
            conv = await getConversationById(prisma, foundId);
          }
        }
      }

      if (!conv) return;
      if (
        isPhoneExcludedFromBot(
          cfg.excludedPhones,
          conv.customerPhone,
          conv.realPhone,
          order.customerPhone
        )
      ) {
        return;
      }

      const messageText = await generatePersonalizedOrderStatusAlert(prisma, {
        storeId: order.store.id,
        businessName: order.store.businessName,
        orderId: order.id,
        newStatus,
        customerName: (order as any).customerName || conv.customerName,
        rejectionReason: (order as any).rejectionReason || null,
        rejectionComment: (order as any).rejectionComment || null,
      });
      let externalMessageId: string | null = null;
      let deliveryStatus: 'sent' | 'failed' = 'sent';
      const transport = await resolveWhatsappTransportForStore(
        prisma,
        order.store.id,
        cfg.evolutionInstanceName
      );
      if (transport.provider === 'meta_cloud') {
        const sent = await sendMetaTextMessage(
          transport.metaConfig,
          conv.customerPhone,
          messageText,
          { realPhone: conv.realPhone }
        );
        if (sent.ok) {
          if (sent.resolvedTarget && sent.resolvedTarget !== conv.customerPhone) {
            await updateConversationFields(prisma, conv.id, {
              customerPhone: sent.resolvedTarget,
            }).catch(() => {});
          }
          externalMessageId = sent.externalMessageId || null;
        } else {
          deliveryStatus = 'failed';
          console.error('[Chatbot] Error enviando aviso de estado por Meta Cloud API:', sent.error);
        }
      } else if (
        transport.provider === 'evolution' &&
        cfg.evolutionInstanceName &&
        getEvolutionConfig().isConfigured
      ) {
        const sent = await sendQueuedEvolutionAlert(
          cfg.evolutionInstanceName,
          conv.customerPhone,
          messageText,
          conv.realPhone
        );
        if (sent.ok) {
          if (sent.resolvedTarget && sent.resolvedTarget !== conv.customerPhone) {
            await updateConversationFields(prisma, conv.id, {
              customerPhone: sent.resolvedTarget,
            }).catch(() => {});
          }
          externalMessageId = sent.externalMessageId || null;
        } else {
          deliveryStatus = 'failed';
          console.error('[Chatbot] Error enviando aviso de estado por WhatsApp:', sent.error);
        }
      }

      const savedMsg = await appendChatMessage(prisma, {
        conversationId: conv.id,
        sender: 'bot',
        text: messageText,
        externalMessageId,
        deliveryStatus,
      });
      if (savedMsg) {
        publishStoreEvent({
          type: 'message:created',
          storeId: order.store.id,
          conversationId: conv.id,
          message: savedMsg,
          conversationPatch: {
            lastMessageAt: savedMsg.createdAt,
            lastMessagePreview: messageText.replace(/\n+/g, ' ').slice(0, 140),
          },
        });
      }
    } catch (err) {
      console.warn(
        '[Chatbot] No se pudo enviar aviso de estado de pedido:',
        (err as any)?.message || err
      );
    }
  }

  function startChatbotHealthMonitor(): () => void {
    const ONE_HOUR_MS = 60 * 60 * 1000;
    const bootCleanupTimer = setTimeout(() => {
      void withDistributedLock('cron:chatbot_retention_boot', 5 * 60_000, async () => {
        await runChatbotRetentionCleanup(true);
      }).catch(() => {});
    }, 5000);
    bootCleanupTimer.unref?.();

    const runCheck = async () => {
      await withDistributedLock('cron:chatbot_health_check', 10 * 60_000, async () => {
        await runChatbotRetentionCleanup(true);
        if (!process.env.DATABASE_URL || !getEvolutionConfig().isConfigured) return;
        try {
          const connectedConfigs = await findConnectedChatbotConfigsWithStoreInRepo(prisma);
          for (const row of connectedConfigs) {
            if (!row.evolutionInstanceName) continue;
            await markChatbotHealthCheckAtInRepo(prisma, row.id);
            const { webhookUrl } = buildWebhookUrl(row.storeId);
            await verifyOrRecoverWhatsappConnection({
              store: row.store,
              instanceName: row.evolutionInstanceName,
              webhookUrl,
              reason: 'health_check',
            });
          }

          const evoList = await listAllEvolutionGoInstances();
          if (!evoList.ok) {
            console.warn(
              `[Chatbot HealthCheck] No se pudo listar instancias de Evolution GO (status=${evoList.status ?? 'N/A'}): ${evoList.error || 'Error desconocido'}`
            );
          } else {
            const allConfigs = await findAllChatbotConfigInstanceStatesInRepo(prisma);
            const configByInstanceName = new Map(
              allConfigs
                .filter((c) => Boolean(c.evolutionInstanceName))
                .map((c) => [c.evolutionInstanceName as string, c])
            );
            const systemInstance = (process.env.EVOLUTION_SYSTEM_INSTANCE || '').trim();

            for (const evoInst of evoList.instances) {
              if (!evoInst.name || (systemInstance && evoInst.name === systemInstance)) {
                continue;
              }
              const dbRow = configByInstanceName.get(evoInst.name);
              const isOrphan = !dbRow || dbRow.connectionStatus === 'disconnected';
              if (!isOrphan) {
                continue;
              }

              console.warn(
                `[Chatbot HealthCheck] Instancia huérfana detectada en Evolution GO ("${evoInst.name}", estadoDB=${dbRow?.connectionStatus || 'sin_config'}). Eliminando...`
              );
              const deleted = await deleteEvolutionInstance(evoInst.name);
              if (!deleted) {
                console.error(
                  `[Chatbot HealthCheck] No se pudo eliminar la instancia huérfana "${evoInst.name}" de Evolution GO.`
                );
              } else if (dbRow?.evolutionInstanceName) {
                await clearDisconnectedInstanceConfig(dbRow.storeId);
              }
            }
          }
        } catch (err) {
          console.warn('[Chatbot HealthCheck]', (err as any)?.message || err);
        }
      });
    };

    const timer = setInterval(() => {
      void runCheck();
    }, ONE_HOUR_MS);
    timer.unref?.();

    const AUTO_RESUME_SWEEP_MS = 60 * 1000;
    let autoResumeSweepRunning = false;
    const runAutoResumeSweep = async () => {
      if (autoResumeSweepRunning) return;
      autoResumeSweepRunning = true;
      try {
        await withDistributedLock('cron:chatbot_autoresume', 55_000, async () => {
          const dueStoreIds = await findStoreIdsWithExpiredAutoResumeInRepo(prisma, new Date());
          for (const storeId of dueStoreIds) {
            const cfg = await getOrCreateChatbotConfig(prisma, storeId);
            if (!cfg.isEnabled || !cfg.sellerActive || !cfg.channels.whatsapp) continue;
            const resumedIds = await autoResumeExpiredConversations(
              prisma,
              storeId,
              cfg.excludedPhones
            );
            for (const convId of resumedIds) {
              publishStoreEvent({
                type: 'conversation:updated',
                storeId,
                conversationId: convId,
                patch: { mode: 'IA', pauseReason: null, autoResumeAt: null },
              });
            }
          }
        });
      } catch (err) {
        console.warn('[Chatbot AutoResume]', (err as any)?.message || err);
      } finally {
        autoResumeSweepRunning = false;
      }
    };
    const autoResumeTimer = setInterval(() => {
      void runAutoResumeSweep();
    }, AUTO_RESUME_SWEEP_MS);
    autoResumeTimer.unref?.();

    return () => {
      clearTimeout(bootCleanupTimer);
      clearInterval(timer);
      clearInterval(autoResumeTimer);
    };
  }

  return {
    notifyOrderStatusChangeToWhatsapp,
    startChatbotHealthMonitor,
  };
}
