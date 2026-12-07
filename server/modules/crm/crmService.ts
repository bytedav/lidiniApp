import { randomUUID } from 'node:crypto';
import { PrismaClient, ContactOptInStatus } from '@prisma/client';
import { domainEventBus } from '../../core';
import { publishStoreInvalidate } from '../../chatbot/chatbotRealtime';
import {
  countStoreCustomFieldsInRepo,
  createCustomerEventInRepo,
  createCustomerEventsManyInRepo,
  createCustomerTagsManyInRepo,
  createCustomFieldInRepo,
  createSegmentWithGroupsInRepo,
  createStoreCustomerInRepo,
  createStoreCustomersManyInRepo,
  createStoreTagInRepo,
  deleteCustomerTagsByPairInRepo,
  deleteCustomFieldByIdInRepo,
  deleteSegmentByIdInRepo,
  deleteStoreCustomerByIdInRepo,
  deleteStoreCustomersManyInRepo,
  findCustomerByIdInStoreRepo,
  findCustomerByIdentifierInStoreRepo,
  findCustomerByNameWithoutPhoneInRepo,
  findCustomerByPhonePairInRepo,
  findCustomFieldByIdInRepo,
  findCustomFieldByKeyInRepo,
  findEnrichedCustomerByIdInRepo,
  findLinkedConversationsInRepo,
  findOwnedCustomerIdsInRepo,
  findSegmentByIdInRepo,
  findSegmentByNameInRepo,
  findStoreCustomFieldIdsInRepo,
  findStoreCustomersForImportInRepo,
  findStoreCustomersPhonesInRepo,
  findStoreTagByIdInRepo,
  findStoreTagsInRepo,
  findUnlinkedConversationsInRepo,
  linkConversationCustomersBatchInRepo,
  linkConversationsByPhoneTailInRepo,
  listTagsAndSegmentsSummaryInRepo,
  loadEnrichedContactsSnapshotInRepo,
  searchStoreCustomersInRepo,
  syncBulkConversationTagLinksInRepo,
  syncConversationTagLinksInRepo,
  updateBulkConversationsByCustomerIdsInRepo,
  updateCustomFieldByIdInRepo,
  updateLinkedConversationsPatchInRepo,
  updateStoreCustomerByIdInRepo,
  updateStoreCustomersManyInRepo,
  upsertCustomerCustomFieldValueInRepo,
  upsertCustomerTagInRepo,
} from './crmRepo';

const KNOWN_DIAL_CODES = [
  '+593',
  '+591',
  '+595',
  '+598',
  '+502',
  '+503',
  '+504',
  '+505',
  '+506',
  '+507',
  '+51',
  '+52',
  '+54',
  '+55',
  '+56',
  '+57',
  '+58',
  '+34',
  '+1',
];

export const CRM_TAG_PALETTE = [
  '#164e43',
  '#0f766e',
  '#0369a1',
  '#b45309',
  '#be123c',
  '#334155',
];

export function parseInternationalPhone(rawInput: string): {
  valid: boolean;
  digits: string;
  e164: string;
  countryCode: string;
  error?: string;
} {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed.startsWith('+')) {
    return {
      valid: false,
      digits: '',
      e164: '',
      countryCode: '+51',
      error:
        'Escribe el teléfono en formato internacional, con + y código de país (ej: +51987654321).',
    };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) {
    return {
      valid: false,
      digits,
      e164: `+${digits}`,
      countryCode: '+51',
      error: 'El teléfono debe tener entre 8 y 15 dígitos después del signo +.',
    };
  }
  const e164 = `+${digits}`;
  const matchedDial =
    KNOWN_DIAL_CODES.find((code) => e164.startsWith(code)) || `+${digits.slice(0, 2)}`;
  return {
    valid: true,
    digits,
    e164,
    countryCode: matchedDial,
  };
}

export function normalizePhoneTail(raw?: string | null): string {
  const digits = String(raw || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-9) : digits;
}

