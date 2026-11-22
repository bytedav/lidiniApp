import type { PrismaClient } from '@prisma/client';
import type { ModuleActorRole, ModulePermission } from '../core';

export type AgentExecutionMode = 'ventas' | 'administracion';

export type AiActionLogStatus = 'executed' | 'rolled_back' | 'failed';

export interface AgentToolCallTrace {
  toolName: string;
  moduleKey: string;
  args: Record<string, any>;
  isMutating: boolean;
  requiresConfirmation: boolean;
  status: 'executed' | 'pending_confirmation' | 'blocked' | 'failed';
  summary: string;
  actionLogId?: string | null;
}

export interface AgentPendingConfirmation {
  confirmationId: string;
  storeId: string;
  userId: string;
  actorLabel: string;
  toolName: string;
  moduleKey: string;
  args: Record<string, any>;
  previewSummary: string;
  previewData?: unknown;
  beforeJson?: Record<string, any> | null;
  reversible: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface AiActionLogRecord {
  id: string;
  storeId: string;
  userId?: string | null;
  actorRole: string;
  mode: AgentExecutionMode;
  moduleKey: string;
  toolName: string;
  argsJson: Record<string, any>;
  beforeJson?: Record<string, any> | null;
  afterJson?: Record<string, any> | null;
  reversible: boolean;
  status: AiActionLogStatus;
  summary?: string | null;
  rolledBackAt?: string | null;
  createdAt: string;
}

export interface RunPlatformAgentTurnParams {
  prisma: PrismaClient;
  storeId: string;
  storeUsername?: string;
  userId?: string;
  actorRole: ModuleActorRole;
  actorLabel: string;
  grantedPermissions: ModulePermission[];
  mode: AgentExecutionMode;
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  baseUrl?: string;
}

export interface RunPlatformAgentTurnResult {
  ok: boolean;
  mode: AgentExecutionMode;
  replyText: string;
  providerUsed: 'openai-compatible' | 'anthropic' | 'gemini' | 'none';
  toolCalls: AgentToolCallTrace[];
  pendingConfirmation: AgentPendingConfirmation | null;
  injectionDetected: boolean;
  error?: string;
}
