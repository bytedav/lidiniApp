import { z } from 'zod';

export const mcpJsonRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0').default('2.0'),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().trim().min(1),
  params: z.record(z.string(), z.any()).optional(),
});

export const mcpGetStoreOverviewInputSchema = z.object({});

export const mcpListProductsInputSchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  includeUnavailable: z.boolean().optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

export const mcpGetOrCreatePublishableKeyInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  allowedOrigins: z.array(z.string().trim().min(1).max(240)).max(30).optional(),
});

export const mcpGetApiContractsInputSchema = z.object({});

const emptyStrToUndefined = (val: unknown) => {
  if (typeof val !== 'string') return val == null ? undefined : val;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const mcpOAuthRegisterSchema = z.object({
  client_name: z.preprocess(emptyStrToUndefined, z.string().trim().min(1).max(120).optional()),
  client_uri: z.preprocess(emptyStrToUndefined, z.string().trim().max(500).optional()),
  redirect_uris: z.array(z.string().trim().min(1).max(1000)).min(1).max(10),
  grant_types: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  response_types: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  token_endpoint_auth_method: z.preprocess(
    emptyStrToUndefined,
    z.enum(['none', 'client_secret_post', 'client_secret_basic']).optional().default('none')
  ),
  scope: z.preprocess(emptyStrToUndefined, z.string().trim().max(500).optional()),
});

export const mcpOAuthAuthorizeQuerySchema = z.object({
  client_id: z.string().trim().min(10).max(4000),
  redirect_uri: z.string().trim().min(8).max(1000),
  response_type: z.literal('code'),
  code_challenge: z
    .string()
    .trim()
    .min(43)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+=*$/, 'code_challenge debe usar codificación base64url válida.'),
  code_challenge_method: z.literal('S256'),
  state: z.string().trim().max(4096).optional(),
  scope: z.string().trim().max(500).optional(),
  resource: z.string().trim().max(1000).optional(),
});

export const mcpOAuthDecisionSchema = mcpOAuthAuthorizeQuerySchema.extend({
  action: z.enum(['approve', 'deny']),
  storeId: z.string().trim().min(1).max(120).optional(),
});

export const mcpOAuthTokenSchema = z.object({
  grant_type: z.enum(['authorization_code', 'refresh_token']),
  code: z.string().trim().max(4000).optional(),
  code_verifier: z.string().trim().max(256).optional(),
  redirect_uri: z.string().trim().max(1000).optional(),
  client_id: z.string().trim().max(4000).optional(),
  client_secret: z.string().trim().max(512).optional(),
  refresh_token: z.string().trim().max(4000).optional(),
  resource: z.string().trim().max(1000).optional(),
});

export const mcpOAuthRevokeSchema = z.object({
  token: z.string().trim().min(1).max(4000),
  token_type_hint: z.enum(['access_token', 'refresh_token']).optional(),
  client_id: z.string().trim().max(4000).optional(),
});

export type McpListProductsInput = z.infer<typeof mcpListProductsInputSchema>;
export type McpGetOrCreatePublishableKeyInput = z.infer<
  typeof mcpGetOrCreatePublishableKeyInputSchema
>;
