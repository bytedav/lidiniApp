import express, { Request, Response } from 'express';
import {
  CampaignStatus,
  CampaignTemplateCategory,
  CampaignTemplateStatus,
  CampaignType,
  PrismaClient,
} from '@prisma/client';
import {
  getEvolutionConfig,
  normalizeEvolutionInstanceName,
  sendEvolutionTextMessage,
} from './chatbot/evolutionClient';
import { getOrCreateChatbotConfig, updateChatbotConfig } from './chatbot/chatbotStoreRepo';

export interface CampaignsRouterDeps {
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
  isStoreAdminSuspended: (store: any) => boolean;
}

const META_REASON_UNCONFIGURED = 'Las credenciales de WhatsApp/Meta aún no están configuradas.';

function hasMetaCloudCredentials(): boolean {
  const token = (process.env.META_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_META_TOKEN || '').trim();
  const wabaId = (process.env.META_WABA_ID || process.env.WHATSAPP_META_WABA_ID || '').trim();
  return Boolean(token && wabaId);
}

export function slugifyMetaName(raw: string): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'plantilla_lidini';
}

function slugifyColumnKey(label: string): string {
  return (
    String(label || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || `col_${Date.now().toString(36)}`
  );
}

export function extractTemplateVarKeys(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const regex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const key = m[1].trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function validateTemplateForMeta(tpl: {
  name: string;
  metaName: string;
  headerType: string;
  headerText: string;
  bodyText: string;
  footerText: string;
  buttons: Array<{
    buttonType: string;
    text: string;
    url?: string | null;
    phoneNumber?: string | null;
    exampleValue?: string | null;
  }>;
  variables: Array<{
    varKey: string;
    sampleValue: string;
  }>;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const metaName = slugifyMetaName(tpl.metaName || tpl.name);
  if (!/^[a-z0-9_]{1,64}$/.test(metaName)) {
    errors.push('El nombre técnico en Meta debe usar solo minúsculas, números y guion bajo.');
  }
  if (tpl.headerType === 'text' && tpl.headerText.trim().length > 60) {
    errors.push('El encabezado no puede superar 60 caracteres.');
  }
  const body = (tpl.bodyText || '').trim();
  if (!body) {
    errors.push('El cuerpo del mensaje no puede estar vacío.');
  } else {
    if (body.length > 1024) {
      errors.push('El cuerpo del mensaje supera los 1024 caracteres permitidos.');
    }
    if (/^\{\{[^}]+\}\}/.test(body) || /\{\{[^}]+\}\}$/.test(body)) {
      errors.push('El cuerpo del mensaje no puede comenzar ni terminar directamente con una variable.');
    }
  }
  if ((tpl.footerText || '').trim().length > 60) {
    errors.push('El pie de mensaje no puede superar 60 caracteres.');
  }

  for (const btn of tpl.buttons || []) {
    const btnText = (btn.text || '').trim();
    if (btnText.length < 1 || btnText.length > 25) {
      errors.push('El texto del botón debe tener entre 1 y 25 caracteres.');
      break;
    }
    if (btn.buttonType === 'phone') {
      const phone = String(btn.phoneNumber || '').trim();
      if (!/^\+\d{8,15}$/.test(phone)) {
        errors.push('El teléfono del botón Llamar debe incluir código de país (ej: +51987654321).');
        break;
      }
    }
    if (btn.buttonType === 'url') {
      const url = String(btn.url || '').trim();
      if (!url.startsWith('https://') || url.length > 2000) {
        errors.push('La URL del botón debe empezar con https:// y tener máximo 2000 caracteres.');
        break;
      }
    }
    if (btn.buttonType === 'copy_code') {
      const code = String(btn.exampleValue || '').trim();
      if (code.length < 1 || code.length > 15) {
        errors.push('El código de ejemplo para copiar debe tener entre 1 y 15 caracteres.');
        break;
      }
    }
  }

  const usedVars = extractTemplateVarKeys(`${tpl.headerText || ''} ${tpl.bodyText || ''}`);
  for (const key of usedVars) {
    const found = (tpl.variables || []).find((v) => v.varKey === key);
    if (!found || !String(found.sampleValue || '').trim()) {
      errors.push(`Agrega un ejemplo real para la variable {{${key}}} antes de enviar a Meta.`);
      break;
    }
  }

  return { valid: errors.length === 0, errors };
}

function serializeTemplate(row: any) {
  return {
    id: row.id,
    storeId: row.storeId,
    presetKey: row.presetKey || null,
    name: row.name,
    metaName: row.metaName,
    status: row.status,
    statusReason: row.statusReason || null,
    category: row.category,
    language: row.language,
    quality: row.quality || null,
    headerType: row.headerType || 'none',
    headerText: row.headerText || '',
    bodyText: row.bodyText || '',
    footerText: row.footerText || '',
    buttons: (row.buttons || [])
      .slice()
      .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((b: any) => ({
        id: b.id,
        buttonType: b.buttonType,
        text: b.text || '',
        url: b.url || '',
        phoneNumber: b.phoneNumber || '',
        exampleValue: b.exampleValue || '',
        sortOrder: b.sortOrder ?? 0,
      })),
    variables: (row.variables || [])
      .slice()
      .sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((v: any) => ({
        id: v.id,
        varKey: v.varKey,
        source: v.source || 'external_api',
        fallbackAction: v.fallbackAction || 'use_fallback',
        fallbackValue: v.fallbackValue || '',
        sampleValue: v.sampleValue || '',
        sortOrder: v.sortOrder ?? 0,
      })),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

function serializeCampaign(row: any) {
  return {
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    type: row.type,
    triggerKey: row.triggerKey || null,
    status: row.status,
    whenLabel: row.whenLabel || '',
    segmentId: row.segmentId || null,
    segmentName: row.segment?.name || null,
    builtinSegmentKey: row.builtinSegmentKey || null,
    templateId: row.templateId || null,
    templateName: row.template?.name || null,
    customMessage: row.customMessage || '',
    configJson: row.configJson || {},
    recipientCount: Number(row.recipientCount || 0),
    sentCount: Number(row.sentCount || 0),
    failedCount: Number(row.failedCount || 0),
    scheduledAt: row.scheduledAt ? new Date(row.scheduledAt).toISOString() : null,
    sentAt: row.sentAt ? new Date(row.sentAt).toISOString() : null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function createCampaignsRouter(deps: CampaignsRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
  } = deps;

  const router = express.Router();

  async function resolveStoreAndAuth(
    req: Request,
    res: Response,
    options: { checkSuspension?: boolean } = {}
  ) {
    const rawSlug = String(req.query.storeSlug || req.body?.storeSlug || '').trim();
    if (!rawSlug) {
      res.status(400).json({ success: false, error: 'Falta storeSlug' });
      return null;
    }
    const cleanSlug = rawSlug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    const [store, auth] = await Promise.all([
      getCachedStoreSummary(cleanSlug),
      getVerifiedAuth(req, res),
    ]);
    if (!store) {
      res.status(404).json({ success: false, error: 'Tienda no encontrada' });
      return null;
    }
    if (!auth.authenticated || !auth.user) {
      res.status(401).json({ success: false, error: 'No autenticado o sesión expirada' });
      return null;
    }
    if (!isStoreOwnerOrAdmin(auth, store.userId)) {
      res.status(403).json({ success: false, error: 'Acceso denegado' });
      return null;
    }
    if (options.checkSuspension && !auth.isAdmin && isStoreAdminSuspended(store)) {
      res.status(403).json({ success: false, error: 'Cuenta suspendida por el administrador.' });
      return null;
    }
    return { store, auth };
  }

  async function ensureStoreCampaignDefaults(storeId: string) {
    const existingShalom = await prisma.campaign.findFirst({
      where: { storeId, triggerKey: 'shalom_tracking' },
    });
    if (!existingShalom) {
      await prisma.campaign.create({
        data: {
          storeId,
          name: 'Seguimiento de envíos Shalom',
          type: 'automatizacion',
          triggerKey: 'shalom_tracking',
          status: 'apagado',
          whenLabel: 'Al entregar el paquete a Shalom y al llegar a la agencia',
          configJson: {
            notifyOnDispatch: true,
            notifyOnArrival: true,
            dispatchMessage:
              'Hola {{name}}, tu pedido #{{order_number}} ya fue entregado a Shalom. Código de seguimiento: {{tracking_code}}.',
            arrivalMessage:
              'Hola {{name}}, tu pedido #{{order_number}} ya llegó a la agencia Shalom de destino. Recuerda llevar tu DNI para recogerlo.',
          },
        },
      });
    }

    const templateCount = await prisma.campaignTemplate.count({ where: { storeId } });
    if (templateCount === 0) {
      await prisma.campaignTemplate.create({
        data: {
          storeId,
          presetKey: 'order_confirm',
          name: 'Confirmación de pedido',
          metaName: 'confirmacion_de_pedido',
          status: 'no_enviada',
          statusReason: META_REASON_UNCONFIGURED,
          category: 'utilidad',
          language: 'es',
          headerType: 'none',
          headerText: '',
          bodyText:
            'Hola, {{name}}. Recibimos tu pedido {{order_name}}: {{products}} Total: {{total_price}} Te avisamos apenas salga el envío 📦',
          footerText: '',
          variables: {
            create: [
              { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'cliente', sampleValue: 'María', sortOrder: 0 },
              { varKey: 'order_name', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: '#1001', sampleValue: '#1042', sortOrder: 1 },
              { varKey: 'products', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'tus productos', sampleValue: '2x Camiseta básica', sortOrder: 2 },
              { varKey: 'total_price', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'S/ 0.00', sampleValue: 'S/ 120.00', sortOrder: 3 },
            ],
          },
        },
      });
    }
  }

  // GET /api/campaigns?storeSlug=...
  router.get('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const { store } = ctx;

      await ensureStoreCampaignDefaults(store.id);
      const chatbotCfg = await getOrCreateChatbotConfig(store.id, store.username);

      const [campaigns, templates, customColumns, segments, shalomRow, optInCount, totalCustomers] =
        await Promise.all([
          prisma.campaign.findMany({
            where: { storeId: store.id },
            include: {
              segment: { select: { id: true, name: true } },
              template: { select: { id: true, name: true, status: true } },
            },
            orderBy: [{ triggerKey: 'asc' }, { createdAt: 'desc' }],
          }),
          prisma.campaignTemplate.findMany({
            where: { storeId: store.id },
            include: {
              buttons: { orderBy: { sortOrder: 'asc' } },
              variables: { orderBy: { sortOrder: 'asc' } },
            },
            orderBy: { createdAt: 'desc' },
          }),
          prisma.campaignCustomColumn.findMany({
            where: { storeId: store.id },
            orderBy: { sortOrder: 'asc' },
          }),
          prisma.contactSegment.findMany({
            where: { storeId: store.id },
            select: { id: true, name: true },
            orderBy: { createdAt: 'desc' },
          }),
          prisma.storeShippingIntegration.findUnique({
            where: { storeId_provider: { storeId: store.id, provider: 'shalom' } },
            select: { isConnected: true, accountUser: true, originAgency: true },
          }),
          prisma.storeCustomer.count({
            where: { storeId: store.id, optInStatus: { not: 'de_baja' } },
          }),
          prisma.storeCustomer.count({
            where: { storeId: store.id },
          }),
        ]);

      return res.json({
        success: true,
        campaigns: campaigns.map(serializeCampaign),
        templates: templates.map(serializeTemplate),
        customColumns: customColumns.map((col) => ({
          id: col.id,
          tableScope: col.tableScope,
          key: col.key,
          label: col.label,
          isVisible: col.isVisible,
          sortOrder: col.sortOrder,
        })),
        segments,
        shalomConnected: Boolean(shalomRow?.isConnected),
        shalomAccountUser: shalomRow?.accountUser || null,
        hasMetaCredentials: hasMetaCloudCredentials(),
        reachableContactsCount: optInCount,
        totalContactsCount: totalCustomers,
        whatsappStatus: {
          connectionStatus: chatbotCfg.connectionStatus,
          connectedPhone: chatbotCfg.connectedPhone || null,
          isEnabled: chatbotCfg.isEnabled,
          hasConnectedBefore: chatbotCfg.hasConnectedBefore,
        },
        teamModules: {
          sellerActive: chatbotCfg.sellerActive,
          showCampaignsModule: chatbotCfg.showCampaignsModule,
          showMiWebModule: chatbotCfg.showMiWebModule,
          showCommentsModule: chatbotCfg.showCommentsModule,
        },
      });
    } catch (err: any) {
      console.error('Error in GET /api/campaigns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar campañas' });
    }
  });

  // GET /api/campaigns/team-modules?storeSlug=...
  router.get('/team-modules', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const cfg = await getOrCreateChatbotConfig(ctx.store.id, ctx.store.username);
      return res.json({
        success: true,
        teamModules: {
          sellerActive: cfg.sellerActive,
          showCampaignsModule: cfg.showCampaignsModule,
          showMiWebModule: cfg.showMiWebModule,
          showCommentsModule: cfg.showCommentsModule,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al cargar tu equipo' });
    }
  });

  // PATCH /api/campaigns/team-modules
  router.patch('/team-modules', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const { sellerActive, showCampaignsModule, showMiWebModule, showCommentsModule } = req.body || {};

      const cfg = await getOrCreateChatbotConfig(ctx.store.id, ctx.store.username);
      const updated = await updateChatbotConfig(ctx.store.id, {
        ...(typeof sellerActive === 'boolean' ? { sellerActive } : {}),
        ...(typeof showCampaignsModule === 'boolean' ? { showCampaignsModule } : {}),
        ...(typeof showMiWebModule === 'boolean' ? { showMiWebModule } : {}),
        ...(typeof showCommentsModule === 'boolean' ? { showCommentsModule } : {}),
      } as any);

      return res.json({
        success: true,
        teamModules: {
          sellerActive: updated?.sellerActive ?? cfg.sellerActive,
          showCampaignsModule: updated?.showCampaignsModule ?? cfg.showCampaignsModule,
          showMiWebModule: updated?.showMiWebModule ?? cfg.showMiWebModule,
          showCommentsModule: updated?.showCommentsModule ?? cfg.showCommentsModule,
        },
      });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/team-modules:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar Tu equipo' });
    }
  });

  // POST /api/campaigns/templates
  router.post('/templates', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const body = req.body || {};
      const name = String(body.name || 'Nueva plantilla').trim() || 'Nueva plantilla';
      const metaName = slugifyMetaName(body.metaName || name);
      const category: CampaignTemplateCategory = body.category === 'utilidad' ? 'utilidad' : 'marketing';
      const language = String(body.language || 'es').trim() || 'es';
      const headerType = body.headerType === 'text' ? 'text' : 'none';
      const headerText = String(body.headerText || '');
      const bodyText = String(body.bodyText || '');
      const footerText = String(body.footerText || '');
      const buttonsInput = Array.isArray(body.buttons) ? body.buttons : [];
      const variablesInput = Array.isArray(body.variables) ? body.variables : [];

      const created = await prisma.campaignTemplate.create({
        data: {
          storeId: ctx.store.id,
          presetKey: body.presetKey ? String(body.presetKey) : null,
          name,
          metaName,
          status: 'borrador',
          statusReason: null,
          category,
          language,
          headerType,
          headerText,
          bodyText,
          footerText,
          buttons: {
            create: buttonsInput.map((b: any, idx: number) => ({
              buttonType: String(b.buttonType || 'quick_reply'),
              text: String(b.text || ''),
              url: b.url ? String(b.url) : null,
              phoneNumber: b.phoneNumber ? String(b.phoneNumber) : null,
              exampleValue: b.exampleValue ? String(b.exampleValue) : null,
              sortOrder: idx,
            })),
          },
          variables: {
            create: variablesInput.map((v: any, idx: number) => ({
              varKey: String(v.varKey || '').trim(),
              source: String(v.source || 'external_api'),
              fallbackAction: String(v.fallbackAction || 'use_fallback'),
              fallbackValue: String(v.fallbackValue || ''),
              sampleValue: String(v.sampleValue || ''),
              sortOrder: idx,
            })).filter((v: any) => Boolean(v.varKey)),
          },
        },
        include: {
          buttons: { orderBy: { sortOrder: 'asc' } },
          variables: { orderBy: { sortOrder: 'asc' } },
        },
      });

      return res.json({ success: true, template: serializeTemplate(created) });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/templates:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear plantilla' });
    }
  });

  // PATCH /api/campaigns/templates/:id
  router.patch('/templates/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const templateId = String(req.params.id || '');
      const existing = await prisma.campaignTemplate.findFirst({
        where: { id: templateId, storeId: ctx.store.id },
      });
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada' });
      }

      const body = req.body || {};
      const updated = await prisma.$transaction(async (tx) => {
        if (Array.isArray(body.buttons)) {
          await tx.campaignTemplateButton.deleteMany({ where: { templateId } });
          if (body.buttons.length > 0) {
            await tx.campaignTemplateButton.createMany({
              data: body.buttons.map((b: any, idx: number) => ({
                templateId,
                buttonType: String(b.buttonType || 'quick_reply'),
                text: String(b.text || ''),
                url: b.url ? String(b.url) : null,
                phoneNumber: b.phoneNumber ? String(b.phoneNumber) : null,
                exampleValue: b.exampleValue ? String(b.exampleValue) : null,
                sortOrder: idx,
              })),
            });
          }
        }

        if (Array.isArray(body.variables)) {
          await tx.campaignTemplateVariable.deleteMany({ where: { templateId } });
          const cleanVars = body.variables
            .map((v: any, idx: number) => ({
              templateId,
              varKey: String(v.varKey || '').trim(),
              source: String(v.source || 'external_api'),
              fallbackAction: String(v.fallbackAction || 'use_fallback'),
              fallbackValue: String(v.fallbackValue || ''),
              sampleValue: String(v.sampleValue || ''),
              sortOrder: idx,
            }))
            .filter((v: any) => Boolean(v.varKey));

          const seenKeys = new Set<string>();
          const dedupedVars = cleanVars.filter((v: any) => {
            if (seenKeys.has(v.varKey)) return false;
            seenKeys.add(v.varKey);
            return true;
          });

          if (dedupedVars.length > 0) {
            await tx.campaignTemplateVariable.createMany({ data: dedupedVars });
          }
        }

        return tx.campaignTemplate.update({
          where: { id: templateId },
          data: {
            ...(body.name !== undefined ? { name: String(body.name || 'Sin nombre').trim() || 'Sin nombre' } : {}),
            ...(body.metaName !== undefined ? { metaName: slugifyMetaName(body.metaName) } : {}),
            ...(body.category === 'marketing' || body.category === 'utilidad'
              ? { category: body.category }
              : {}),
            ...(body.language !== undefined ? { language: String(body.language || 'es') } : {}),
            ...(body.headerType !== undefined
              ? { headerType: body.headerType === 'text' ? 'text' : 'none' }
              : {}),
            ...(body.headerText !== undefined ? { headerText: String(body.headerText || '') } : {}),
            ...(body.bodyText !== undefined ? { bodyText: String(body.bodyText || '') } : {}),
            ...(body.footerText !== undefined ? { footerText: String(body.footerText || '') } : {}),
          },
          include: {
            buttons: { orderBy: { sortOrder: 'asc' } },
            variables: { orderBy: { sortOrder: 'asc' } },
          },
        });
      });

      return res.json({ success: true, template: serializeTemplate(updated) });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/templates/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al guardar plantilla' });
    }
  });

  // DELETE /api/campaigns/templates/:id
  router.delete('/templates/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const templateId = String(req.params.id || '');
      const existing = await prisma.campaignTemplate.findFirst({
        where: { id: templateId, storeId: ctx.store.id },
      });
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada' });
      }
      await prisma.campaignTemplate.delete({ where: { id: templateId } });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar plantilla' });
    }
  });

  // POST /api/campaigns/templates/:id/submit-meta
  router.post('/templates/:id/submit-meta', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const templateId = String(req.params.id || '');
      const tpl = await prisma.campaignTemplate.findFirst({
        where: { id: templateId, storeId: ctx.store.id },
        include: {
          buttons: { orderBy: { sortOrder: 'asc' } },
          variables: { orderBy: { sortOrder: 'asc' } },
        },
      });
      if (!tpl) {
        return res.status(404).json({ success: false, error: 'Plantilla no encontrada' });
      }

      const validation = validateTemplateForMeta(tpl);
      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: validation.errors[0] || 'Revisa los campos de la plantilla antes de enviar.',
          errors: validation.errors,
        });
      }

      const metaToken = (process.env.META_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_META_TOKEN || '').trim();
      const wabaId = (process.env.META_WABA_ID || process.env.WHATSAPP_META_WABA_ID || '').trim();

      if (!metaToken || !wabaId) {
        const updated = await prisma.campaignTemplate.update({
          where: { id: templateId },
          data: {
            status: 'no_enviada',
            statusReason: META_REASON_UNCONFIGURED,
          },
          include: {
            buttons: { orderBy: { sortOrder: 'asc' } },
            variables: { orderBy: { sortOrder: 'asc' } },
          },
        });
        return res.json({
          success: true,
          metaSubmitted: false,
          hasMetaCredentials: false,
          message: META_REASON_UNCONFIGURED,
          template: serializeTemplate(updated),
        });
      }

      // Real Meta Cloud API submission when configured
      const metaCategory = tpl.category === 'utilidad' ? 'UTILITY' : 'MARKETING';
      const metaLang = tpl.language === 'en' ? 'en_US' : tpl.language === 'pt_BR' ? 'pt_BR' : 'es';
      const components: any[] = [];
      if (tpl.headerType === 'text' && tpl.headerText.trim()) {
        components.push({ type: 'HEADER', format: 'TEXT', text: tpl.headerText.trim() });
      }
      const varExamples = tpl.variables.map((v) => v.sampleValue || 'ejemplo');
      const indexedBody = tpl.bodyText.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, k) => {
        const idx = tpl.variables.findIndex((v) => v.varKey === k);
        return `{{${idx >= 0 ? idx + 1 : 1}}}`;
      });
      components.push({
        type: 'BODY',
        text: indexedBody,
        ...(varExamples.length > 0 ? { example: { body_text: [varExamples] } } : {}),
      });
      if (tpl.footerText.trim()) {
        components.push({ type: 'FOOTER', text: tpl.footerText.trim() });
      }
      if (tpl.buttons.length > 0) {
        components.push({
          type: 'BUTTONS',
          buttons: tpl.buttons.map((b) => {
            if (b.buttonType === 'url') {
              return { type: 'URL', text: b.text, url: b.url };
            }
            if (b.buttonType === 'phone') {
              return { type: 'PHONE_NUMBER', text: b.text, phone_number: b.phoneNumber };
            }
            if (b.buttonType === 'copy_code') {
              return { type: 'COPY_CODE', example: b.exampleValue || 'PROMO10' };
            }
            return { type: 'QUICK_REPLY', text: b.text };
          }),
        });
      }

      const metaResp = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${metaToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: slugifyMetaName(tpl.metaName || tpl.name),
          language: metaLang,
          category: metaCategory,
          components,
        }),
      });
      const metaJson: any = await metaResp.json().catch(() => ({}));
      if (!metaResp.ok) {
        const reason = metaJson?.error?.message || `Meta HTTP ${metaResp.status}`;
        const updated = await prisma.campaignTemplate.update({
          where: { id: templateId },
          data: { status: 'no_enviada', statusReason: reason },
          include: { buttons: { orderBy: { sortOrder: 'asc' } }, variables: { orderBy: { sortOrder: 'asc' } } },
        });
        return res.json({
          success: true,
          metaSubmitted: false,
          hasMetaCredentials: true,
          message: reason,
          template: serializeTemplate(updated),
        });
      }

      const nextStatus: CampaignTemplateStatus =
        String(metaJson?.status || '').toUpperCase() === 'APPROVED' ? 'aprobada' : 'pendiente';

      const updated = await prisma.campaignTemplate.update({
        where: { id: templateId },
        data: { status: nextStatus, statusReason: null },
        include: { buttons: { orderBy: { sortOrder: 'asc' } }, variables: { orderBy: { sortOrder: 'asc' } } },
      });

      return res.json({
        success: true,
        metaSubmitted: true,
        hasMetaCredentials: true,
        template: serializeTemplate(updated),
      });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/templates/:id/submit-meta:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar a revisión de Meta' });
    }
  });

  // POST /api/campaigns/templates/sync-meta
  router.post('/templates/sync-meta', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;

      const metaToken = (process.env.META_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_META_TOKEN || '').trim();
      const wabaId = (process.env.META_WABA_ID || process.env.WHATSAPP_META_WABA_ID || '').trim();

      if (!metaToken || !wabaId) {
        return res.json({
          success: true,
          synced: 0,
          hasMetaCredentials: false,
          message: META_REASON_UNCONFIGURED,
        });
      }

      const metaResp = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates?limit=100`,
        {
          headers: { Authorization: `Bearer ${metaToken}` },
        }
      );
      const metaJson: any = await metaResp.json().catch(() => ({}));
      if (!metaResp.ok) {
        return res.status(502).json({
          success: false,
          error: metaJson?.error?.message || `Error al sincronizar con Meta (${metaResp.status})`,
        });
      }

      const remoteList: any[] = Array.isArray(metaJson?.data) ? metaJson.data : [];
      let synced = 0;
      for (const remote of remoteList) {
        const remoteName = slugifyMetaName(remote.name || '');
        if (!remoteName) continue;
        const stUpper = String(remote.status || '').toUpperCase();
        const mappedStatus: CampaignTemplateStatus =
          stUpper === 'APPROVED'
            ? 'aprobada'
            : stUpper === 'REJECTED'
              ? 'rechazada'
              : 'pendiente';
        const qUpper = String(remote.quality_score?.score || '').toUpperCase();
        const quality =
          qUpper === 'GREEN' ? 'Alta' : qUpper === 'YELLOW' ? 'Media' : qUpper === 'RED' ? 'Baja' : null;

        const existing = await prisma.campaignTemplate.findFirst({
          where: { storeId: ctx.store.id, metaName: remoteName },
        });
        if (existing) {
          await prisma.campaignTemplate.update({
            where: { id: existing.id },
            data: {
              status: mappedStatus,
              statusReason: mappedStatus === 'rechazada' ? remote.rejected_reason || 'Rechazada por Meta' : null,
              quality,
            },
          });
          synced += 1;
        }
      }

      return res.json({ success: true, synced, hasMetaCredentials: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al sincronizar con Meta' });
    }
  });

  // POST /api/campaigns
  router.post('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const body = req.body || {};
      const name = String(body.name || 'Nueva campaña').trim() || 'Nueva campaña';
      const type: CampaignType = body.type === 'automatizacion' ? 'automatizacion' : 'envio';
      const status: CampaignStatus =
        body.status === 'activo' || body.status === 'apagado' || body.status === 'programado' || body.status === 'enviado'
          ? body.status
          : 'borrador';
      const whenLabel = String(body.whenLabel || (type === 'automatizacion' ? 'Automática' : 'Envío inmediato')).trim();

      const created = await prisma.campaign.create({
        data: {
          storeId: ctx.store.id,
          name,
          type,
          triggerKey: body.triggerKey ? String(body.triggerKey) : null,
          status,
          whenLabel,
          segmentId: body.segmentId ? String(body.segmentId) : null,
          builtinSegmentKey: body.builtinSegmentKey ? String(body.builtinSegmentKey) : null,
          templateId: body.templateId ? String(body.templateId) : null,
          customMessage: body.customMessage ? String(body.customMessage) : null,
          configJson: body.configJson && typeof body.configJson === 'object' ? body.configJson : {},
          scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
        },
        include: {
          segment: { select: { id: true, name: true } },
          template: { select: { id: true, name: true, status: true } },
        },
      });

      return res.json({ success: true, campaign: serializeCampaign(created) });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear campaña' });
    }
  });

  // PATCH /api/campaigns/:id
  router.patch('/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const campaignId = String(req.params.id || '');
      const existing = await prisma.campaign.findFirst({
        where: { id: campaignId, storeId: ctx.store.id },
      });
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
      }

      const body = req.body || {};
      const updated = await prisma.campaign.update({
        where: { id: campaignId },
        data: {
          ...(body.name !== undefined ? { name: String(body.name || existing.name).trim() } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.whenLabel !== undefined ? { whenLabel: String(body.whenLabel || '') } : {}),
          ...(body.segmentId !== undefined ? { segmentId: body.segmentId || null } : {}),
          ...(body.builtinSegmentKey !== undefined ? { builtinSegmentKey: body.builtinSegmentKey || null } : {}),
          ...(body.templateId !== undefined ? { templateId: body.templateId || null } : {}),
          ...(body.customMessage !== undefined ? { customMessage: body.customMessage || null } : {}),
          ...(body.configJson !== undefined ? { configJson: body.configJson || {} } : {}),
          ...(body.scheduledAt !== undefined
            ? { scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null }
            : {}),
        },
        include: {
          segment: { select: { id: true, name: true } },
          template: { select: { id: true, name: true, status: true } },
        },
      });

      return res.json({ success: true, campaign: serializeCampaign(updated) });
    } catch (err: any) {
      console.error('Error in PATCH /api/campaigns/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al actualizar campaña' });
    }
  });

  // DELETE /api/campaigns/:id
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const campaignId = String(req.params.id || '');
      const existing = await prisma.campaign.findFirst({
        where: { id: campaignId, storeId: ctx.store.id },
      });
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
      }
      if (existing.triggerKey === 'shalom_tracking') {
        return res.status(400).json({
          success: false,
          error: 'Esta automatización es parte de la integración Shalom; puedes apagarla desde Abrir.',
        });
      }
      await prisma.campaign.delete({ where: { id: campaignId } });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar campaña' });
    }
  });

  // POST /api/campaigns/:id/send
  router.post('/:id/send', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const campaignId = String(req.params.id || '');
      const campaign = await prisma.campaign.findFirst({
        where: { id: campaignId, storeId: ctx.store.id },
        include: {
          template: {
            include: { variables: true },
          },
        },
      });
      if (!campaign) {
        return res.status(404).json({ success: false, error: 'Campaña no encontrada' });
      }

      const chatbotCfg = await getOrCreateChatbotConfig(ctx.store.id, ctx.store.username);
      if (chatbotCfg.connectionStatus !== 'connected') {
        return res.status(400).json({
          success: false,
          error: 'Tu número de WhatsApp está desconectado. Vuelve a conectarlo para enviar campañas.',
        });
      }

      const evoCfg = getEvolutionConfig();
      const instanceName =
        chatbotCfg.evolutionInstanceName || normalizeEvolutionInstanceName(ctx.store.username);
      if (!evoCfg.isConfigured) {
        return res.status(503).json({
          success: false,
          error: 'El servicio de WhatsApp no está configurado en el servidor.',
        });
      }

      const customers = await prisma.storeCustomer.findMany({
        where: {
          storeId: ctx.store.id,
          optInStatus: { not: 'de_baja' },
        },
        select: { id: true, name: true, phone: true, ordersCount: true, lastOrderAt: true, optInStatus: true },
        take: 500,
      });

      const builtinKey = campaign.builtinSegmentKey || 'todos';
      const now = Date.now();
      const targetCustomers = customers.filter((c) => {
        const digits = String(c.phone || '').replace(/\D/g, '');
        if (digits.length < 8) return false;
        if (builtinKey === 'compraron_30d') {
          return Boolean(c.lastOrderAt && now - new Date(c.lastOrderAt).getTime() <= 30 * 86400000);
        }
        if (builtinKey === 'frecuentes') {
          return Number(c.ordersCount || 0) >= 2;
        }
        if (builtinKey === 'sin_confirmar') {
          return c.optInStatus === 'sin_confirmar';
        }
        return true;
      });

      const baseText = (campaign.template?.bodyText || campaign.customMessage || '').trim();
      if (!baseText) {
        return res.status(400).json({ success: false, error: 'La campaña no tiene mensaje o plantilla asociada.' });
      }

      let sentCount = 0;
      let failedCount = 0;
      const recipientLogs: any[] = [];

      for (const cust of targetCustomers) {
        const digits = String(cust.phone || '').replace(/\D/g, '');
        const rendered = baseText
          .replace(/\{\{\s*name\s*\}\}/gi, cust.name || 'hola')
          .replace(/\{\{\s*saludo\s*\}\}/gi, 'Hola')
          .replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, k) => {
            const matchedVar = campaign.template?.variables?.find((v) => v.varKey === k);
            return matchedVar?.fallbackValue || matchedVar?.sampleValue || '';
          });

        const sendResult = await sendEvolutionTextMessage({
          instanceName,
          toPhone: digits,
          text: rendered,
        });

        if (sendResult.ok) {
          sentCount += 1;
          recipientLogs.push({
            campaignId,
            customerId: cust.id,
            phone: cust.phone,
            customerName: cust.name || '',
            status: 'enviado',
            sentAt: new Date(),
          });
        } else {
          failedCount += 1;
          recipientLogs.push({
            campaignId,
            customerId: cust.id,
            phone: cust.phone,
            customerName: cust.name || '',
            status: 'fallido',
            errorMessage: sendResult.error || 'Error de envío',
          });
        }
      }

      if (recipientLogs.length > 0) {
        await prisma.campaignRecipient.createMany({ data: recipientLogs });
      }

      const updated = await prisma.campaign.update({
        where: { id: campaignId },
        data: {
          status: 'enviado',
          recipientCount: targetCustomers.length,
          sentCount,
          failedCount,
          sentAt: new Date(),
        },
        include: {
          segment: { select: { id: true, name: true } },
          template: { select: { id: true, name: true, status: true } },
        },
      });

      return res.json({ success: true, campaign: serializeCampaign(updated) });
    } catch (err: any) {
      console.error('Error in POST /api/campaigns/:id/send:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error al enviar campaña' });
    }
  });

  // POST /api/campaigns/columns
  router.post('/columns', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const label = String(req.body?.label || '').trim();
      const tableScope = req.body?.tableScope === 'templates' ? 'templates' : 'campaigns';
      if (!label) {
        return res.status(400).json({ success: false, error: 'Ingresa un nombre para la columna.' });
      }
      const key = slugifyColumnKey(label);
      const count = await prisma.campaignCustomColumn.count({
        where: { storeId: ctx.store.id, tableScope },
      });

      const column = await prisma.campaignCustomColumn.upsert({
        where: {
          storeId_tableScope_key: {
            storeId: ctx.store.id,
            tableScope,
            key,
          },
        },
        create: {
          storeId: ctx.store.id,
          tableScope,
          key,
          label,
          isVisible: true,
          sortOrder: count,
        },
        update: { label, isVisible: true },
      });

      return res.json({ success: true, column });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al crear columna' });
    }
  });

  // DELETE /api/campaigns/columns/:id
  router.delete('/columns/:id', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const colId = String(req.params.id || '');
      await prisma.campaignCustomColumn.deleteMany({
        where: { id: colId, storeId: ctx.store.id },
      });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Error al eliminar columna' });
    }
  });

  return router;
}
