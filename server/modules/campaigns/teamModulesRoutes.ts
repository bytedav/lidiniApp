import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { getTeamModulesState, updateTeamModulesState } from './campaignsService';
import { teamModulesPatchSchema } from './campaignsSchemas';

export interface CampaignsSharedContext {
  prisma: PrismaClient;
  resolveStoreAndAuth: (
    req: Request,
    res: Response,
    options?: { checkSuspension?: boolean }
  ) => Promise<{
    store: {
      id: string;
      userId: string;
      username: string;
      businessName?: string;
      isDisabled?: boolean;
      disabledReason?: string | null;
    };
    auth: {
      authenticated: boolean;
      user: { id: string; email?: string; role?: string } | null;
      isAdmin: boolean;
    };
  } | null>;
}

export function createTeamModulesRoutes(shared: CampaignsSharedContext) {
  const { prisma, resolveStoreAndAuth } = shared;
  const router = express.Router();

  // GET /api/campaigns/team-modules?storeSlug=...
  router.get('/team-modules', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const teamModules = await getTeamModulesState(prisma, ctx.store.id);
      return res.json({ success: true, teamModules });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tu equipo' });
    }
  });

  // PATCH /api/campaigns/team-modules
  router.patch('/team-modules', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const parsed = teamModulesPatchSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'Datos inválidos para Tu equipo' });
      }
      const { sellerActive, showCampaignsModule, showMiWebModule } = parsed.data;

      const teamModules = await updateTeamModulesState(
        prisma,
        ctx.store.id,
        {
          ...(typeof sellerActive === 'boolean' ? { sellerActive } : {}),
          ...(typeof showCampaignsModule === 'boolean' ? { showCampaignsModule } : {}),
          ...(typeof showMiWebModule === 'boolean' ? { showMiWebModule } : {}),
        },
        ctx.auth.user?.email || ctx.auth.user?.id || 'owner'
      );

      return res.json({ success: true, teamModules });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/team-modules:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar Tu equipo' });
    }
  });

  return router;
}
