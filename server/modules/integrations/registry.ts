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

    builtInRegistered = true;
  }
  return integrationRegistry.listAll();
}
