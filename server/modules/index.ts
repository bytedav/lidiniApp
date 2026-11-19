import { moduleRegistry } from '../core';
import { catalogModule } from './catalog';
import { promotionsModule } from './promotions';
import { ordersModule } from './orders';
import { cajaModule } from './caja';
import { crmModule } from './crm';
import { campaignsModule } from './campaigns';
import { miWebModule } from './mi_web';
import { shippingPaymentsModule } from './shipping_payments';
import { reportsModule } from './reports';
import { plansBillingModule } from './plans_billing';
import { chatbotModule } from './chatbot';
import { adminSaasModule } from './admin_saas';
import { authModule } from './auth';
import { mediaR2Module } from './media_r2';
import { storeSettingsModule } from './store_settings';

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
    moduleRegistry.register(campaignsModule);
    moduleRegistry.register(miWebModule);
    moduleRegistry.register(shippingPaymentsModule);
    moduleRegistry.register(reportsModule);
    moduleRegistry.register(plansBillingModule);
    moduleRegistry.register(chatbotModule);
    moduleRegistry.register(adminSaasModule);
    moduleRegistry.register(mediaR2Module);
    moduleRegistry.register(storeSettingsModule);
    initialized = true;
  }
  return moduleRegistry.listAllModules();
}

export {
  adminSaasModule,
  authModule,
  cajaModule,
  campaignsModule,
  catalogModule,
  chatbotModule,
  crmModule,
  mediaR2Module,
  miWebModule,
  ordersModule,
  plansBillingModule,
  promotionsModule,
  reportsModule,
  shippingPaymentsModule,
  storeSettingsModule,
};