export function slugifyFieldKey(label: string): string {
  return String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

const crmUnlinkedSyncAt = new Map<string, number>();
const crmUnlinkedSyncInFlight = new Map<string, Promise<boolean>>();
const CRM_UNLINKED_SYNC_COOLDOWN_MS = 60_000;

export async function ensureUnlinkedConversationsSynced(
  prisma: PrismaClient,
  storeId: string
): Promise<boolean> {
  try {
    const unlinkedConvs = await findUnlinkedConversationsInRepo(prisma, storeId);
    if (unlinkedConvs.length === 0) return false;

    const existingCustomers = await findStoreCustomersPhonesInRepo(prisma, storeId);
    const byExactDigits = new Map<string, string>();
    const byTail = new Map<string, string>();
    for (const sc of existingCustomers) {
      const d = String(sc.phone || '').replace(/\D/g, '');
      if (d) {
        byExactDigits.set(d, sc.id);
        const t = normalizePhoneTail(d);
        if (t && !byTail.has(t)) byTail.set(t, sc.id);
      }
    }

    const customersToCreate: any[] = [];
    const eventsToCreate: Array<{
      storeId: string;
      customerId: string;
      eventType: string;
      title: string;
      details?: string | null;
      occurredAt: Date;
    }> = [];
    const conversationLinks: Array<{ conversationId: string; customerId: string }> = [];
    const tagPairs: Array<{ customerId: string; tagId: string }> = [];

    for (const cc of unlinkedConvs) {
      const rawTarget = String(cc.realPhone || cc.customerPhone || '');
      if (!rawTarget || rawTarget.includes('@lid')) continue;
      const digits = rawTarget.split('@')[0].split(':')[0].replace(/\D/g, '');
      if (digits.length < 6) continue;
      const tail = normalizePhoneTail(digits);

      let customerId = byExactDigits.get(digits) || (tail ? byTail.get(tail) : undefined);
      if (!customerId) {
        const rawConvName = (cc.customerName || '').trim();
        const convNameDigits = rawConvName.replace(/\D/g, '');
        const safeName =
          rawConvName && !(convNameDigits && convNameDigits === digits) ? rawConvName : '';
        customerId = randomUUID();
        customersToCreate.push({
          id: customerId,
          storeId,
          name: safeName,
          phone: digits,
          countryCode: '+51',
          email: cc.contactEmail || null,
          channel: cc.channel || 'whatsapp',
          country: cc.contactCountry || null,
          language: cc.contactLanguage || null,
          optInStatus: cc.unsubscribed ? 'de_baja' : 'sin_confirmar',
          optInSource: cc.unsubscribed ? 'whatsapp' : null,
          lastActivityAt: cc.lastMessageAt || cc.createdAt || new Date(),
          createdAt: cc.createdAt || new Date(),
        });
        byExactDigits.set(digits, customerId);
        if (tail) byTail.set(tail, customerId);
        eventsToCreate.push({
          storeId,
          customerId,
          eventType: 'contacto_creado',
          title: 'Contacto creado',
          occurredAt: cc.createdAt || new Date(),
        });
      }

      conversationLinks.push({ conversationId: cc.id, customerId });

      if (cc.tags && cc.tags.length > 0) {
        for (const t of cc.tags) {
          tagPairs.push({ customerId, tagId: t.tagId });
        }
      }
    }

    if (customersToCreate.length > 0) {
      await createStoreCustomersManyInRepo(prisma, customersToCreate);
    }

    await Promise.all([
      eventsToCreate.length > 0
        ? createCustomerEventsManyInRepo(prisma, eventsToCreate).catch(() => {})
        : Promise.resolve(),
      conversationLinks.length > 0
        ? linkConversationCustomersBatchInRepo(prisma, conversationLinks).catch(() => {})
        : Promise.resolve(),
      tagPairs.length > 0
        ? createCustomerTagsManyInRepo(prisma, tagPairs).catch(() => {})
        : Promise.resolve(),
    ]);
    return customersToCreate.length > 0 || conversationLinks.length > 0 || tagPairs.length > 0;
  } catch (err) {
    console.warn('[CRM] No se pudieron sincronizar conversaciones no vinculadas:', err);
    return false;
  }
}

function scheduleUnlinkedConversationsSync(prisma: PrismaClient, storeId: string) {
  const now = Date.now();
  const lastAt = crmUnlinkedSyncAt.get(storeId) || 0;
  if (now - lastAt < CRM_UNLINKED_SYNC_COOLDOWN_MS || crmUnlinkedSyncInFlight.has(storeId)) {
    return;
  }
  crmUnlinkedSyncAt.set(storeId, now);
  const task = ensureUnlinkedConversationsSynced(prisma, storeId)
    .then((changed) => {
      if (changed) {
        publishStoreInvalidate(storeId, ['contacts']);
      }
      return changed;
    })
    .catch(() => false)
    .finally(() => {
      crmUnlinkedSyncInFlight.delete(storeId);
    });
  crmUnlinkedSyncInFlight.set(storeId, task);
}

async function resolveOrCreateTagsMap(
  prisma: PrismaClient,
  storeId: string,
  names: string[]
): Promise<{ orderedIds: string[]; byLower: Map<string, string> }> {
  const uniqueByLower = new Map<string, string>();
  for (const raw of names) {
    const clean = String(raw || '').trim().slice(0, 40);
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (!uniqueByLower.has(lower)) uniqueByLower.set(lower, clean);
  }
  const cleanNames = Array.from(uniqueByLower.values());
  const byLower = new Map<string, string>();
  if (cleanNames.length === 0) return { orderedIds: [], byLower };

  const existing = await findStoreTagsInRepo(prisma, storeId);
  for (const t of existing) {
    byLower.set(t.name.trim().toLowerCase(), t.id);
  }

  const missing = cleanNames.filter((name) => !byLower.has(name.toLowerCase()));
  if (missing.length > 0) {
    const baseCursor = existing.length;
    const createdResults = await Promise.all(
      missing.map((name, idx) =>
        createStoreTagInRepo(
          prisma,
          storeId,
          name,
          CRM_TAG_PALETTE[(baseCursor + idx) % CRM_TAG_PALETTE.length]
        ).catch(() => null)
      )
    );
    let needRefetch = false;
    for (let i = 0; i < missing.length; i += 1) {
      const created = createdResults[i];
      if (created) {
        byLower.set(missing[i].toLowerCase(), created.id);
      } else {
        needRefetch = true;
      }
    }
    if (needRefetch) {
      const refreshed = await findStoreTagsInRepo(prisma, storeId);
      for (const t of refreshed) {
        byLower.set(t.name.trim().toLowerCase(), t.id);
      }
    }
  }

  const orderedIds = cleanNames
    .map((name) => byLower.get(name.toLowerCase()))
    .filter((id): id is string => Boolean(id));
  return { orderedIds, byLower };
}

export async function resolveOrCreateTagsByNames(
  prisma: PrismaClient,
  storeId: string,
  names: string[]
): Promise<string[]> {
  const { orderedIds } = await resolveOrCreateTagsMap(prisma, storeId, names);
  return orderedIds;
}

export async function syncCustomerTagsToConversations(
  prisma: PrismaClient,
  customerId: string,
  storeId: string,
  publishStoreEvent?: (event: any) => void
) {
  try {
    const { tagIds, linkedConvIds } = await syncConversationTagLinksInRepo(
      prisma,
      customerId,
      storeId
    );
    for (const convId of linkedConvIds) {
      publishStoreEvent?.({
        type: 'conversation:updated',
        storeId,
        conversationId: convId,
        patch: { tagIds },
      });
    }
  } catch {
    // non-fatal mirror error
  }
}

async function syncBulkCustomerTagsToConversations(
  prisma: PrismaClient,
  customerIds: string[],
  storeId: string,
  publishStoreEvent?: (event: any) => void
) {
  try {
    const synced = await syncBulkConversationTagLinksInRepo(prisma, customerIds, storeId);
    for (const item of synced) {
      publishStoreEvent?.({
        type: 'conversation:updated',
        storeId,
        conversationId: item.conversationId,
        patch: { tagIds: item.tagIds },
      });
    }
  } catch {
    // non-fatal mirror error
  }
}

export async function buildEnrichedContactPayload(prisma: PrismaClient, storeId: string) {
  scheduleUnlinkedConversationsSync(prisma, storeId);

  const [storeRecord, rawCustomers, rawOrders, tags, customFields, segments, chatbotConfig] =
    await loadEnrichedContactsSnapshotInRepo(prisma, storeId);

  const ordersByCustId = new Map<string, typeof rawOrders>();
  for (const o of rawOrders) {
    if (o.customerId) {
      const list = ordersByCustId.get(o.customerId) || [];
      list.push(o);
      ordersByCustId.set(o.customerId, list);
    }
  }

  const contacts = rawCustomers.map((c) => {
    const allCustOrders = (ordersByCustId.get(c.id) || []).slice().sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const validOrders = allCustOrders.filter(
      (o) =>
        o.workflowStage !== 'cancelado' &&
        o.workflowStage !== 'rechazado' &&
        o.status !== 'Cancelado' &&
        o.status !== 'Rechazado'
    );

    // Fuente única de verdad: agregados mantenidos en StoreCustomer por triggers SQL (recompute_store_customer_stats)
    const effectiveOrdersCount = Number(c.ordersCount || 0);
    const effectiveTotalSpent = Number(c.totalSpent || 0);
    const avgTicket =
      effectiveOrdersCount > 0 ? Number((effectiveTotalSpent / effectiveOrdersCount).toFixed(2)) : 0;
    const effectiveLastOrderAt = c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : null;

    const prodCountMap = new Map<string, number>();
    for (const o of validOrders) {
      for (const it of o.items || []) {
        const pname = String(it.name || '').trim();
        if (!pname) continue;
        prodCountMap.set(
          pname,
          (prodCountMap.get(pname) || 0) + Math.max(1, Number(it.quantity || 1))
        );
      }
    }
    const favoriteProducts = Array.from(prodCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    let nextRepurchaseAt: string | null = c.nextRepurchaseAt
      ? new Date(c.nextRepurchaseAt).toISOString()
      : null;
    let repurchaseCycleDays = c.repurchaseCycleDays ?? null;
    if (!nextRepurchaseAt && validOrders.length >= 2 && effectiveLastOrderAt) {
      const newestMs = new Date(validOrders[0].createdAt).getTime();
      const oldestMs = new Date(validOrders[validOrders.length - 1].createdAt).getTime();
      const avgGapDays = Math.round(
        (newestMs - oldestMs) / (1000 * 60 * 60 * 24) / (validOrders.length - 1)
      );
      if (avgGapDays >= 1) {
        repurchaseCycleDays = avgGapDays;
        nextRepurchaseAt = new Date(newestMs + avgGapDays * 86400_000).toISOString();
      }
    } else if (
      !nextRepurchaseAt &&
      repurchaseCycleDays &&
      repurchaseCycleDays > 0 &&
      effectiveLastOrderAt
    ) {
      nextRepurchaseAt = new Date(
        new Date(effectiveLastOrderAt).getTime() + repurchaseCycleDays * 86400_000
      ).toISOString();
    }

    const customFieldMap: Record<string, string> = {};
    for (const fv of c.fieldValues) {
      customFieldMap[fv.fieldId] = fv.value;
    }

    const latestConv = c.conversations[0] || null;

    return {
      id: c.id,
      storeId: c.storeId,
      name: c.name || '',
      phone: c.phone || '',
      countryCode: c.countryCode || '+51',
      email: c.email || undefined,
      docType: c.docType || undefined,
      docNumber: c.docNumber || undefined,
      notes: c.notes || undefined,
      channel: c.channel || 'whatsapp',
      country: c.country || undefined,
      language: c.language || undefined,
      optInStatus: (c.optInStatus || 'sin_confirmar') as ContactOptInStatus,
      optInSource: c.optInSource || undefined,
      optInAt: c.optInAt ? new Date(c.optInAt).toISOString() : null,
      lastActivityAt: c.lastActivityAt
        ? new Date(c.lastActivityAt).toISOString()
        : effectiveLastOrderAt || new Date(c.createdAt).toISOString(),
      repurchaseCycleDays,
      nextRepurchaseAt,
      ordersCount: effectiveOrdersCount,
      totalSpent: Number(effectiveTotalSpent.toFixed(2)),
      avgTicket,
      lastOrderAt: effectiveLastOrderAt,
      createdAt: new Date(c.createdAt).toISOString(),
      updatedAt: new Date(c.updatedAt).toISOString(),
      tagIds: c.tags.map((ct) => ct.tagId),
      tags: c.tags.map((ct) => ({
        id: ct.tag.id,
        storeId: ct.tag.storeId,
        name: ct.tag.name,
        color: ct.tag.color,
      })),
      events: c.events.map((ev) => ({
        id: ev.id,
        eventType: ev.eventType,
        title: ev.title,
        details: ev.details || undefined,
        occurredAt: new Date(ev.occurredAt).toISOString(),
      })),
      fieldValues: customFieldMap,
      favoriteProducts,
      conversationId: latestConv?.id || null,
      conversationPhone: latestConv?.realPhone || latestConv?.customerPhone || null,
      recentOrders: allCustOrders.slice(0, 20).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber || o.id.slice(0, 6),
        amount: Number(o.amount || 0),
        currency: o.currency || 'PEN',
        status: o.status,
        workflowStage: o.workflowStage,
        createdAt: new Date(o.createdAt).toISOString(),
        items: (o.items || []).map((it) => ({
          name: it.name,
          quantity: it.quantity,
          price: Number(it.price || 0),
        })),
      })),
    };
  });

  return {
    contacts,
    tags: tags.map((t) => ({ id: t.id, storeId: t.storeId, name: t.name, color: t.color })),
    customFields: customFields.map((f) => ({
      id: f.id,
      storeId: f.storeId,
      key: f.key,
      label: f.label,
      fieldType: f.fieldType as 'text' | 'number' | 'date',
      isVisible: f.isVisible,
      sortOrder: f.sortOrder,
    })),
    segments: segments.map((s) => ({
      id: s.id,
      storeId: s.storeId,
      name: s.name,
      groupOperator: s.groupOperator as 'AND' | 'OR',
      createdAt: new Date(s.createdAt).toISOString(),
      groups: s.groups.map((g) => ({
        id: g.id,
        logicOp: g.logicOp as 'AND' | 'OR',
        conditions: g.conditions.map((cond) => ({
          id: cond.id,
          fieldKey: cond.fieldKey,
          operator: cond.operator,
          value: cond.value,
          logicOp: cond.logicOp as 'AND' | 'OR',
        })),
      })),
    })),
    whatsappStatus: {
      connectionStatus: chatbotConfig?.connectionStatus || 'disconnected',
      connectedPhone: chatbotConfig?.connectedPhone || null,
      isEnabled: Boolean(chatbotConfig?.isEnabled),
      hasConnectedBefore: Boolean(chatbotConfig?.hasConnectedBefore),
    },
    balance: Number(storeRecord?.balance || 0),
  };
}

