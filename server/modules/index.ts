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

    domainEventBus.subscribe('order.created', (p) => {
      publishStoreInvalidate(p.storeId, ['orders', 'contacts'], p.orderId);
    }, 'sse_order_created');
    domainEventBus.subscribe('order.status_changed', (p) => {
      publishStoreInvalidate(p.storeId, ['orders'], p.orderId);
    }, 'sse_order_status_changed');
    domainEventBus.subscribe('product.price_changed', (p) => {
      publishStoreInvalidate(p.storeId, ['catalog'], p.productId);
    }, 'sse_product_price_changed');
    domainEventBus.subscribe('product.stock_changed', (p) => {
      publishStoreInvalidate(p.storeId, ['catalog'], p.productId);
    }, 'sse_product_stock_changed');
    domainEventBus.subscribe('promotion.activated', (p) => {
      publishStoreInvalidate(p.storeId, ['promotions', 'catalog'], p.promotionId);
    }, 'sse_promotion_activated');
    domainEventBus.subscribe('contact.updated', (p) => {
      publishStoreInvalidate(p.storeId, ['contacts'], p.customerId);
    }, 'sse_contact_updated');
    domainEventBus.subscribe('agent.config_changed', (p) => {
      publishStoreInvalidate(p.storeId, ['workspace', 'core']);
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
