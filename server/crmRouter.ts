/**
 * Re-export de compatibilidad hacia `server/modules/crm`.
 * Mantener durante la transición expand-and-contract de Fase 3.
 */
export {
  createCrmRouter,
  parseInternationalPhone,
  type CrmRouterDeps,
} from './modules/crm';
