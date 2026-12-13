import { z } from 'zod';

export const createFeedbackRequestSchema = z.object({
  storeSlug: z.string().optional().nullable(),
  message: z.string().trim().min(1, 'Falta el mensaje'),
});

export const deleteAdminNewsRequestSchema = z.object({
  newsId: z.string().trim().min(1, 'Falta newsId'),
});

export const deleteAdminStoreRequestSchema = z.object({
  storeId: z.string().trim().min(1, 'Falta storeId'),
  hardDelete: z.boolean().optional(),
});

export const reviewAdminRechargeRequestSchema = z.object({
  txId: z.string().trim().min(1, 'Faltan parámetros requeridos (txId, newStatus)'),
  newStatus: z.enum(['completado', 'rechazado']),
  adminNotes: z.string().optional().nullable(),
  badge: z.string().optional().nullable(),
});

export const updateAdminSaasConfigRequestSchema = z.object({}).passthrough();

export const updateAdminStoreNotesRequestSchema = z.object({
  storeId: z.string().trim().min(1, 'Falta storeId'),
  adminNotes: z.string().optional().nullable(),
});

export const adjustAdminStoreBalanceRequestSchema = z.object({
  storeId: z.string().trim().min(1, 'Falta storeId'),
  mode: z.enum(['credit', 'debit']).optional().default('credit'),
  amount: z
    .any()
    .transform((v) => Number(v))
    .refine((n) => Number.isFinite(n) && n > 0, { message: 'El monto debe ser mayor a 0' })
    .refine((n) => n <= 99_999_999.99, {
      message: 'El monto máximo permitido es S/ 99,999,999.99',
    })
    .transform((n) => Number(n.toFixed(2))),
  bonusAmount: z
    .any()
    .optional()
    .transform((v) => (v === undefined || v === null || v === '' ? 0 : Number(v)))
    .refine((n) => Number.isFinite(n) && n >= 0 && n <= 99_999_999.99, {
      message: 'Bono inválido (máximo S/ 99,999,999.99)',
    })
    .transform((n) => Number(n.toFixed(2))),
  reason: z.string().trim().min(1, 'Debes indicar el motivo del movimiento'),
});

export const updateAdminStoreSubscriptionRequestSchema = z.object({
  storeId: z.string().trim().min(1, 'Faltan parámetros requeridos (storeId, planName)'),
  planName: z.string().trim().min(1, 'Faltan parámetros requeridos (storeId, planName)'),
  billingCycle: z.string().optional().nullable(),
  planExpiryDate: z.string().optional().nullable(),
  planIsActive: z.boolean().optional().default(true),
  reason: z.string().optional().nullable(),
});

export const upsertAdminRubroRequestSchema = z.object({
  id: z.string().optional().nullable(),
  name: z.string().trim().min(1, 'El nombre del rubro es obligatorio'),
  sortOrder: z.coerce.number().optional(),
  isActive: z.boolean().optional(),
});

export const toggleAdminStoreStatusRequestSchema = z.object({
  storeId: z.string().trim().min(1, 'Falta storeId'),
  isDisabled: z.unknown().optional(),
  reason: z.string().optional().nullable(),
});

export const updateAdminPlanRequestSchema = z.object({
  planId: z.string().trim().min(1, 'Falta planId o planData'),
  planData: z.record(z.string(), z.any()),
});

export const upsertAdminNewsRequestSchema = z.object({
  id: z.string().optional().nullable(),
  badge: z.string().optional().nullable(),
  version: z.string().trim().max(40).optional().nullable(),
  title: z.string().trim().min(1, 'El título y la descripción son obligatorios'),
  description: z.string().trim().min(1, 'El título y la descripción son obligatorios'),
  isPublished: z.boolean().optional(),
});

export const upsertAdminAnnouncementRequestSchema = z.object({
  id: z.string().optional().nullable(),
  badge: z.string().optional().nullable(),
  title: z.string().trim().min(1, 'El título y el mensaje son obligatorios'),
  description: z.string().trim().min(1, 'El título y el mensaje son obligatorios'),
  ctaUrl: z.string().trim().max(500).optional().nullable(),
  isGlobal: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  storeId: z.string().optional().nullable(),
  storeIds: z.array(z.string().trim().min(1)).optional(),
});

