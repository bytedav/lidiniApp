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
} from '../../chatbot/evolutionClient';
import { getOrCreateChatbotConfig, updateChatbotConfig } from '../../chatbot/chatbotStoreRepo';
import { domainEventBus, invalidateStoreFeatureFlagsCache } from '../../core';
import {
  countCampaignCustomColumnsByScope,
  countCampaignTemplates,
  createCampaignRecipientLogs,
  createCampaignRow,
  createCampaignTemplateRecord,
  createDefaultOrderConfirmTemplate,
  deleteCampaignCustomColumnRecord,
  deleteCampaignRow,
  deleteCampaignTemplateById,
  fetchCampaignsDashboardRecords,
  findCampaignById,
  findCampaignByIdentifier,
  findCampaignTemplateById,
  findCampaignTemplateByMetaName,
  findCampaignTemplateWithRelationsById,
  findCampaignWithTemplateVarsById,
  findContactSegmentWithConditionsById,
  findReachableCustomersForSend,
  markCampaignSent,
  updateCampaignRow,
  updateCampaignTemplateMetaSyncById,
  updateCampaignTemplateStatusById,
  updateCampaignTemplateWithRelations,
  upsertCampaignCustomColumnRecord,
  type CampaignTemplateButtonInput,
  type CampaignTemplateVariableInput,
} from './campaignsRepo';

export const META_REASON_UNCONFIGURED = 'Las credenciales de WhatsApp/Meta aún no están configuradas.';

