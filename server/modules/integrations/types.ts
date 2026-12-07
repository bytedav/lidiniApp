import type { PrismaClient } from '@prisma/client';
import type { ZodTypeAny } from 'zod';
import type { PlanTierKey } from '../../core';

export type IntegrationAuthType = 'internal_route' | 'oauth2' | 'api_key' | 'webhook';

export type IntegrationCategory =
  | 'messaging'
  | 'payments'
  | 'ecommerce'
  | 'automation'
  | 'ai';

export interface IntegrationConfigField {
  key: string;
  label: string;
  type: 'url' | 'text' | 'password' | 'select' | 'multiselect' | 'boolean';
  required?: boolean;
  secret?: boolean;
  placeholder?: string;
  description?: string;
  options?: Array<{ value: string; label: string }>;
  defaultValue?: unknown;
}

export interface IntegrationConnectContext {
  prisma: PrismaClient;
  storeId: string;
  storeSlug: string;
  rawConfig: Record<string, any>;
  existingConfig?: Record<string, any> | null;
}

export interface IntegrationTestContext {
  prisma: PrismaClient;
  storeId: string;
  storeSlug: string;
  configJson: Record<string, any>;
}

export interface IntegrationTestResult {
  ok: boolean;
  status?: number;
  message: string;
  latencyMs?: number;
}

export interface IntegrationProviderDefinition {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  authType: IntegrationAuthType;
  iconKey: string;
  accentColor?: string;
  badgeLabel?: string;
  routeTarget?: string;
  requiresPlan?: PlanTierKey | null;
  supportsDisconnect?: boolean;
  supportsTest?: boolean;
  details: string[];
  configFields: IntegrationConfigField[];
  configSchema: ZodTypeAny;
  onConnect?: (ctx: IntegrationConnectContext) => Promise<{
    externalLabel: string;
    configJson: Record<string, any>;
  }>;
  onTest?: (ctx: IntegrationTestContext) => Promise<IntegrationTestResult>;
  toPublicConfig?: (configJson: Record<string, any> | null) => Record<string, any> | null;
}

export interface IntegrationCatalogItem {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  authType: IntegrationAuthType;
  iconKey: string;
  accentColor?: string;
  badgeLabel?: string;
  routeTarget?: string;
  requiresPlan: PlanTierKey | null;
  planAllowed: boolean;
  supportsDisconnect: boolean;
  supportsTest: boolean;
  details: string[];
  configFields: IntegrationConfigField[];
  connected: boolean;
  externalLabel: string | null;
  connectedAt: string | null;
  publicConfig: Record<string, any> | null;
}