export const deleteAdminAnnouncementRequestSchema = z.object({
  announcementId: z.string().trim().min(1, 'Falta announcementId'),
});

export const upsertAdminBlogRequestSchema = z.object({
  id: z.string().optional().nullable(),
  title: z.string().trim().min(1, 'El título y contenido del artículo son obligatorios'),
  content: z.string().trim().min(1, 'El título y contenido del artículo son obligatorios'),
  coverImageUrl: z.string().trim().max(1000).optional().nullable(),
  categoryId: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  isPublished: z.boolean().optional(),
});

export const deleteAdminBlogRequestSchema = z.object({
  postId: z.string().trim().min(1, 'Falta postId'),
});

export const upsertAdminTutorialRequestSchema = z.object({
  id: z.string().optional().nullable(),
  title: z.string().trim().min(1, 'El título y el video son obligatorios'),
  description: z.string().trim().max(2000).optional().nullable(),
  categoryId: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  videoUrl: z.string().trim().min(1, 'Debes subir un video o ingresar una URL válida'),
  isPublished: z.boolean().optional(),
});

export const deleteAdminTutorialRequestSchema = z.object({
  tutorialId: z.string().trim().min(1, 'Falta tutorialId'),
});

export const upsertAdminContentCategoryRequestSchema = z.object({
  id: z.string().trim().max(120).optional().nullable(),
  name: z.string().trim().min(1, 'El nombre de la categoría es obligatorio').max(80, 'Máximo 80 caracteres'),
  sortOrder: z.coerce.number().optional(),
});

export const updateAdminUserRoleRequestSchema = z.object({
  userId: z.string().trim().min(1, 'Falta userId'),
  role: z.string().optional(),
  isActive: z.boolean().optional(),
});

export const runR2AuditRequestSchema = z.object({
  dryRun: z.boolean().optional(),
  graceMinutes: z.number().finite().optional(),
  checkExternalUrls: z.boolean().optional(),
});

export const runDbOrphansAuditRequestSchema = z.object({
  dryRun: z.boolean().optional(),
  cleanSoftDeletedStores: z.boolean().optional(),
  cleanOrphanUsers: z.boolean().optional(),
  cleanAuthOrphanUsers: z.boolean().optional(),
});

export const adminSaasGetMetricsToolArgsSchema = z.object({});

export const adminSaasListPendingRechargesToolArgsSchema = z.object({});

export const upsertAdminStoreMemberRequestSchema = z.object({
  email: z.string().trim().email('Ingresa un correo electrónico válido'),
  name: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  role: z.enum(['Admin', 'Usuario']).optional().default('Admin'),
  status: z.enum(['active', 'pending']).optional().default('active'),
});

export const bulkToggleStoresRequestSchema = z.object({
  storeIds: z.array(z.string().trim().min(1)).min(1, 'Selecciona al menos una empresa').max(100),
  isDisabled: z.boolean(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const bulkNotifyStoresRequestSchema = z.object({
  storeIds: z.array(z.string().trim().min(1)).min(1, 'Selecciona al menos una empresa').max(100),
  badge: z
    .enum(['NUEVO', 'MEJORA', 'ACTUALIZACION', 'AVISO', 'IMPORTANTE', 'MANTENIMIENTO', 'PROMO'])
    .optional()
    .default('AVISO'),
  title: z.string().trim().min(1, 'El título es obligatorio').max(160),
  description: z.string().trim().min(1, 'El mensaje es obligatorio').max(2000),
});

export const updateAdminStoreModulesRequestSchema = z.object({
  storeId: z.string().trim().min(1, 'Falta storeId'),
  showMiWebModule: z.boolean().optional(),
  moduleMayoristas: z.boolean().optional(),
  moduleAsesores: z.boolean().optional(),
});

export const updateAdminPlatformMpConfigSchema = z.object({
  enabled: z.boolean().optional(),
  environment: z.enum(['production', 'sandbox']).optional(),
  publicKey: z.string().trim().max(250).optional(),
  accessToken: z.string().trim().max(500).optional(),
  webhookSecret: z.string().trim().max(500).optional(),
  clearAccessToken: z.boolean().optional(),
  clearWebhookSecret: z.boolean().optional(),
});

export const testAdminPlatformMpConfigSchema = z.object({
  accessToken: z.string().trim().max(500).optional(),
});

