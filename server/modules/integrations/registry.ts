import crypto from 'node:crypto';
import { z } from 'zod';
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  maskSecretValue,
  sanitizeIntegrationConfigForClient,
} from '../../core';
import type { IntegrationProviderDefinition } from './types';
import { webhookAutomationConfigSchema } from './integrationsSchemas';
import { sendSignedWebhookPayload } from './webhookDispatcher';
import {
  DEFAULT_META_CLOUD_API_VERSION,
  META_CLOUD_PROVIDER_KEY,
  buildStoredMetaIntegrationConfigJson,
  extractMetaConfigFromIntegrationJson,
  getGlobalMetaCloudConfig,
  normalizeMetaPhoneNumber,
  verifyMetaCredentials,
} from '../../chatbot/metaCloudClient';
import { updateChatbotConfig } from '../chatbot/chatbotRepo';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';

export class IntegrationProviderRegistry {
  private readonly providers = new Map<string, IntegrationProviderDefinition>();

  register(provider: IntegrationProviderDefinition): void {
    const cleanKey = String(provider.key || '').trim().toLowerCase();
    if (!cleanKey) {
      throw new Error('IntegrationProviderDefinition.key no puede estar vacío.');
    }
    this.providers.set(cleanKey, { ...provider, key: cleanKey });
  }

  get(key: string): IntegrationProviderDefinition | undefined {
    return this.providers.get(String(key || '').trim().toLowerCase());
  }

  listAll(): IntegrationProviderDefinition[] {
    return Array.from(this.providers.values());
  }
}

export const integrationRegistry = new IntegrationProviderRegistry();

const passthroughConfigSchema = z.record(z.string(), z.unknown());

const metaCloudIntegrationConfigSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'Ingresa un Phone Number ID numérico válido de Meta.'),
  accessToken: z
    .string()
    .trim()
    .min(10, 'El Access Token debe tener al menos 10 caracteres.')
    .max(2048)
    .optional()
    .or(z.literal('')),
  businessAcctId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'El WhatsApp Business Account ID debe ser numérico.')
    .optional()
    .or(z.literal('')),
  appId: z.string().trim().max(64).optional().or(z.literal('')),
  appSecret: z
    .string()
    .trim()
    .min(8, 'El App Secret debe tener al menos 8 caracteres.')
    .max(512)
    .optional()
    .or(z.literal('')),
  webhookVerificationToken: z.string().trim().max(256).optional().or(z.literal('')),
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d+\.\d+$/i, 'Formato de versión API inválido (ej. v23.0).')
    .optional()
    .or(z.literal('')),
});

let builtInRegistered = false;

