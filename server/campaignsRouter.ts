/**
 * Re-export de compatibilidad hacia `server/modules/campaigns`.
 * Mantener durante la transición expand-and-contract de Fase 3.
 */
export {
  createCampaignsRouter,
  extractTemplateVarKeys,
  slugifyMetaName,
  type CampaignsRouterDeps,
} from './modules/campaigns';