async function loadSerializedSingleContact(
  prisma: PrismaClient,
  storeId: string,
  customerId: string
) {
  const c = await findEnrichedCustomerByIdInRepo(prisma, storeId, customerId);
  if (!c) return null;
  const effectiveOrdersCount = Number(c.ordersCount || 0);
  const effectiveTotalSpent = Number(c.totalSpent || 0);
  const avgTicket =
    effectiveOrdersCount > 0 ? Number((effectiveTotalSpent / effectiveOrdersCount).toFixed(2)) : 0;
  const effectiveLastOrderAt = c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : null;
  const customFieldMap: Record<string, string> = {};
  for (const fv of c.fieldValues) {
    customFieldMap[fv.fieldId] = fv.value;
  }
  const latestConv = c.conversations[0] || null;
  return {
    id: c.id,
    storeId: c.storeId,
    name: c.name || '',
    phone: c.phone || '',
    countryCode: c.countryCode || '+51',
    email: c.email || undefined,
    docType: c.docType || undefined,
    docNumber: c.docNumber || undefined,
    notes: c.notes || undefined,
    channel: c.channel || 'whatsapp',
    country: c.country || undefined,
    language: c.language || undefined,
    optInStatus: (c.optInStatus || 'sin_confirmar') as ContactOptInStatus,
    optInSource: c.optInSource || undefined,
    optInAt: c.optInAt ? new Date(c.optInAt).toISOString() : null,
    lastActivityAt: c.lastActivityAt
      ? new Date(c.lastActivityAt).toISOString()
      : effectiveLastOrderAt || new Date(c.createdAt).toISOString(),
    repurchaseCycleDays: c.repurchaseCycleDays ?? null,
    nextRepurchaseAt: c.nextRepurchaseAt ? new Date(c.nextRepurchaseAt).toISOString() : null,
    ordersCount: effectiveOrdersCount,
    totalSpent: Number(effectiveTotalSpent.toFixed(2)),
    avgTicket,
    lastOrderAt: effectiveLastOrderAt,
    createdAt: new Date(c.createdAt).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
    tagIds: c.tags.map((ct) => ct.tagId),
    tags: c.tags.map((ct) => ({
      id: ct.tag.id,
      storeId: ct.tag.storeId,
      name: ct.tag.name,
      color: ct.tag.color,
    })),
    events: c.events.map((ev) => ({
      id: ev.id,
      eventType: ev.eventType,
      title: ev.title,
      details: ev.details || undefined,
      occurredAt: new Date(ev.occurredAt).toISOString(),
    })),
    fieldValues: customFieldMap,
    favoriteProducts: [],
    conversationId: latestConv?.id || null,
    conversationPhone: latestConv?.realPhone || latestConv?.customerPhone || null,
    recentOrders: [],
  };
}

