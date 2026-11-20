import express, { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

export interface ShippingPaymentsRouterDeps {
  prisma: PrismaClient;
  getVerifiedAuth: (req: Request, res: Response) => Promise<{
    authenticated: boolean;
    user: { id: string; email?: string; role?: string } | null;
    isAdmin: boolean;
  }>;
  getCachedStoreSummary: (slug: string) => Promise<{
    id: string;
    userId: string;
    username: string;
    businessName?: string;
    isDisabled?: boolean;
    disabledReason?: string | null;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
}

export function createShippingPaymentsRouter(_deps: ShippingPaymentsRouterDeps) {
  const router = express.Router();
  return router;
}