export function hasMetaCloudCredentials(): boolean {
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

export function slugifyColumnKey(label: string): string {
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

export function validateTemplateForMeta(tpl: {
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

export function serializeTemplate(row: any) {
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

export function serializeCampaign(row: any) {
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

export async function ensureStoreCampaignDefaults(prisma: PrismaClient, storeId: string) {
  const templateCount = await countCampaignTemplates(prisma, storeId);
  if (templateCount === 0) {
    await createDefaultOrderConfirmTemplate(prisma, storeId, META_REASON_UNCONFIGURED);
  }
}

export async function getCampaignsDashboardPayload(prisma: PrismaClient, storeId: string) {
  await ensureStoreCampaignDefaults(prisma, storeId);
  const [chatbotCfg, storeFlags, dashboardRecords] = await Promise.all([
    getOrCreateChatbotConfig(prisma, storeId),
    prisma.store.findUnique({
      where: { id: storeId },
      select: { showCampaignsModule: true, showMiWebModule: true },
    }),
    fetchCampaignsDashboardRecords(prisma, storeId),
  ]);

  const [campaigns, templates, customColumns, segments, optInCount, totalCustomers] =
    dashboardRecords;

  return {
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
      showCampaignsModule: storeFlags?.showCampaignsModule ?? true,
      showMiWebModule: storeFlags?.showMiWebModule ?? true,
    },
  };
}

export async function getTeamModulesState(prisma: PrismaClient, storeId: string) {
  const [cfg, storeFlags] = await Promise.all([
    getOrCreateChatbotConfig(prisma, storeId),
    prisma.store.findUnique({
      where: { id: storeId },
      select: { showCampaignsModule: true, showMiWebModule: true },
    }),
  ]);
  return {
    sellerActive: cfg.sellerActive,
    showCampaignsModule: storeFlags?.showCampaignsModule ?? true,
    showMiWebModule: storeFlags?.showMiWebModule ?? true,
  };
}

export async function updateTeamModulesState(
  prisma: PrismaClient,
  storeId: string,
  patch: {
    sellerActive?: boolean;
    showCampaignsModule?: boolean;
    showMiWebModule?: boolean;
  },
  actor = 'owner'
) {
  const [cfg, currentStoreFlags] = await Promise.all([
    getOrCreateChatbotConfig(prisma, storeId),
    prisma.store.findUnique({
      where: { id: storeId },
      select: { showCampaignsModule: true, showMiWebModule: true },
    }),
  ]);

  const storePatch: { showCampaignsModule?: boolean; showMiWebModule?: boolean } = {};
  if (typeof patch.showCampaignsModule === 'boolean') {
    storePatch.showCampaignsModule = patch.showCampaignsModule;
  }
  if (typeof patch.showMiWebModule === 'boolean') {
    storePatch.showMiWebModule = patch.showMiWebModule;
  }

  const [updatedCfg, updatedStore] = await Promise.all([
    typeof patch.sellerActive === 'boolean'
      ? updateChatbotConfig(prisma, storeId, { sellerActive: patch.sellerActive })
      : Promise.resolve(cfg),
    Object.keys(storePatch).length > 0
      ? prisma.store.update({
          where: { id: storeId },
          data: storePatch,
          select: { showCampaignsModule: true, showMiWebModule: true },
        })
      : Promise.resolve(currentStoreFlags),
  ]);

  invalidateStoreFeatureFlagsCache(storeId);

  const nextSellerActive = updatedCfg?.sellerActive ?? cfg.sellerActive;
  if (typeof patch.sellerActive === 'boolean' && nextSellerActive !== cfg.sellerActive) {
    await domainEventBus.emit(
      'agent.config_changed',
      {
        storeId,
        scope: 'seller_config',
        sellerActive: nextSellerActive,
        actor,
        changedAt: new Date().toISOString(),
      },
      'campaigns'
    );
  }

  return {
    sellerActive: nextSellerActive,
    showCampaignsModule: updatedStore?.showCampaignsModule ?? currentStoreFlags?.showCampaignsModule ?? true,
    showMiWebModule: updatedStore?.showMiWebModule ?? currentStoreFlags?.showMiWebModule ?? true,
  };
}

function normalizeButtonsInput(rawButtons: any[]): CampaignTemplateButtonInput[] {
  return rawButtons.map((b: any, idx: number) => ({
    buttonType: String(b.buttonType || 'quick_reply'),
    text: String(b.text || ''),
    url: b.url ? String(b.url) : null,
    phoneNumber: b.phoneNumber ? String(b.phoneNumber) : null,
    exampleValue: b.exampleValue ? String(b.exampleValue) : null,
    sortOrder: idx,
  }));
}

function normalizeVariablesInput(rawVars: any[]): CampaignTemplateVariableInput[] {
  const cleanVars = rawVars
    .map((v: any, idx: number) => ({
      varKey: String(v.varKey || '').trim(),
      source: String(v.source || 'external_api'),
      fallbackAction: String(v.fallbackAction || 'use_fallback'),
      fallbackValue: String(v.fallbackValue || ''),
      sampleValue: String(v.sampleValue || ''),
      sortOrder: idx,
    }))
    .filter((v) => Boolean(v.varKey));

  const seenKeys = new Set<string>();
  return cleanVars.filter((v) => {
    if (seenKeys.has(v.varKey)) return false;
    seenKeys.add(v.varKey);
    return true;
  });
}

export async function createCampaignTemplate(prisma: PrismaClient, storeId: string, body: any) {
  const name = String(body.name || 'Nueva plantilla').trim() || 'Nueva plantilla';
  const metaName = slugifyMetaName(body.metaName || name);
  const category: CampaignTemplateCategory = body.category === 'utilidad' ? 'utilidad' : 'marketing';
  const language = String(body.language || 'es').trim() || 'es';
  const headerType = body.headerType === 'text' ? 'text' : 'none';
  const headerText = String(body.headerText || '');
  const bodyText = String(body.bodyText || '');
  const footerText = String(body.footerText || '');
  const buttons = normalizeButtonsInput(Array.isArray(body.buttons) ? body.buttons : []);
  const variables = normalizeVariablesInput(Array.isArray(body.variables) ? body.variables : []);

  const created = await createCampaignTemplateRecord(prisma, {
    storeId,
    presetKey: body.presetKey ? String(body.presetKey) : null,
    name,
    metaName,
    category,
    language,
    headerType,
    headerText,
    bodyText,
    footerText,
    buttons,
    variables,
  });

  return serializeTemplate(created);
}

export async function updateCampaignTemplate(
  prisma: PrismaClient,
  storeId: string,
  templateId: string,
  body: any
) {
  const existing = await findCampaignTemplateById(prisma, storeId, templateId);
  if (!existing) {
    return null;
  }

  const patchData: Record<string, any> = {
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
  };

  const updated = await updateCampaignTemplateWithRelations(prisma, {
    templateId,
    ...(Array.isArray(body.buttons) ? { buttons: normalizeButtonsInput(body.buttons) } : {}),
    ...(Array.isArray(body.variables) ? { variables: normalizeVariablesInput(body.variables) } : {}),
    patchData,
  });

  return serializeTemplate(updated);
}

export async function deleteCampaignTemplate(prisma: PrismaClient, storeId: string, templateId: string) {
  const existing = await findCampaignTemplateById(prisma, storeId, templateId);
  if (!existing) {
    return false;
  }
  await deleteCampaignTemplateById(prisma, templateId);
  return true;
}

export async function submitCampaignTemplateToMeta(
  prisma: PrismaClient,
  storeId: string,
  templateId: string
): Promise<
  | { kind: 'not_found' }
  | { kind: 'validation_error'; errors: string[] }
  | { kind: 'ok'; payload: Record<string, any> }
> {
  const tpl = await findCampaignTemplateWithRelationsById(prisma, storeId, templateId);
  if (!tpl) {
    return { kind: 'not_found' };
  }

  const validation = validateTemplateForMeta(tpl);
  if (!validation.valid) {
    return { kind: 'validation_error', errors: validation.errors };
  }

  const metaToken = (process.env.META_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_META_TOKEN || '').trim();
  const wabaId = (process.env.META_WABA_ID || process.env.WHATSAPP_META_WABA_ID || '').trim();

  if (!metaToken || !wabaId) {
    const updated = await updateCampaignTemplateStatusById(prisma, templateId, {
      status: 'no_enviada',
      statusReason: META_REASON_UNCONFIGURED,
    });
    return {
      kind: 'ok',
      payload: {
        success: true,
        metaSubmitted: false,
        hasMetaCredentials: false,
        message: META_REASON_UNCONFIGURED,
        template: serializeTemplate(updated),
      },
    };
  }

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

  const metaResp = await fetch(
    `https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates`,
    {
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
    }
  );
  const metaJson: any = await metaResp.json().catch(() => ({}));
  if (!metaResp.ok) {
    const reason = metaJson?.error?.message || `Meta HTTP ${metaResp.status}`;
    const updated = await updateCampaignTemplateStatusById(prisma, templateId, {
      status: 'no_enviada',
      statusReason: reason,
    });
    return {
      kind: 'ok',
      payload: {
        success: true,
        metaSubmitted: false,
        hasMetaCredentials: true,
        message: reason,
        template: serializeTemplate(updated),
      },
    };
  }

  const nextStatus: CampaignTemplateStatus =
    String(metaJson?.status || '').toUpperCase() === 'APPROVED' ? 'aprobada' : 'pendiente';

  const updated = await updateCampaignTemplateStatusById(prisma, templateId, {
    status: nextStatus,
    statusReason: null,
  });

  return {
    kind: 'ok',
    payload: {
      success: true,
      metaSubmitted: true,
      hasMetaCredentials: true,
      template: serializeTemplate(updated),
    },
  };
}

export async function syncCampaignTemplatesWithMeta(
  prisma: PrismaClient,
  storeId: string
): Promise<
  | { ok: true; payload: Record<string, any> }
  | { ok: false; statusCode: number; error: string }
> {
  const metaToken = (process.env.META_WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_META_TOKEN || '').trim();
  const wabaId = (process.env.META_WABA_ID || process.env.WHATSAPP_META_WABA_ID || '').trim();

  if (!metaToken || !wabaId) {
    return {
      ok: true,
      payload: {
        success: true,
        synced: 0,
        hasMetaCredentials: false,
        message: META_REASON_UNCONFIGURED,
      },
    };
  }

  const metaResp = await fetch(
    `https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates?limit=100`,
    {
      headers: { Authorization: `Bearer ${metaToken}` },
    }
  );
  const metaJson: any = await metaResp.json().catch(() => ({}));
  if (!metaResp.ok) {
    return {
      ok: false,
      statusCode: 502,
      error: metaJson?.error?.message || `Error al sincronizar con Meta (${metaResp.status})`,
    };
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

    const existing = await findCampaignTemplateByMetaName(prisma, storeId, remoteName);
    if (existing) {
      await updateCampaignTemplateMetaSyncById(prisma, existing.id, {
        status: mappedStatus,
        statusReason: mappedStatus === 'rechazada' ? remote.rejected_reason || 'Rechazada por Meta' : null,
        quality,
      });
      synced += 1;
    }
  }

  return {
    ok: true,
    payload: { success: true, synced, hasMetaCredentials: true },
  };
}

export async function createCampaignRecord(prisma: PrismaClient, storeId: string, body: any) {
  const name = String(body.name || 'Nueva campaña').trim() || 'Nueva campaña';
  const type: CampaignType = body.type === 'automatizacion' ? 'automatizacion' : 'envio';
  const status: CampaignStatus =
    body.status === 'activo' || body.status === 'apagado' || body.status === 'programado' || body.status === 'enviado'
      ? body.status
      : 'borrador';
  const whenLabel = String(body.whenLabel || (type === 'automatizacion' ? 'Automática' : 'Envío inmediato')).trim();

  const created = await createCampaignRow(prisma, {
    storeId,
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
  });

  return serializeCampaign(created);
}

export async function updateCampaignRecord(
  prisma: PrismaClient,
  storeId: string,
  campaignId: string,
  body: any
) {
  const existing = await findCampaignById(prisma, storeId, campaignId);
  if (!existing) {
    return null;
  }

  const updated = await updateCampaignRow(prisma, campaignId, {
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
  });

  return serializeCampaign(updated);
}

export async function deleteCampaignRecord(
  prisma: PrismaClient,
  storeId: string,
  campaignId: string
): Promise<'not_found' | 'deleted'> {
  const existing = await findCampaignById(prisma, storeId, campaignId);
  if (!existing) {
    return 'not_found';
  }
  await deleteCampaignRow(prisma, campaignId);
  return 'deleted';
}

// ---------------------------------------------------------------------------
// Evaluador compartido de segmentos (equivalente a src/views/contacts/segmentEngine.ts)
// ---------------------------------------------------------------------------

type SegmentEvalCustomer = Awaited<ReturnType<typeof findReachableCustomersForSend>>[number];

function evaluateSingleSegmentCondition(
  customer: SegmentEvalCustomer,
  cond: { fieldKey: string; operator: string; value: string }
): boolean {
  const op = cond.operator;
  const valRaw = String(cond.value || '').trim();
  const valLower = valRaw.toLowerCase();

  if (cond.fieldKey === 'tag') {
    const tagNames = (customer.tags || []).map((t) => String(t.tag?.name || '').toLowerCase());
    if (op === 'has_value') return tagNames.length > 0;
    if (op === 'empty') return tagNames.length === 0;
    if (!valLower) return true;
    if (op === 'contains') return tagNames.some((n) => n.includes(valLower));
    if (op === 'not_contains') return !tagNames.some((n) => n.includes(valLower));
    return true;
  }

  if (cond.fieldKey === 'optInStatus') {
    const status = customer.optInStatus || 'sin_confirmar';
    if (op === 'is') return status === valRaw;
    if (op === 'is_not') return status !== valRaw;
    return true;
  }

  if (cond.fieldKey === 'ordersCount' || cond.fieldKey === 'avgTicket') {
    const ordersCount = Number(customer.ordersCount || 0);
    const totalSpent = Number(customer.totalSpent || 0);
    const actual = cond.fieldKey === 'avgTicket' ? (ordersCount > 0 ? totalSpent / ordersCount : 0) : ordersCount;
    const target = Number(valRaw);
    if (!Number.isFinite(target)) return false;
    if (op === 'gte') return actual >= target;
    if (op === 'lte') return actual <= target;
    if (op === 'eq') return actual === target;
    if (op === 'gt') return actual > target;
    if (op === 'lt') return actual < target;
    return true;
  }

  if (cond.fieldKey === 'lastOrderAt' || cond.fieldKey === 'lastActivityAt') {
    const rawDate = cond.fieldKey === 'lastOrderAt' ? customer.lastOrderAt : customer.lastActivityAt;
    const hasVal = Boolean(rawDate);
    if (op === 'has_value') return hasVal;
    if (op === 'empty') return !hasVal;
    if (!rawDate) return false;
    const ms = new Date(rawDate).getTime();
    if (Number.isNaN(ms)) return false;
    const days = Math.max(0, Number(valRaw || 0));
    const cutoff = Date.now() - days * 86_400_000;
    if (op === 'last_n_days') return ms >= cutoff;
    if (op === 'older_than_days') return ms < cutoff;
    return true;
  }

  if (cond.fieldKey === 'nextRepurchaseAt') {
    const rawDate = customer.nextRepurchaseAt;
    const hasVal = Boolean(rawDate);
    if (op === 'has_value') return hasVal;
    if (op === 'empty') return !hasVal;
    if (!rawDate) return false;
    const ms = new Date(rawDate).getTime();
    if (Number.isNaN(ms)) return false;
    const days = Math.max(0, Number(valRaw || 0));
    if (op === 'next_n_days') return ms <= Date.now() + days * 86_400_000;
    return true;
  }

  let rawText = '';
  if (cond.fieldKey.startsWith('custom:')) {
    const fieldId = cond.fieldKey.slice('custom:'.length);
    const fv = (customer.fieldValues || []).find((v) => v.fieldId === fieldId);
    rawText = String(fv?.value ?? '').trim();
    if (['gte', 'lte', 'eq', 'gt', 'lt'].includes(op)) {
      const actualNum = Number(rawText);
      const targetNum = Number(valRaw);
      if (!rawText || !Number.isFinite(actualNum) || !Number.isFinite(targetNum)) return false;
      if (op === 'gte') return actualNum >= targetNum;
      if (op === 'lte') return actualNum <= targetNum;
      if (op === 'eq') return actualNum === targetNum;
      if (op === 'gt') return actualNum > targetNum;
      if (op === 'lt') return actualNum < targetNum;
    }
  } else {
    rawText = String((customer as any)[cond.fieldKey] ?? '').trim();
  }

  if (op === 'has_value') return rawText.length > 0;
  if (op === 'empty') return rawText.length === 0;
  const actualLower = rawText.toLowerCase();
  if (op === 'contains') return actualLower.includes(valLower);
  if (op === 'not_contains') return !actualLower.includes(valLower);
  if (op === 'equals') return actualLower === valLower;
  return true;
}

function evaluateSegmentFilterGroups(
  customer: SegmentEvalCustomer,
  groups: Array<{
    logicOp: string;
    conditions: Array<{ fieldKey: string; operator: string; value: string; logicOp: string }>;
  }>,
  groupOperator = 'AND'
): boolean {
  if (!groups || groups.length === 0) return true;

  const groupResults = groups.map((g) => {
    if (!g.conditions || g.conditions.length === 0) return true;
    let acc = evaluateSingleSegmentCondition(customer, g.conditions[0]);
    for (let i = 1; i < g.conditions.length; i += 1) {
      const cond = g.conditions[i];
      const res = evaluateSingleSegmentCondition(customer, cond);
      acc = cond.logicOp === 'OR' ? acc || res : acc && res;
    }
    return acc;
  });

  if (groupResults.length === 1) return groupResults[0];
  let finalAcc = groupResults[0];
  for (let i = 1; i < groupResults.length; i += 1) {
    const op = groups[i]?.logicOp || groupOperator;
    finalAcc = op === 'OR' ? finalAcc || groupResults[i] : finalAcc && groupResults[i];
  }
  return finalAcc;
}

function matchesBuiltinCampaignSegment(
  customer: SegmentEvalCustomer,
  builtinKey: string,
  nowMs: number
): boolean {
  const ordersCount = Number(customer.ordersCount || 0);
  const totalSpent = Number(customer.totalSpent || 0);
  const lastOrderMs = customer.lastOrderAt ? new Date(customer.lastOrderAt).getTime() : NaN;
  const createdMs = customer.createdAt ? new Date(customer.createdAt).getTime() : NaN;
  const nextRepurchaseMs = customer.nextRepurchaseAt
    ? new Date(customer.nextRepurchaseAt).getTime()
    : NaN;
  const hasVipTag = (customer.tags || []).some(
    (t) => String(t.tag?.name || '').trim().toLowerCase() === 'vip'
  );

  switch (builtinKey) {
    case 'compraron_30d':
      return Boolean(Number.isFinite(lastOrderMs) && nowMs - lastOrderMs <= 30 * 86_400_000);
    case 'frecuentes':
    case 'recurrentes':
      return ordersCount >= 2;
    case 'sin_confirmar':
      return customer.optInStatus === 'sin_confirmar';
    case 'tus_mejores_clientes':
      return ordersCount >= 3 || totalSpent >= 300;
    case 'vence_ciclo':
      return (
        ordersCount >= 2 &&
        Number.isFinite(nextRepurchaseMs) &&
        nextRepurchaseMs <= nowMs + 7 * 86_400_000
      );
    case 'aun_no_compran':
      return ordersCount === 0;
    case 'clientes_nuevos':
      return (
        (Number.isFinite(createdMs) && createdMs >= nowMs - 30 * 86_400_000) ||
        (ordersCount === 1 && Number.isFinite(lastOrderMs) && lastOrderMs >= nowMs - 30 * 86_400_000)
      );
    case 'los_que_no_vuelven':
      return ordersCount >= 1 && Number.isFinite(lastOrderMs) && lastOrderMs < nowMs - 60 * 86_400_000;
    case 'compraron_una_vez_reciente':
      return ordersCount === 1 && Number.isFinite(lastOrderMs) && lastOrderMs >= nowMs - 30 * 86_400_000;
    case 'vip':
      return hasVipTag || ordersCount >= 5 || totalSpent >= 500;
    case 'todos':
    default:
      return true;
  }
}

export async function sendCampaignNow(
  prisma: PrismaClient,
  store: { id: string; username: string },
  campaignId: string
): Promise<{ ok: true; campaign: ReturnType<typeof serializeCampaign> } | { ok: false; statusCode: number; error: string }> {
  const campaign = await findCampaignWithTemplateVarsById(prisma, store.id, campaignId);
  if (!campaign) {
    return { ok: false, statusCode: 404, error: 'Campaña no encontrada' };
  }

  const chatbotCfg = await getOrCreateChatbotConfig(prisma, store.id);
  if (chatbotCfg.connectionStatus !== 'connected') {
    return {
      ok: false,
      statusCode: 400,
      error: 'Tu número de WhatsApp está desconectado. Vuelve a conectarlo para enviar campañas.',
    };
  }

  const evoCfg = getEvolutionConfig();
  const instanceName =
    chatbotCfg.evolutionInstanceName || normalizeEvolutionInstanceName(store.username);
  if (!evoCfg.isConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error: 'El servicio de WhatsApp no está configurado en el servidor.',
    };
  }

  const [customers, customSegment] = await Promise.all([
    findReachableCustomersForSend(prisma, store.id),
    campaign.segmentId
      ? findContactSegmentWithConditionsById(prisma, store.id, campaign.segmentId)
      : Promise.resolve(null),
  ]);

  const builtinKey = campaign.builtinSegmentKey || 'todos';
  const now = Date.now();
  const targetCustomers = customers.filter((c) => {
    const digits = String(c.phone || '').replace(/\D/g, '');
    if (digits.length < 8) return false;
    if (customSegment) {
      return evaluateSegmentFilterGroups(c, customSegment.groups, customSegment.groupOperator);
    }
    return matchesBuiltinCampaignSegment(c, builtinKey, now);
  });

  const baseText = (campaign.template?.bodyText || campaign.customMessage || '').trim();
  if (!baseText) {
    return { ok: false, statusCode: 400, error: 'La campaña no tiene mensaje o plantilla asociada.' };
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

    const sendResult = await sendEvolutionTextMessage(instanceName, digits, rendered);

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

  await createCampaignRecipientLogs(prisma, recipientLogs);

  const updated = await markCampaignSent(prisma, {
    campaignId,
    recipientCount: targetCustomers.length,
    sentCount,
    failedCount,
  });

  return { ok: true, campaign: serializeCampaign(updated) };
}

export async function upsertCampaignCustomColumn(
  prisma: PrismaClient,
  storeId: string,
  label: string,
  tableScope: 'campaigns' | 'templates'
) {
  const key = slugifyColumnKey(label);
  const count = await countCampaignCustomColumnsByScope(prisma, storeId, tableScope);

  return upsertCampaignCustomColumnRecord(prisma, {
    storeId,
    tableScope,
    key,
    label,
    sortOrder: count,
  });
}

export async function deleteCampaignCustomColumn(
  prisma: PrismaClient,
  storeId: string,
  colId: string
) {
  await deleteCampaignCustomColumnRecord(prisma, storeId, colId);
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function listCampaignsAndTemplatesForAgent(prisma: PrismaClient, storeId: string) {
  const dashboard = await getCampaignsDashboardPayload(prisma, storeId);
  return {
    campaigns: dashboard.campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      status: c.status,
      triggerKey: c.triggerKey,
      whenLabel: c.whenLabel,
      segmentId: c.segmentId,
      segmentName: c.segmentName,
      builtinSegmentKey: c.builtinSegmentKey,
      templateName: c.templateName,
      recipientCount: c.recipientCount,
      sentCount: c.sentCount,
      failedCount: c.failedCount,
    })),
    templates: dashboard.templates.map((t) => ({
      id: t.id,
      name: t.name,
      metaName: t.metaName,
      status: t.status,
      category: t.category,
      language: t.language,
    })),
    reachableContactsCount: dashboard.reachableContactsCount,
    totalContactsCount: dashboard.totalContactsCount,
    whatsappConnected: dashboard.whatsappStatus.connectionStatus === 'connected',
    teamModules: dashboard.teamModules,
  };
}

export async function createDraftCampaignForAgent(
  prisma: PrismaClient,
  params: {
    storeId: string;
    name: string;
    customMessage?: string;
    templateId?: string;
    builtinSegmentKey?: string;
    type?: 'envio' | 'automatizacion';
  }
) {
  return createCampaignRecord(prisma, params.storeId, {
    name: params.name,
    type: params.type === 'automatizacion' ? 'automatizacion' : 'envio',
    status: 'borrador',
    customMessage: params.customMessage || null,
    templateId: params.templateId || null,
    builtinSegmentKey: params.builtinSegmentKey || 'todos',
  });
}

export async function toggleCampaignStatusForAgent(
  prisma: PrismaClient,
  params: {
    storeId: string;
    campaignIdentifier: string;
    status: 'activo' | 'apagado' | 'borrador';
  }
) {
  const identifier = String(params.campaignIdentifier || '').trim();
  if (!identifier) return null;

  const existing = await findCampaignByIdentifier(prisma, params.storeId, identifier);
  if (!existing) return null;

  return updateCampaignRecord(prisma, params.storeId, existing.id, {
    status: params.status,
  });
}