export async function createCrmContact(
  prisma: PrismaClient,
  params: {
    storeId: string;
    body: Record<string, any>;
    publishStoreEvent?: (event: any) => void;
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | { ok: true; customerId: string; isUpdate: boolean; contact: any }
> {
  const { storeId, body, publishStoreEvent } = params;
  const {
    phone,
    countryCode,
    name,
    email,
    notes,
    docType,
    docNumber,
    tags,
    country,
    language,
    optInStatus,
    optInSource,
    upsertIfExists,
    allowWithoutPhone,
    source,
  } = body || {};

  const cleanName = String(name || '').trim().slice(0, 120);
  const rawPhone = String(phone || '').trim();
  const cleanDial =
    typeof countryCode === 'string' && countryCode.trim().startsWith('+')
      ? countryCode.trim()
      : '+51';

  let parsedPhone: ReturnType<typeof parseInternationalPhone> | null = null;
  if (rawPhone) {
    const rawDigits = rawPhone.replace(/\D/g, '');
    let candidatePhone = rawPhone;
    if (!rawPhone.startsWith('+')) {
      const dialDigits = cleanDial.replace(/\D/g, '');
      if (dialDigits && rawDigits.startsWith(dialDigits) && rawDigits.length >= dialDigits.length + 7) {
        candidatePhone = `+${rawDigits}`;
      } else {
        candidatePhone = `${cleanDial}${rawDigits}`;
      }
    }
    parsedPhone = parseInternationalPhone(candidatePhone);
    if (!parsedPhone.valid) {
      return { ok: false, httpStatus: 400, error: parsedPhone.error || 'Teléfono inválido' };
    }
  } else if (allowWithoutPhone) {
    if (!cleanName) {
      return {
        ok: false,
        httpStatus: 400,
        error: 'Ingresa un nombre o teléfono de WhatsApp.',
      };
    }
  } else {
    const emptyCheck = parseInternationalPhone('');
    return { ok: false, httpStatus: 400, error: emptyCheck.error || 'Teléfono inválido' };
  }

  const existing = parsedPhone
    ? await findCustomerByPhonePairInRepo(prisma, storeId, parsedPhone.digits, parsedPhone.e164)
    : await findCustomerByNameWithoutPhoneInRepo(prisma, storeId, cleanName);

  const tagNames = Array.isArray(tags)
    ? tags
    : typeof tags === 'string'
      ? tags.split(/[|,]/g).map((s) => s.trim())
      : [];
  const tagIds = await resolveOrCreateTagsByNames(prisma, storeId, tagNames);
  const now = new Date();
  const cleanEmail = email ? String(email).trim().slice(0, 160) : null;
  const cleanNotes = notes ? String(notes).trim().slice(0, 1000) : null;
  const cleanDocType = docType ? String(docType).trim().slice(0, 40) : null;
  const cleanDocNumber = docNumber ? String(docNumber).trim().slice(0, 40) : null;
  const sourceLabel = source === 'caja' ? 'caja' : 'crm';

  if (existing) {
    if (!upsertIfExists) {
      return {
        ok: false,
        httpStatus: 409,
        error: 'Ya existe un contacto registrado con este número de teléfono.',
      };
    }

    const updateData: Record<string, any> = {
      lastActivityAt: now,
    };
    const changedFields: string[] = [];
    if (cleanName && (!existing.name || existing.name === existing.phone || source === 'caja')) {
      updateData.name = cleanName;
      changedFields.push('name');
    }
    if (parsedPhone && (!existing.phone || existing.phone !== parsedPhone.digits)) {
      updateData.phone = parsedPhone.digits;
      updateData.countryCode = parsedPhone.countryCode;
      changedFields.push('phone');
    } else if (cleanDial && !existing.countryCode) {
      updateData.countryCode = cleanDial;
    }
    if (cleanEmail && (!existing.email || source === 'caja')) {
      updateData.email = cleanEmail;
      changedFields.push('email');
    }
    if (cleanNotes) {
      updateData.notes = cleanNotes;
      changedFields.push('notes');
    }
    if (cleanDocType) updateData.docType = cleanDocType;
    if (cleanDocNumber) updateData.docNumber = cleanDocNumber;

    await updateStoreCustomerByIdInRepo(prisma, existing.id, updateData);

    if (tagIds.length > 0) {
      await createCustomerTagsManyInRepo(
        prisma,
        tagIds.map((tagId) => ({ customerId: existing.id, tagId }))
      );
      await syncCustomerTagsToConversations(prisma, existing.id, storeId, publishStoreEvent);
    }

    if (parsedPhone) {
      const convTail = normalizePhoneTail(parsedPhone.digits);
      if (convTail) {
        await linkConversationsByPhoneTailInRepo(prisma, storeId, existing.id, convTail).catch(
          () => {}
        );
      }
    }

    if (changedFields.length > 0) {
      void domainEventBus.emit(
        'contact.updated',
        {
          storeId,
          customerId: existing.id,
          changedFields,
          optInStatus: existing.optInStatus,
          source: sourceLabel,
          actor: source === 'caja' ? 'Caja POS' : 'Panel CRM',
          updatedAt: now.toISOString(),
        },
        'crm'
      );
    }

    const contact = await loadSerializedSingleContact(prisma, storeId, existing.id);
    return { ok: true, customerId: existing.id, isUpdate: true, contact };
  }

  const nextOptIn: ContactOptInStatus =
    optInStatus === 'confirmado' || optInStatus === 'de_baja' ? optInStatus : 'sin_confirmar';

  const created = await createStoreCustomerInRepo(prisma, {
    storeId,
    name: cleanName,
    phone: parsedPhone ? parsedPhone.digits : null,
    countryCode: parsedPhone ? parsedPhone.countryCode : cleanDial,
    email: cleanEmail,
    notes: cleanNotes,
    docType: cleanDocType,
    docNumber: cleanDocNumber,
    country: country ? String(country).trim() : null,
    language: language ? String(language).trim() : null,
    channel: source === 'caja' && !parsedPhone ? 'caja' : 'whatsapp',
    optInStatus: nextOptIn,
    optInSource: nextOptIn === 'confirmado' ? String(optInSource || 'formulario') : null,
    optInAt: nextOptIn === 'confirmado' ? now : null,
    lastActivityAt: now,
  });

  if (tagIds.length > 0) {
    await createCustomerTagsManyInRepo(
      prisma,
      tagIds.map((tagId) => ({ customerId: created.id, tagId }))
    );
  }

  await createCustomerEventInRepo(prisma, {
    storeId,
    customerId: created.id,
    eventType: 'contacto_creado',
    title: 'Contacto creado',
    details: source === 'caja' ? 'Creado desde Caja' : null,
    occurredAt: now,
  });

  if (parsedPhone) {
    const convTail = normalizePhoneTail(parsedPhone.digits);
    if (convTail) {
      await linkConversationsByPhoneTailInRepo(prisma, storeId, created.id, convTail).catch(
        () => {}
      );
      await syncCustomerTagsToConversations(prisma, created.id, storeId, publishStoreEvent);
    }
  }

  void domainEventBus.emit(
    'contact.updated',
    {
      storeId,
      customerId: created.id,
      changedFields: ['created', ...(parsedPhone ? ['phone'] : []), ...(cleanName ? ['name'] : [])],
      optInStatus: nextOptIn,
      source: sourceLabel,
      actor: source === 'caja' ? 'Caja POS' : 'Panel CRM',
      updatedAt: now.toISOString(),
    },
    'crm'
  );

  const contact = await loadSerializedSingleContact(prisma, storeId, created.id);
  return { ok: true, customerId: created.id, isUpdate: false, contact };
}

export async function importCrmContacts(
  prisma: PrismaClient,
  storeId: string,
  rows: any[]
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | {
      ok: true;
      imported: number;
      updated: number;
      skipped: number;
      errors: Array<{ row: number; phone: string; error: string }>;
    }
> {
  if (rows.length === 0) {
    return { ok: false, httpStatus: 400, error: 'No hay filas válidas para importar.' };
  }
  if (rows.length > 1000) {
    return { ok: false, httpStatus: 400, error: 'Máximo 1000 contactos por importación.' };
  }

  let imported = 0;
  let updated = 0;
  const errors: Array<{ row: number; phone: string; error: string }> = [];

  type ParsedImportRow = {
    digits: string;
    countryCode: string;
    cleanName: string;
    cleanEmail: string | null;
    cleanCountry: string | null;
    cleanLang: string | null;
    tagNames: string[];
  };

  const parsedRows: ParsedImportRow[] = [];
  const allTagNames: string[] = [];

  for (let idx = 0; idx < rows.length; idx += 1) {
    const r = rows[idx] || {};
    const parsed = parseInternationalPhone(String(r.phone || r.telefono || ''));
    if (!parsed.valid) {
      errors.push({
        row: idx + 1,
        phone: String(r.phone || r.telefono || ''),
        error: parsed.error || 'Teléfono inválido',
      });
      continue;
    }

    const tagNames = String(r.tags || r.etiquetas || '')
      .split(/[|,]/g)
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean);
    for (const tn of tagNames) allTagNames.push(tn);

    parsedRows.push({
      digits: parsed.digits,
      countryCode: parsed.countryCode,
      cleanName: String(r.name || r.nombre || '').trim(),
      cleanEmail: String(r.email || r.correo || '').trim() || null,
      cleanCountry: String(r.country || r.pais || '').trim() || null,
      cleanLang: String(r.language || r.idioma || '').trim() || null,
      tagNames,
    });
  }

  const [existingCustomers, tagResolution] = await Promise.all([
    findStoreCustomersForImportInRepo(prisma, storeId),
    allTagNames.length > 0
      ? resolveOrCreateTagsMap(prisma, storeId, allTagNames)
      : Promise.resolve({ orderedIds: [], byLower: new Map<string, string>() }),
  ]);

  const phoneMap = new Map<string, (typeof existingCustomers)[number]>();
  for (const c of existingCustomers) {
    const d = String(c.phone || '').replace(/\D/g, '');
    if (d) phoneMap.set(d, c);
  }

  const now = new Date();
  const customersToCreate: any[] = [];
  const createdPayloadById = new Map<string, any>();
  const eventsToCreate: Array<{
    storeId: string;
    customerId: string;
    eventType: string;
    title: string;
    details?: string | null;
    occurredAt: Date;
  }> = [];
  const updatesByCustomerId = new Map<string, Record<string, any>>();
  const tagPairs: Array<{ customerId: string; tagId: string }> = [];

  for (const row of parsedRows) {
    const match = phoneMap.get(row.digits);
    let custId = '';
    if (match) {
      const pendingCreate = createdPayloadById.get(match.id);
      if (pendingCreate) {
        if (row.cleanName && !pendingCreate.name) {
          pendingCreate.name = row.cleanName;
          match.name = row.cleanName;
        }
        if (row.cleanEmail && !pendingCreate.email) {
          pendingCreate.email = row.cleanEmail;
          match.email = row.cleanEmail;
        }
        if (row.cleanCountry && !pendingCreate.country) {
          pendingCreate.country = row.cleanCountry;
          match.country = row.cleanCountry;
        }
        if (row.cleanLang && !pendingCreate.language) {
          pendingCreate.language = row.cleanLang;
          match.language = row.cleanLang;
        }
      } else {
        const patch: Record<string, any> = updatesByCustomerId.get(match.id) || {};
        if (row.cleanName && !match.name) {
          patch.name = row.cleanName;
          match.name = row.cleanName;
        }
        if (row.cleanEmail && !match.email) {
          patch.email = row.cleanEmail;
          match.email = row.cleanEmail;
        }
        if (row.cleanCountry && !match.country) {
          patch.country = row.cleanCountry;
          match.country = row.cleanCountry;
        }
        if (row.cleanLang && !match.language) {
          patch.language = row.cleanLang;
          match.language = row.cleanLang;
        }
        if (Object.keys(patch).length > 0) {
          updatesByCustomerId.set(match.id, patch);
        }
      }
      custId = match.id;
      updated += 1;
    } else {
      custId = randomUUID();
      const createPayload = {
        id: custId,
        storeId,
        name: row.cleanName,
        phone: row.digits,
        countryCode: row.countryCode,
        email: row.cleanEmail,
        country: row.cleanCountry,
        language: row.cleanLang,
        optInStatus: 'sin_confirmar' as ContactOptInStatus,
        lastActivityAt: now,
      };
      customersToCreate.push(createPayload);
      createdPayloadById.set(custId, createPayload);
      phoneMap.set(row.digits, {
        id: custId,
        phone: row.digits,
        name: row.cleanName,
        email: row.cleanEmail,
        country: row.cleanCountry,
        language: row.cleanLang,
      });
      eventsToCreate.push({
        storeId,
        customerId: custId,
        eventType: 'contacto_creado',
        title: 'Contacto creado',
        details: 'Importación CSV',
        occurredAt: now,
      });
      imported += 1;
    }

    if (row.tagNames.length > 0 && custId) {
      const seenForRow = new Set<string>();
      for (const tn of row.tagNames) {
        const tid = tagResolution.byLower.get(tn.toLowerCase());
        if (tid && !seenForRow.has(tid)) {
          seenForRow.add(tid);
          tagPairs.push({ customerId: custId, tagId: tid });
        }
      }
    }
  }

  if (customersToCreate.length > 0) {
    await createStoreCustomersManyInRepo(prisma, customersToCreate);
  }

  const updateEntries = Array.from(updatesByCustomerId.entries());
  const runChunkedUpdates = async () => {
    const CHUNK_SIZE = 15;
    for (let i = 0; i < updateEntries.length; i += CHUNK_SIZE) {
      await Promise.all(
        updateEntries
          .slice(i, i + CHUNK_SIZE)
          .map(([id, patch]) => updateStoreCustomerByIdInRepo(prisma, id, patch))
      );
    }
  };

  await Promise.all([
    eventsToCreate.length > 0
      ? createCustomerEventsManyInRepo(prisma, eventsToCreate).catch(() => {})
      : Promise.resolve(),
    tagPairs.length > 0 ? createCustomerTagsManyInRepo(prisma, tagPairs) : Promise.resolve(),
    updateEntries.length > 0 ? runChunkedUpdates() : Promise.resolve(),
  ]);

  return { ok: true, imported, updated, skipped: errors.length, errors };
}

export async function patchCrmContact(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerId: string;
    body: Record<string, any>;
    publishStoreEvent?: (event: any) => void;
  }
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true }> {
  const { storeId, customerId, body, publishStoreEvent } = params;
  const cust = await findCustomerByIdInStoreRepo(prisma, storeId, customerId);
  if (!cust) {
    return { ok: false, httpStatus: 404, error: 'Contacto no encontrado' };
  }

  const data: any = {};
  const convPatch: any = {};
  const now = new Date();

  if ('name' in body) {
    data.name = String(body.name || '').trim().slice(0, 120);
    convPatch.customerName = data.name || null;
  }
  if ('phone' in body) {
    const rawPhone = String(body.phone || '').trim();
    const rawDial =
      typeof body.countryCode === 'string' && body.countryCode.trim().startsWith('+')
        ? body.countryCode.trim()
        : cust.countryCode || '+51';
    if (!rawPhone) {
      data.phone = null;
      if ('countryCode' in body) {
        data.countryCode = rawDial;
      }
    } else {
      const rawDigits = rawPhone.replace(/\D/g, '');
      let candidatePhone = rawPhone;
      if (!rawPhone.startsWith('+')) {
        const dialDigits = rawDial.replace(/\D/g, '');
        if (dialDigits && rawDigits.startsWith(dialDigits) && rawDigits.length >= dialDigits.length + 7) {
          candidatePhone = `+${rawDigits}`;
        } else {
          candidatePhone = `${rawDial}${rawDigits}`;
        }
      }
      const parsedPhone = parseInternationalPhone(candidatePhone);
      if (!parsedPhone.valid) {
        return { ok: false, httpStatus: 400, error: parsedPhone.error || 'Teléfono inválido' };
      }
      const conflict = await findCustomerByPhonePairInRepo(
        prisma,
        storeId,
        parsedPhone.digits,
        parsedPhone.e164
      );
      if (conflict && conflict.id !== cust.id) {
        return {
          ok: false,
          httpStatus: 409,
          error: 'Ya existe otro contacto registrado con este número de teléfono.',
        };
      }
      data.phone = parsedPhone.digits;
      data.countryCode = parsedPhone.countryCode;
      convPatch.contactPhone = parsedPhone.digits;
    }
  } else if ('countryCode' in body && typeof body.countryCode === 'string' && body.countryCode.trim().startsWith('+')) {
    data.countryCode = body.countryCode.trim().slice(0, 10);
  }
  if ('email' in body) {
    data.email = body.email ? String(body.email).trim().slice(0, 160) : null;
    convPatch.contactEmail = data.email;
  }
  if ('docType' in body) {
    data.docType = body.docType ? String(body.docType).trim().slice(0, 40) : null;
  }
  if ('docNumber' in body) {
    data.docNumber = body.docNumber ? String(body.docNumber).trim().slice(0, 40) : null;
  }
  if ('country' in body) {
    data.country = body.country ? String(body.country).trim().slice(0, 100) : null;
    convPatch.contactCountry = data.country;
  }
  if ('language' in body) {
    data.language = body.language ? String(body.language).trim().slice(0, 80) : null;
    convPatch.contactLanguage = data.language;
  }
  if ('notes' in body) {
    data.notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;
  }
  if ('repurchaseCycleDays' in body) {
    const val = body.repurchaseCycleDays;
    data.repurchaseCycleDays =
      val === null || val === '' ? null : Math.max(1, Math.min(3650, Math.round(Number(val))));
  }

  let statusEvent: { eventType: string; title: string; details?: string } | null = null;
  if ('optInStatus' in body) {
    const nextStatus = body.optInStatus as ContactOptInStatus;
    if (
      nextStatus === 'confirmado' ||
      nextStatus === 'de_baja' ||
      nextStatus === 'sin_confirmar'
    ) {
      data.optInStatus = nextStatus;
      if (nextStatus === 'confirmado') {
        data.optInSource = String(body.optInSource || cust.optInSource || 'formulario');
        data.optInAt = now;
        convPatch.unsubscribed = false;
        convPatch.contactPermission = true;
        if (cust.optInStatus !== 'confirmado') {
          statusEvent = {
            eventType: 'permiso_otorgado',
            title: 'Permiso otorgado',
            details: data.optInSource,
          };
        }
      } else if (nextStatus === 'de_baja') {
        convPatch.unsubscribed = true;
        convPatch.contactPermission = false;
        if (cust.optInStatus !== 'de_baja') {
          statusEvent = {
            eventType: 'dado_de_baja',
            title: 'Dado de baja',
          };
        }
      } else {
        data.optInSource = null;
        data.optInAt = null;
        convPatch.unsubscribed = false;
        convPatch.contactPermission = true;
        if (cust.optInStatus !== 'sin_confirmar') {
          statusEvent = {
            eventType: 'permiso_sin_confirmar',
            title: 'Permiso sin confirmar',
          };
        }
      }
    }
  }

  const syncFieldValues = async () => {
    if (!body.fieldValues || typeof body.fieldValues !== 'object') return;
    const storeFields = await findStoreCustomFieldIdsInRepo(prisma, storeId);
    const validFieldIds = new Set(storeFields.map((f) => f.id));
    const entries = Object.entries(body.fieldValues).filter(([fieldId]) =>
      validFieldIds.has(fieldId)
    );
    if (entries.length === 0) return;
    await Promise.all(
      entries.map(([fieldId, val]) =>
        upsertCustomerCustomFieldValueInRepo(
          prisma,
          cust.id,
          fieldId,
          String(val ?? '').trim().slice(0, 500)
        )
      )
    );
  };

  const syncConversations = async () => {
    if (Object.keys(convPatch).length === 0) return;
    const linkedConvs = await findLinkedConversationsInRepo(prisma, storeId, cust.id);
    if (linkedConvs.length === 0) return;
    await updateLinkedConversationsPatchInRepo(prisma, storeId, cust.id, convPatch);
    for (const lc of linkedConvs) {
      publishStoreEvent?.({
        type: 'conversation:updated',
        storeId,
        conversationId: lc.id,
        patch: convPatch,
      });
    }
  };

  await Promise.all([
    Object.keys(data).length > 0
      ? updateStoreCustomerByIdInRepo(prisma, cust.id, data)
      : Promise.resolve(),
    statusEvent
      ? createCustomerEventInRepo(prisma, {
          storeId,
          customerId: cust.id,
          eventType: statusEvent.eventType,
          title: statusEvent.title,
          details: statusEvent.details || null,
          occurredAt: now,
        }).catch(() => {})
      : Promise.resolve(),
    syncFieldValues(),
    syncConversations(),
  ]);

  const changedFields = Object.keys(data).concat(
    body.fieldValues && typeof body.fieldValues === 'object' ? ['fieldValues'] : []
  );
  if (changedFields.length > 0) {
    void domainEventBus.emit(
      'contact.updated',
      {
        storeId,
        customerId: cust.id,
        changedFields,
        optInStatus: data.optInStatus || cust.optInStatus,
        source: 'crm',
        actor: 'Panel CRM',
        updatedAt: now.toISOString(),
      },
      'crm'
    );
  }

  return { ok: true };
}

export async function deleteCrmContact(
  prisma: PrismaClient,
  storeId: string,
  customerId: string
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true }> {
  const deleted = await deleteStoreCustomersManyInRepo(prisma, storeId, [customerId]);
  if (!deleted.count) {
    return { ok: false, httpStatus: 404, error: 'Contacto no encontrado' };
  }
  return { ok: true };
}

export async function bulkCrmContactAction(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerIds: unknown[];
    action?: string;
    tagName?: unknown;
    tagId?: unknown;
    publishStoreEvent?: (event: any) => void;
  }
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true; affected: number }> {
  const { storeId, customerIds, action, tagName, tagId, publishStoreEvent } = params;
  const ids: string[] = Array.isArray(customerIds)
    ? customerIds.map((x: any) => String(x || '').trim()).filter(Boolean)
    : [];
  if (ids.length === 0) {
    return { ok: false, httpStatus: 400, error: 'Selecciona al menos un contacto.' };
  }

  if (action === 'delete') {
    const deleted = await deleteStoreCustomersManyInRepo(prisma, storeId, ids);
    if (!deleted.count) {
      return { ok: false, httpStatus: 404, error: 'No se encontraron contactos válidos.' };
    }
    return { ok: true, affected: deleted.count };
  }

  const owned = await findOwnedCustomerIdsInRepo(prisma, storeId, ids);
  const validIds = owned.map((c) => c.id);
  if (validIds.length === 0) {
    return { ok: false, httpStatus: 404, error: 'No se encontraron contactos válidos.' };
  }

  const now = new Date();
  if (action === 'grant_optin') {
    await Promise.all([
      updateStoreCustomersManyInRepo(prisma, storeId, validIds, {
        optInStatus: 'confirmado',
        optInSource: 'formulario',
        optInAt: now,
      }),
      updateBulkConversationsByCustomerIdsInRepo(prisma, storeId, validIds, {
        unsubscribed: false,
        contactPermission: true,
      }),
    ]);
  } else if (action === 'unsubscribe') {
    await Promise.all([
      updateStoreCustomersManyInRepo(prisma, storeId, validIds, {
        optInStatus: 'de_baja',
      }),
      updateBulkConversationsByCustomerIdsInRepo(prisma, storeId, validIds, {
        unsubscribed: true,
        contactPermission: false,
      }),
    ]);
  } else if (action === 'add_tag') {
    let resolvedTagId = tagId ? String(tagId).trim() : '';
    if (!resolvedTagId && tagName) {
      const [createdId] = await resolveOrCreateTagsByNames(prisma, storeId, [String(tagName)]);
      resolvedTagId = createdId || '';
    }
    if (!resolvedTagId) {
      return { ok: false, httpStatus: 400, error: 'Etiqueta requerida.' };
    }
    await createCustomerTagsManyInRepo(
      prisma,
      validIds.map((customerId) => ({ customerId, tagId: resolvedTagId }))
    );
    await syncBulkCustomerTagsToConversations(prisma, validIds, storeId, publishStoreEvent);
  } else if (action === 'remove_tag' && tagId) {
    await deleteCustomerTagsByPairInRepo(prisma, validIds, String(tagId));
    await syncBulkCustomerTagsToConversations(prisma, validIds, storeId, publishStoreEvent);
  }

  return { ok: true, affected: validIds.length };
}