export function registerBuiltInIntegrationProviders(): IntegrationProviderDefinition[] {
  if (!builtInRegistered) {
    integrationRegistry.register({
      key: 'whatsapp',
      name: 'WhatsApp Business',
      category: 'messaging',
      description:
        'Vincula tu número comercial con IA para atención automática, envío de catálogos y toma de pedidos en tiempo real.',
      authType: 'internal_route',
      iconKey: 'whatsapp',
      accentColor: '#10b981',
      badgeLabel: 'Canal principal',
      routeTarget: '/whatsapp',
      requiresPlan: null,
      supportsDisconnect: false,
      supportsTest: false,
      details: [
        'Conexión directa mediante código QR oficial de sesión vinculada.',
        'Sincronización de mensajes bidireccional en vivo con el Inbox.',
        'Notificaciones automáticas de estado y verificación de comprobantes.',
      ],
      configFields: [],
      configSchema: passthroughConfigSchema,
    });

    integrationRegistry.register({
      key: 'mercadopago',
      name: 'Mercado Pago',
      category: 'payments',
      description:
        'Acepta tarjetas, billeteras y transferencias en tu web y enlaces de pago automáticos por chat mediante OAuth seguro.',
      authType: 'oauth2',
      iconKey: 'mercadopago',
      accentColor: '#0284c7',
      badgeLabel: 'Pagos en línea',
      routeTarget: '/integraciones/mercadopago',
      requiresPlan: null,
      supportsDisconnect: false,
      supportsTest: false,
      details: [
        'Autorización OAuth 2.0 oficial sin almacenar contraseñas.',
        'Confirmación automática de pedidos aprobados vía webhook firmado.',
        'Renovación automática en segundo plano de credenciales de cobro.',
      ],
      configFields: [],
      configSchema: passthroughConfigSchema,
    });

    integrationRegistry.register({
      key: 'storefront',
      name: 'Storefront Headless',
      category: 'ecommerce',
      description:
        'Conecta tu tienda web externa (React, Next.js o Shopify custom) mediante SDK público y llaves seguras de catálogo y carrito.',
      authType: 'api_key',
      iconKey: 'storefront',
      accentColor: '#4f46e5',
      badgeLabel: 'Headless API',
      requiresPlan: null,
      supportsDisconnect: false,
      supportsTest: false,
      details: [
        'Llaves públicas con control estricto de orígenes permitidos (CORS).',
        'Endpoints de catálogo, carrito, checkout y seguimiento de pedidos.',
        'Compatible con tiendas personalizadas fuera de Lidini.',
      ],
      configFields: [],
      configSchema: passthroughConfigSchema,
    });

    integrationRegistry.register({
      key: 'mcp_ia',
      name: 'Asistentes IA (MCP)',
      category: 'ai',
      description:
        'Conecta ChatGPT o Claude mediante Model Context Protocol (OAuth 2.1 + PKCE) para consultar y gestionar tu negocio por voz o texto.',
      authType: 'oauth2',
      iconKey: 'mcp_ia',
      accentColor: '#7c3aed',
      badgeLabel: 'OAuth 2.1 MCP',
      requiresPlan: null,
      supportsDisconnect: false,
      supportsTest: false,
      details: [
        'Acceso autorizado por tienda con permisos de lectura y operación.',
        'Compatible con clientes MCP remotos vía Streamable HTTP.',
        'Sin exponer claves maestras ni tokens privados al cliente.',
      ],
      configFields: [],
      configSchema: passthroughConfigSchema,
    });

    integrationRegistry.register({
      key: 'webhook_automation',
      name: 'Webhooks & Automatización',
      category: 'automation',
      description:
        'Envía eventos firmados en tiempo real (pedidos nuevos, cambios de estado y stock) hacia n8n, Zapier, Make o tu propio backend.',
      authType: 'webhook',
      iconKey: 'webhook',
      accentColor: '#ea580c',
      badgeLabel: 'HMAC-SHA256',
      requiresPlan: null,
      supportsDisconnect: true,
      supportsTest: true,
      details: [
        'Firma criptográfica HMAC-SHA256 en el encabezado X-Lidini-Signature.',
        'Entrega asíncrona que no afecta la velocidad del checkout.',
        'Validación estricta contra destinos internos o redes privadas.',
      ],
      configFields: [
        {
          key: 'webhookUrl',
          label: 'URL del endpoint receptor (HTTPS)',
          type: 'url',
          required: true,
          placeholder: 'https://tu-sistema.com/webhooks/lidini',
          description: 'Recibirá peticiones POST JSON cada vez que ocurra un evento suscrito.',
        },
        {
          key: 'signingSecret',
          label: 'Secreto de firma HMAC (opcional)',
          type: 'password',
          secret: true,
          required: false,
          placeholder: 'Se genera automáticamente si lo dejas vacío',
          description: 'Se almacena cifrado en servidor para firmar X-Lidini-Signature.',
        },
        {
          key: 'events',
          label: 'Eventos suscritos',
          type: 'multiselect',
          required: true,
          defaultValue: ['order.created', 'order.status_changed'],
          options: [
            { value: 'order.created', label: 'Pedido creado (order.created)' },
            { value: 'order.status_changed', label: 'Cambio de estado de pedido (order.status_changed)' },
            { value: 'product.stock_changed', label: 'Actualización de stock (product.stock_changed)' },
          ],
        },
      ],
      configSchema: webhookAutomationConfigSchema,
      onConnect: async ({ rawConfig, existingConfig }) => {
        const parsed = webhookAutomationConfigSchema.parse(rawConfig);
        const existingEncrypted =
          existingConfig && typeof existingConfig.__enc_signingSecret === 'string'
            ? existingConfig.__enc_signingSecret
            : '';
        const providedSecret = String(parsed.signingSecret || '').trim();
        const plainSecret =
          providedSecret ||
          (existingEncrypted ? decryptIntegrationSecret(existingEncrypted) : null) ||
          `whsec_${crypto.randomBytes(24).toString('base64url')}`;

        const parsedUrl = new URL(parsed.webhookUrl);
        return {
          externalLabel: parsedUrl.hostname,
          configJson: {
            webhookUrl: parsed.webhookUrl,
            events: parsed.events,
            __enc_signingSecret: encryptIntegrationSecret(plainSecret),
            signingSecretMasked: maskSecretValue(plainSecret),
            hasSigningSecret: true,
            updatedAt: new Date().toISOString(),
          },
        };
      },
      onTest: async ({ storeId, storeSlug, configJson }) => {
        const webhookUrl = String(configJson?.webhookUrl || '').trim();
        const plainSecret = decryptIntegrationSecret(configJson?.__enc_signingSecret);
        if (!webhookUrl || !plainSecret) {
          return {
            ok: false,
            message: 'Configura y guarda una URL y secreto antes de probar la conexión.',
          };
        }
        return sendSignedWebhookPayload({
          webhookUrl,
          signingSecret: plainSecret,
          event: 'integration.ping',
          storeId,
          storeSlug,
          data: {
            ping: true,
            source: 'integrations_catalog',
          },
          timeoutMs: 6000,
        });
      },
      toPublicConfig: (configJson) => sanitizeIntegrationConfigForClient(configJson),
    });

    integrationRegistry.register({
      key: META_CLOUD_PROVIDER_KEY,
      name: 'WhatsApp Cloud API (Meta)',
      category: 'messaging',
      description:
        'Conexión directa oficial con Meta for Developers (WhatsApp Business Platform) usando Graph API y webhooks firmados.',
      authType: 'api_key',
      iconKey: 'whatsapp',
      accentColor: '#059669',
      badgeLabel: 'API Oficial Meta',
      requiresPlan: null,
      supportsDisconnect: true,
      supportsTest: true,
      details: [
        'Envío y recepción oficial mediante Meta Cloud API sin depender de sesión QR.',
        'Verificación criptográfica HMAC-SHA256 (X-Hub-Signature-256) y estados en tiempo real.',
        'Compatible con el Vendedor IA, Inbox en vivo y avisos automáticos de pedidos.',
      ],
      configFields: [
        {
          key: 'phoneNumberId',
          label: 'Phone Number ID',
          type: 'text',
          required: true,
          placeholder: 'Ej. 104592837162534',
          description: 'ID numérico del número registrado en Meta for Developers > WhatsApp > API Setup.',
        },
        {
          key: 'accessToken',
          label: 'Access Token permanente',
          type: 'password',
          secret: true,
          required: true,
          placeholder: 'EAAG... (se guarda cifrado)',
          description: 'Token de usuario del sistema en Business Manager con permisos whatsapp_business_messaging.',
        },
        {
          key: 'businessAcctId',
          label: 'WhatsApp Business Account ID (WABA ID)',
          type: 'text',
          required: false,
          placeholder: 'Ej. 109283746512345',
        },
        {
          key: 'appId',
          label: 'Meta App ID',
          type: 'text',
          required: false,
          placeholder: 'Opcional (hereda M4D_APP_ID del servidor)',
        },
        {
          key: 'appSecret',
          label: 'Meta App Secret',
          type: 'password',
          secret: true,
          required: false,
          placeholder: 'Para validar X-Hub-Signature-256 (hereda M4D_APP_SECRET)',
        },
        {
          key: 'webhookVerificationToken',
          label: 'Webhook Verify Token',
          type: 'password',
          secret: true,
          required: false,
          placeholder: 'Token secreto configurado en Meta Webhooks',
        },
        {
          key: 'apiVersion',
          label: 'Versión Graph API',
          type: 'text',
          required: false,
          defaultValue: DEFAULT_META_CLOUD_API_VERSION,
          placeholder: DEFAULT_META_CLOUD_API_VERSION,
        },
      ],
      configSchema: metaCloudIntegrationConfigSchema,
      onConnect: async ({ prisma, storeId, rawConfig, existingConfig }) => {
        const parsed = metaCloudIntegrationConfigSchema.parse(rawConfig);
        const existingCfg = extractMetaConfigFromIntegrationJson(existingConfig, {
          allowEnvAppFallback: false,
        });
        const accessToken =
          String(parsed.accessToken || '').trim() || existingCfg?.accessToken || '';
        if (!accessToken) {
          throw new Error('Ingresa el Access Token permanente de Meta Cloud API.');
        }

        const globalMeta = getGlobalMetaCloudConfig();
        const phoneNumberId = parsed.phoneNumberId;
        const businessAcctId =
          String(parsed.businessAcctId || '').trim() || existingCfg?.businessAcctId || '';
        const appId = String(parsed.appId || '').trim() || existingCfg?.appId || '';
        const appSecret =
          String(parsed.appSecret || '').trim() || existingCfg?.appSecret || '';
        const webhookVerificationToken =
          String(parsed.webhookVerificationToken || '').trim() ||
          existingCfg?.webhookVerificationToken ||
          '';
        const apiVersion =
          String(parsed.apiVersion || '').trim() ||
          existingCfg?.apiVersion ||
          globalMeta.apiVersion ||
          DEFAULT_META_CLOUD_API_VERSION;

        const phoneNumberIdNum = Number(phoneNumberId);
        const verification = await verifyMetaCredentials({
          source: 'store',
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
        });

        if (!verification.ok) {
          throw new Error(
            verification.error || 'No se pudo validar las credenciales con Meta Graph API.'
          );
        }

        const normalizedPhone = verification.displayPhoneNumber
          ? normalizeMetaPhoneNumber(verification.displayPhoneNumber)
          : null;
        const nextCfg = await updateChatbotConfig(prisma, storeId, {
          connectionStatus: 'connected',
          hasConnectedBefore: true,
          evolutionInstanceName: null,
          lastQrCode: null,
          disconnectNotifiedAt: null,
          ...(normalizedPhone ? { connectedPhone: normalizedPhone } : {}),
        });
        publishStoreEvent({ type: 'config:updated', storeId, config: nextCfg });

        const externalLabel =
          verification.displayPhoneNumber || verification.verifiedName || phoneNumberId;
        return {
          externalLabel,
          configJson: buildStoredMetaIntegrationConfigJson({
            accessToken,
            phoneNumberId,
            businessAcctId,
            appId,
            appSecret,
            apiVersion,
            webhookVerificationToken,
            displayPhone: verification.displayPhoneNumber || null,
            verifiedName: verification.verifiedName || null,
            qualityRating: verification.qualityRating || null,
          }),
        };
      },
      onTest: async ({ configJson }) => {
        const extracted = extractMetaConfigFromIntegrationJson(configJson, {
          allowEnvAppFallback: true,
        });
        if (!extracted || !extracted.isConfigured) {
          return {
            ok: false,
            message: 'Guarda un Phone Number ID y Access Token válidos antes de probar.',
          };
        }
        const started = Date.now();
        const verification = await verifyMetaCredentials(extracted);
        const latencyMs = Date.now() - started;
        if (!verification.ok) {
          return {
            ok: false,
            latencyMs,
            message: verification.error || 'Error validando número en Meta Graph API.',
          };
        }
        const label = [verification.verifiedName, verification.displayPhoneNumber]
          .filter(Boolean)
          .join(' · ');
        return {
          ok: true,
          status: 200,
          latencyMs,
          message: label
            ? `Conexión oficial verificada (${label})`
            : 'Conexión oficial verificada con Meta Cloud API.',
        };
      },
      toPublicConfig: (configJson) => sanitizeIntegrationConfigForClient(configJson),
    });

    builtInRegistered = true;
  }
  return integrationRegistry.listAll();
}
