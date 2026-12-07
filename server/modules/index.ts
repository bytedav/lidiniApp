import { domainEventBus, moduleRegistry } from '../core';
import { publishStoreInvalidate } from '../chatbot/chatbotRealtime';
import { catalogModule } from './catalog';
import { promotionsModule } from './promotions';
import { ordersModule } from './orders';
import { cajaModule } from './caja';
import { crmModule } from './crm';
import { miWebModule } from './mi_web';
import { shippingPaymentsModule } from './shipping_payments';
import { reportsModule } from './reports';
import { plansBillingModule } from './plans_billing';
import { chatbotModule } from './chatbot';
import { adminSaasModule } from './admin_saas';
import { authModule } from './auth';
import { mediaR2Module } from './media_r2';
import { storeSettingsModule } from './store_settings';
import { storefrontApiModule } from './storefront_api';
import { mcpModule } from './mcp';
import { integrationsModule, registerBuiltInIntegrationProviders } from './integrations';

let initialized = false;

/**
 * Registra todos los módulos de la plataforma en `moduleRegistry`.
 * Idempotente: seguro de llamar múltiples veces en arranque o tests.
 */
export function registerAllPlatformModules() {
  if (!initialized) {
    moduleRegistry.register(authModule);
    moduleRegistry.register(catalogModule);
    moduleRegistry.register(promotionsModule);
    moduleRegistry.register(ordersModule);
    moduleRegistry.register(cajaModule);
    moduleRegistry.register(crmModule);
    moduleRegistry.register(miWebModule);
    moduleRegistry.register(shippingPaymentsModule);
    moduleRegistry.register(reportsModule);
    moduleRegistry.register(plansBillingModule);
    moduleRegistry.register(chatbotModule);
    moduleRegistry.register(adminSaasModule);
    moduleRegistry.register(mediaR2Module);
    moduleRegistry.register(storeSettingsModule);
    moduleRegistry.register(storefrontApiModule);
    moduleRegistry.register(mcpModule);
    moduleRegistry.register(integrationsModule);
    registerBuiltInIntegrationProviders();

    domainEventBus.subscribe('order.created', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['orders', 'contacts'], p.orderId, meta.originClientId ?? null);
    }, 'sse_order_created');
    domainEventBus.subscribe('order.status_changed', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['orders'], p.orderId, meta.originClientId ?? null);
    }, 'sse_order_status_changed');
    domainEventBus.subscribe('product.price_changed', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['catalog'], p.productId, meta.originClientId ?? null);
    }, 'sse_product_price_changed');
    domainEventBus.subscribe('product.stock_changed', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['catalog'], p.productId, meta.originClientId ?? null);
    }, 'sse_product_stock_changed');
    domainEventBus.subscribe('promotion.activated', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['promotions', 'catalog'], p.promotionId, meta.originClientId ?? null);
    }, 'sse_promotion_activated');
    domainEventBus.subscribe('contact.updated', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['contacts'], p.customerId, meta.originClientId ?? null);
    }, 'sse_contact_updated');
    domainEventBus.subscribe('agent.config_changed', (p, meta) => {
      if (meta.isRemote) return;
      publishStoreInvalidate(p.storeId, ['workspace', 'core'], null, meta.originClientId ?? null);
    }, 'sse_agent_config_changed');

    initialized = true;
  }
  return moduleRegistry.listAllModules();
}

export {
  adminSaasModule,
  authModule,
  cajaModule,
  catalogModule,
  chatbotModule,
  crmModule,
  integrationsModule,
  mcpModule,
  mediaR2Module,
  miWebModule,
  ordersModule,
  plansBillingModule,
  promotionsModule,
  reportsModule,
  shippingPaymentsModule,
  storeSettingsModule,
  storefrontApiModule,
};