export async function addTagToCrmContact(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerId: string;
    tagId?: unknown;
    label?: unknown;
    publishStoreEvent?: (event: any) => void;
  }
): Promise<
  | { ok: false; httpStatus: number; error: string }
  | { ok: true; tag: { id: string; storeId: string; name: string; color: string } }
> {
  const { storeId, customerId, tagId, label, publishStoreEvent } = params;
  const cust = await findCustomerByIdInStoreRepo(prisma, storeId, customerId);
  if (!cust) {
    return { ok: false, httpStatus: 404, error: 'Contacto no encontrado' };
  }

  let targetTagId = tagId ? String(tagId).trim() : '';
  const cleanLabel = label ? String(label).trim() : '';
  if (!targetTagId && cleanLabel) {
    const [tid] = await resolveOrCreateTagsByNames(prisma, storeId, [cleanLabel]);
    targetTagId = tid || '';
  }
  if (!targetTagId) {
    return { ok: false, httpStatus: 400, error: 'Falta etiqueta' };
  }

  const validTag = await findStoreTagByIdInRepo(prisma, storeId, targetTagId);
  if (!validTag) {
    return { ok: false, httpStatus: 404, error: 'Etiqueta no encontrada' };
  }

  await upsertCustomerTagInRepo(prisma, cust.id, validTag.id);
  await syncCustomerTagsToConversations(prisma, cust.id, storeId, publishStoreEvent);

  return {
    ok: true,
    tag: {
      id: validTag.id,
      storeId: validTag.storeId,
      name: validTag.name,
      color: validTag.color,
    },
  };
}

