import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  assertSafeOutboundWebhookUrl,
  decryptIntegrationSecret,
} from '../../core';

export interface OutboundWebhookDeliveryResult {
  ok: boolean;
  status?: number;
  latencyMs: number;
  message: string;
}

export async function sendSignedWebhookPayload(params: {
  webhookUrl: string;
  signingSecret: string;
  event: string;
  storeId: string;
  storeSlug?: string;
  data: Record<string, any>;
  timeoutMs?: number;
}): Promise<OutboundWebhookDeliveryResult> {
  const startedAt = Date.now();
  try {
    const safeUrl = await assertSafeOutboundWebhookUrl(params.webhookUrl);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const deliveryId = crypto.randomUUID();
    const body = JSON.stringify({
      id: deliveryId,
      event: params.event,
      timestamp,
      storeId: params.storeId,
      storeSlug: params.storeSlug || undefined,
      data: params.data,
    });

    const signatureHex = crypto
      .createHmac('sha256', params.signingSecret)
      .update(`${timestamp}.${body}`)
      .digest('hex');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 6000);
    try {
      const response = await fetch(safeUrl.toString(), {
        method: 'POST',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'User-Agent': 'Lidini-Webhooks/1.0',
          'X-Lidini-Event': params.event,
          'X-Lidini-Delivery-Id': deliveryId,
          'X-Lidini-Timestamp': timestamp,
          'X-Lidini-Signature': `sha256=${signatureHex}`,
        },
        body,
      });

      const latencyMs = Date.now() - startedAt;
      if (response.ok || (response.status >= 200 && response.status < 300)) {
        return {
          ok: true,
          status: response.status,
          latencyMs,
          message: `Webhook respondió HTTP ${response.status} en ${latencyMs} ms.`,
        };
      }
      return {
        ok: false,
        status: response.status,
        latencyMs,
        message: `El destino respondió HTTP ${response.status}.`,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: err?.message || 'No se pudo conectar al endpoint del webhook.',
    };
  }
}

export function dispatchStoreWebhookAsync(
  prisma: PrismaClient,
  storeId: string,
  event: string,
  data: Record<string, any>
): void {
  if (!storeId || !process.env.DATABASE_URL) return;
  if (typeof (prisma as any)?.storeIntegration?.findUnique !== 'function') return;

  setImmediate(() => {
    void (async () => {
      try {
        const row = await prisma.storeIntegration.findUnique({
          where: {
            storeId_providerKey: {
              storeId,
              providerKey: 'webhook_automation',
            },
          },
          select: {
            isConnected: true,
            configJson: true,
          },
        });
        if (!row?.isConnected || !row.configJson || typeof row.configJson !== 'object') {
          return;
        }
        const cfg = row.configJson as Record<string, any>;
        const webhookUrl = String(cfg.webhookUrl || '').trim();
        const subscribedEvents = Array.isArray(cfg.events) ? cfg.events.map(String) : [];
        if (!webhookUrl || !subscribedEvents.includes(event)) {
          return;
        }
        const signingSecret = decryptIntegrationSecret(cfg.__enc_signingSecret);
        if (!signingSecret) return;

        await sendSignedWebhookPayload({
          webhookUrl,
          signingSecret,
          event,
          storeId,
          data,
          timeoutMs: 5000,
        });
      } catch (err: any) {
        console.warn(
          `[WebhookDispatcher] Error enviando ${event} para tienda ${storeId}:`,
          err?.message || err
        );
      }
    })();
  });
}
