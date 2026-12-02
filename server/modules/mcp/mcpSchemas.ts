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

export type McpListProductsInput = z.infer<typeof mcpListProductsInputSchema>;
export type McpGetOrCreatePublishableKeyInput = z.infer<
  typeof mcpGetOrCreatePublishableKeyInputSchema
>;