export async function removeTagFromCrmContact(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerId: string;
    tagId: string;
    publishStoreEvent?: (event: any) => void;
  }
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true }> {
  const { storeId, customerId, tagId, publishStoreEvent } = params;
  const cust = await findCustomerByIdInStoreRepo(prisma, storeId, customerId);
  if (!cust) {
    return { ok: false, httpStatus: 404, error: 'Contacto no encontrado' };
  }

  await deleteCustomerTagsByPairInRepo(prisma, [cust.id], tagId);
  await syncCustomerTagsToConversations(prisma, cust.id, storeId, publishStoreEvent);
  return { ok: true };
}

export async function createCrmCustomField(
  prisma: PrismaClient,
  storeId: string,
  body: Record<string, any>
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true; column: any }> {
  const label = String(body?.label || '').trim().slice(0, 60);
  const fieldType = ['text', 'number', 'date'].includes(body?.fieldType) ? body.fieldType : 'text';
  if (!label) {
    return { ok: false, httpStatus: 400, error: 'Ingresa un nombre para la columna.' };
  }

  const key = slugifyFieldKey(label) || `campo_${Date.now()}`;
  const existing = await findCustomFieldByKeyInRepo(prisma, storeId, key);
  if (existing) {
    return { ok: false, httpStatus: 409, error: 'Ya existe una columna con ese nombre.' };
  }

  const maxOrder = await countStoreCustomFieldsInRepo(prisma, storeId);
  const created = await createCustomFieldInRepo(prisma, {
    storeId,
    key,
    label,
    fieldType,
    isVisible: true,
    sortOrder: maxOrder,
  });
  return { ok: true, column: created };
}

