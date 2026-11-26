import express from 'express';
import type { PrismaClient } from '@prisma/client';
import type { S3Client } from '@aws-sdk/client-s3';
import type { MaintenanceR2Config } from '../../maintenanceAudit';
import type { AdminAuditContext } from './adminSaasService';
import { registerAdminStoresRoutes } from './storesRoutes';
import { registerAdminPlansBillingRoutes } from './plansBillingRoutes';
import { registerAdminContentRoutes } from './contentRoutes';
import { registerAdminSecurityMaintenanceRoutes } from './securityMaintenanceRoutes';

export interface AdminSaasRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: express.Request, res: express.Response) => Promise<any>;
  getVerifiedAdminUser: (req: express.Request, res: express.Response) => Promise<any>;
  getCachedStoreSummary: (slugOrId: string) => Promise<any>;
  isStoreAdminSuspended: (store: {
    isDisabled?: boolean | null;
    disabledReason?: string | null;
    suspensionReason?: string | null;
  }) => boolean;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  invalidateUserCache: (userId: string) => void;
  invalidateUserCacheForUsersOrEmails?: (targets: {
    userIds?: string[];
    emails?: string[];
  }) => Promise<any>;
  invalidateRubrosCache?: () => void;
  cleanupChatbotStoreState: (storeId: string) => void;
  deleteFromStorage: (urlOrKey: string) => Promise<boolean>;
  getS3Client: () => { s3: S3Client | null; config: MaintenanceR2Config };
  localUploadsDir: string;
  privateUploadsDir: string;
  pendingPrivateUploadOwners: Map<string, { userId: string; expiresAt: number }>;
}

export interface AdminSubRouterContext extends AdminSaasRouterDeps {
  buildAuditContext: (req: express.Request, adminUser: any) => AdminAuditContext;
}

function buildAuditContext(req: express.Request, adminUser: any): AdminAuditContext {
  return {
    adminUserId: adminUser?.id,
    adminEmail: adminUser?.email,
    ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
    userAgent: (req.headers['user-agent'] as string) || undefined,
  };
}

export function createAdminSaasRouter(deps: AdminSaasRouterDeps) {
  const router = express.Router();
  const ctx: AdminSubRouterContext = {
    ...deps,
    buildAuditContext,
  };

  registerAdminStoresRoutes(router, ctx);
  registerAdminPlansBillingRoutes(router, ctx);
  registerAdminContentRoutes(router, ctx);
  registerAdminSecurityMaintenanceRoutes(router, ctx);

  return router;
}
