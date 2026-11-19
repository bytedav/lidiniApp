import { moduleRegistry } from '../core';
import { catalogModule } from './catalog';
import { promotionsModule } from './promotions';
import { ordersModule } from './orders';

let initialized = false;

/**
 * Registra todos los módulos de la plataforma en `moduleRegistry`.
 * Idempotente: seguro de llamar múltiples veces en arranque o tests.
 */
export function registerAllPlatformModules() {
  if (!initialized) {
    moduleRegistry.register(catalogModule);
    moduleRegistry.register(promotionsModule);
    moduleRegistry.register(ordersModule);
    initialized = true;
  }
  return moduleRegistry.listAllModules();
}

export { catalogModule, ordersModule, promotionsModule };