export async function updateCrmCustomField(
  prisma: PrismaClient,
  storeId: string,
  colId: string,
  body: Record<string, any>
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true; column: any }> {
  const col = await findCustomFieldByIdInRepo(prisma, storeId, colId);
  if (!col) {
    return { ok: false, httpStatus: 404, error: 'Columna no encontrada' };
  }

  const data: any = {};
  if ('label' in (body || {})) {
    const lbl = String(body.label || '').trim().slice(0, 60);
    if (lbl) data.label = lbl;
  }
  if ('isVisible' in (body || {})) {
    data.isVisible = Boolean(body.isVisible);
  }
  if ('sortOrder' in (body || {})) {
    data.sortOrder = Number(body.sortOrder || 0);
  }

  const updated = await updateCustomFieldByIdInRepo(prisma, col.id, data);
  return { ok: true, column: updated };
}

export async function deleteCrmCustomField(
  prisma: PrismaClient,
  storeId: string,
  colId: string
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true }> {
  const col = await findCustomFieldByIdInRepo(prisma, storeId, colId);
  if (!col) {
    return { ok: false, httpStatus: 404, error: 'Columna no encontrada' };
  }
  await deleteCustomFieldByIdInRepo(prisma, col.id);
  return { ok: true };
}

export async function saveCrmSegment(
  prisma: PrismaClient,
  storeId: string,
  body: Record<string, any>
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true; segment: any }> {
  const name = String(body?.name || '').trim().slice(0, 80);
  const groupOperator = body?.groupOperator === 'OR' ? 'OR' : 'AND';
  const groups = Array.isArray(body?.groups) ? body.groups : [];
  if (!name) {
    return { ok: false, httpStatus: 400, error: 'Ingresa el nombre del segmento.' };
  }
  if (groups.length === 0) {
    return { ok: false, httpStatus: 400, error: 'Agrega al menos una condición.' };
  }

  const existing = await findSegmentByNameInRepo(prisma, storeId, name);
  if (existing) {
    await deleteSegmentByIdInRepo(prisma, existing.id);
  }

  const created = await createSegmentWithGroupsInRepo(prisma, {
    storeId,
    name,
    groupOperator,
    groups,
  });
  return { ok: true, segment: created };
}

export async function deleteCrmSegment(
  prisma: PrismaClient,
  storeId: string,
  segId: string
): Promise<{ ok: false; httpStatus: number; error: string } | { ok: true }> {
  const seg = await findSegmentByIdInRepo(prisma, storeId, segId);
  if (!seg) {
    return { ok: false, httpStatus: 404, error: 'Segmento no encontrado' };
  }
  await deleteSegmentByIdInRepo(prisma, seg.id);
  return { ok: true };
}

/**
 * Busca contactos del CRM para herramientas del agente IA.
 */
export async function searchCrmContactsForAgent(
  prisma: PrismaClient,
  storeId: string,
  options?: {
    search?: string;
    tagName?: string;
    optInStatus?: ContactOptInStatus;
    limit?: number;
  }
) {
  const limit = Math.min(100, Math.max(1, Number(options?.limit) || 25));
  const rows = await searchStoreCustomersInRepo(prisma, storeId, {
    search: options?.search,
    tagName: options?.tagName,
    optInStatus: options?.optInStatus,
    limit,
  });

  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email || null,
    optInStatus: c.optInStatus,
    ordersCount: c.ordersCount,
    totalSpent: Number(c.totalSpent || 0),
    tags: c.tags.map((t) => t.tag.name),
    notes: c.notes || null,
    lastOrderAt: c.lastOrderAt ? c.lastOrderAt.toISOString() : null,
  }));
}

/**
 * Actualiza datos, notas, opt-in o etiqueta de un contacto CRM desde el agente IA y emite `contact.updated`.
 */
export async function updateCrmContactForAgent(
  prisma: PrismaClient,
  params: {
    storeId: string;
    contactIdentifier: string;
    name?: string;
    email?: string;
    notes?: string;
    optInStatus?: ContactOptInStatus;
    addTagName?: string;
    actorLabel?: string;
  }
) {
  const clean = String(params.contactIdentifier || '').trim();
  if (!clean) return null;
  const cleanDigits = clean.replace(/\D/g, '');

  const cust = await findCustomerByIdentifierInStoreRepo(
    prisma,
    params.storeId,
    clean,
    cleanDigits
  );
  if (!cust) return null;

  const data: any = {};
  const changedFields: string[] = [];
  if (params.name !== undefined && params.name.trim()) {
    data.name = params.name.trim().slice(0, 120);
    changedFields.push('name');
  }
  if (params.email !== undefined) {
    data.email = params.email.trim() ? params.email.trim().slice(0, 160) : null;
    changedFields.push('email');
  }
  if (params.notes !== undefined) {
    data.notes = params.notes.trim() ? params.notes.trim().slice(0, 1000) : null;
    changedFields.push('notes');
  }
  if (
    params.optInStatus &&
    ['confirmado', 'sin_confirmar', 'de_baja'].includes(params.optInStatus)
  ) {
    data.optInStatus = params.optInStatus;
    if (params.optInStatus === 'confirmado') {
      data.optInSource = cust.optInSource || 'formulario';
      data.optInAt = new Date();
    }
    changedFields.push('optInStatus');
  }

  if (Object.keys(data).length > 0) {
    await updateStoreCustomerByIdInRepo(prisma, cust.id, data);
  }

  if (params.addTagName && params.addTagName.trim()) {
    const [tagId] = await resolveOrCreateTagsByNames(prisma, params.storeId, [
      params.addTagName.trim(),
    ]);
    if (tagId) {
      await upsertCustomerTagInRepo(prisma, cust.id, tagId);
      await syncCustomerTagsToConversations(prisma, cust.id, params.storeId);
      changedFields.push('tags');
    }
  }

  if (changedFields.length > 0) {
    void domainEventBus.emit(
      'contact.updated',
      {
        storeId: params.storeId,
        customerId: cust.id,
        changedFields,
        optInStatus: (data.optInStatus || cust.optInStatus) as string,
        source: 'crm',
        actor: params.actorLabel || 'Agente IA',
        updatedAt: new Date().toISOString(),
      },
      'crm'
    );
  }

  return {
    id: cust.id,
    name: data.name ?? cust.name,
    phone: cust.phone,
    email: data.email !== undefined ? data.email : cust.email,
    optInStatus: data.optInStatus ?? cust.optInStatus,
    changedFields,
  };
}

/**
 * Lista segmentos y etiquetas disponibles en el CRM para herramientas del agente IA.
 */
export async function listCrmSegmentsAndTags(prisma: PrismaClient, storeId: string) {
  return listTagsAndSegmentsSummaryInRepo(prisma, storeId);
}
