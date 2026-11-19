import { PrismaClient, ContactOptInStatus } from '@prisma/client';
import { domainEventBus } from '../../core';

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

export async function ensureUnlinkedConversationsSynced(
  prisma: PrismaClient,
  storeId: string
) {
  try {
    const unlinkedConvs = await prisma.chatbotConversation.findMany({
      where: { storeId, customerId: null },
      select: {
        id: true,
        channel: true,
        customerPhone: true,
        realPhone: true,
        customerName: true,
        contactEmail: true,
        contactCountry: true,
        contactLanguage: true,
        unsubscribed: true,
        lastMessageAt: true,
        createdAt: true,
        tags: { select: { tagId: true } },
      },
      take: 250,
    });
    if (unlinkedConvs.length === 0) return;

    const existingCustomers = await prisma.storeCustomer.findMany({
      where: { storeId },
      select: { id: true, phone: true },
    });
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

    for (const cc of unlinkedConvs) {
      const rawTarget = String(cc.realPhone || cc.customerPhone || '');
      if (!rawTarget || rawTarget.includes('@lid')) continue;
      const digits = rawTarget.split('@')[0].split(':')[0].replace(/\D/g, '');
      if (digits.length < 6) continue;
      const tail = normalizePhoneTail(digits);

      let customerId = byExactDigits.get(digits) || (tail ? byTail.get(tail) : undefined);
      if (!customerId) {
        const created = await prisma.storeCustomer.create({
          data: {
            storeId,
            name: (cc.customerName || '').trim(),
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
          },
          select: { id: true },
        });
        customerId = created.id;
        byExactDigits.set(digits, customerId);
        if (tail) byTail.set(tail, customerId);
        await prisma.storeCustomerEvent
          .create({
            data: {
              storeId,
              customerId,
              eventType: 'contacto_creado',
              title: 'Contacto creado',
              occurredAt: cc.createdAt || new Date(),
            },
          })
          .catch(() => {});
      }

      await prisma.chatbotConversation
        .update({
          where: { id: cc.id },
          data: { customerId },
        })
        .catch(() => {});

      if (cc.tags && cc.tags.length > 0) {
        for (const t of cc.tags) {
          await prisma.storeCustomerTag
            .upsert({
              where: { customerId_tagId: { customerId, tagId: t.tagId } },
              create: { customerId, tagId: t.tagId },
              update: {},
            })
            .catch(() => {});
        }
      }
    }
  } catch (err) {
    console.warn('[CRM] No se pudieron sincronizar conversaciones no vinculadas:', err);
  }
}

export async function resolveOrCreateTagsByNames(
  prisma: PrismaClient,
  storeId: string,
  names: string[]
): Promise<string[]> {
  const cleanNames = Array.from(
    new Set(
      names
        .map((n) => String(n || '').trim().slice(0, 40))
        .filter(Boolean)
    )
  );
  if (cleanNames.length === 0) return [];
  const existing = await prisma.chatbotTag.findMany({
    where: { storeId },
  });
  const byLower = new Map<string, string>();
  for (const t of existing) {
    byLower.set(t.name.trim().toLowerCase(), t.id);
  }
  const ids: string[] = [];
  let colorCursor = existing.length;
  for (const name of cleanNames) {
    const lower = name.toLowerCase();
    let tid = byLower.get(lower);
    if (!tid) {
      const created = await prisma.chatbotTag.create({
        data: {
          storeId,
          name,
          color: CRM_TAG_PALETTE[colorCursor % CRM_TAG_PALETTE.length],
        },
      });
      tid = created.id;
      byLower.set(lower, tid);
      colorCursor += 1;
    }
    ids.push(tid);
  }
  return ids;
}

export async function syncCustomerTagsToConversations(
  prisma: PrismaClient,
  customerId: string,
  storeId: string,
  publishStoreEvent?: (event: any) => void
) {
  try {
    const [custTags, linkedConvs] = await Promise.all([
      prisma.storeCustomerTag.findMany({
        where: { customerId },
        select: { tagId: true },
      }),
      prisma.chatbotConversation.findMany({
        where: { storeId, customerId },
        select: { id: true },
      }),
    ]);
    const tagIds = custTags.map((t) => t.tagId);
    for (const conv of linkedConvs) {
      await prisma.$transaction([
        prisma.chatbotConversationTag.deleteMany({ where: { conversationId: conv.id } }),
        ...(tagIds.length > 0
          ? [
              prisma.chatbotConversationTag.createMany({
                data: tagIds.map((tagId) => ({ conversationId: conv.id, tagId })),
                skipDuplicates: true,
              }),
            ]
          : []),
      ]);
      publishStoreEvent?.({
        type: 'conversation:updated',
        storeId,
        conversationId: conv.id,
        patch: { tagIds },
      });
    }
  } catch {
    // non-fatal mirror error
  }
}

export async function buildEnrichedContactPayload(
  prisma: PrismaClient,
  storeId: string
) {
  await ensureUnlinkedConversationsSynced(prisma, storeId);

  const [storeRecord, rawCustomers, rawOrders, tags, customFields, segments, chatbotConfig] =
    await Promise.all([
      prisma.store.findUnique({
        where: { id: storeId },
        select: { id: true, balance: true, country: true, username: true, businessName: true },
      }),
      prisma.storeCustomer.findMany({
        where: { storeId },
        include: {
          tags: { include: { tag: true } },
          events: { orderBy: { occurredAt: 'desc' }, take: 25 },
          fieldValues: true,
          conversations: {
            select: {
              id: true,
              channel: true,
              customerPhone: true,
              realPhone: true,
              lastMessageAt: true,
              unsubscribed: true,
              contactPermission: true,
            },
            orderBy: { lastMessageAt: 'desc' },
            take: 3,
          },
        },
        orderBy: [{ lastActivityAt: 'desc' }, { ordersCount: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.order.findMany({
        where: { storeId, isTestOrder: false },
        select: {
          id: true,
          orderNumber: true,
          amount: true,
          currency: true,
          status: true,
          workflowStage: true,
          customerId: true,
          customerPhone: true,
          createdAt: true,
          items: {
            select: { name: true, quantity: true, price: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 2500,
      }),
      prisma.chatbotTag.findMany({
        where: { storeId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.contactCustomField.findMany({
        where: { storeId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.contactSegment.findMany({
        where: { storeId },
        include: {
          groups: {
            orderBy: { sortOrder: 'asc' },
            include: {
              conditions: { orderBy: { sortOrder: 'asc' } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.chatbotConfig.findUnique({
        where: { storeId },
        select: {
          connectionStatus: true,
          connectedPhone: true,
          isEnabled: true,
          hasConnectedBefore: true,
        },
      }),
    ]);

  const ordersByCustId = new Map<string, typeof rawOrders>();
  const ordersByTail = new Map<string, typeof rawOrders>();
  for (const o of rawOrders) {
    if (o.customerId) {
      const list = ordersByCustId.get(o.customerId) || [];
      list.push(o);
      ordersByCustId.set(o.customerId, list);
    }
    const t = normalizePhoneTail(o.customerPhone);
    if (t) {
      const list = ordersByTail.get(t) || [];
      list.push(o);
      ordersByTail.set(t, list);
    }
  }

  const contacts = rawCustomers.map((c) => {
    const custTail = normalizePhoneTail(c.phone);
    const matchedMap = new Map<string, (typeof rawOrders)[number]>();
    for (const o of ordersByCustId.get(c.id) || []) matchedMap.set(o.id, o);
    if (custTail) {
      for (const o of ordersByTail.get(custTail) || []) {
        if (!matchedMap.has(o.id) && (!o.customerId || o.customerId === c.id)) {
          matchedMap.set(o.id, o);
        }
      }
    }

    const allCustOrders = Array.from(matchedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const validOrders = allCustOrders.filter(
      (o) => o.status !== 'Cancelado' && o.status !== 'Rechazado'
    );

    const effectiveOrdersCount =
      validOrders.length > 0 ? validOrders.length : Number(c.ordersCount || 0);
    const effectiveTotalSpent =
      validOrders.length > 0
        ? validOrders.reduce((sum, o) => sum + Number(o.amount || 0), 0)
        : Number(c.totalSpent || 0);
    const avgTicket =
      effectiveOrdersCount > 0 ? Number((effectiveTotalSpent / effectiveOrdersCount).toFixed(2)) : 0;
    const effectiveLastOrderAt =
      validOrders[0]?.createdAt?.toISOString() ||
      (c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : null);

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
  const where: any = { storeId };

  if (
    options?.optInStatus &&
    ['confirmado', 'sin_confirmar', 'de_baja'].includes(options.optInStatus)
  ) {
    where.optInStatus = options.optInStatus;
  }
  if (options?.search && options.search.trim()) {
    const q = options.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q.replace(/\D/g, '') || q } },
      { email: { contains: q, mode: 'insensitive' } },
    ];
  }
  if (options?.tagName && options.tagName.trim()) {
    where.tags = {
      some: {
        tag: {
          name: { equals: options.tagName.trim(), mode: 'insensitive' },
        },
      },
    };
  }

  const rows = await prisma.storeCustomer.findMany({
    where,
    include: {
      tags: { include: { tag: { select: { id: true, name: true } } } },
    },
    orderBy: [{ ordersCount: 'desc' }, { lastActivityAt: 'desc' }],
    take: limit,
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

  const cust = await prisma.storeCustomer.findFirst({
    where: {
      storeId: params.storeId,
      OR: [
        { id: clean },
        ...(cleanDigits.length >= 5 ? [{ phone: { contains: cleanDigits } }] : []),
        { name: { equals: clean, mode: 'insensitive' } },
      ],
    },
  });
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
    await prisma.storeCustomer.update({
      where: { id: cust.id },
      data,
    });
  }

  if (params.addTagName && params.addTagName.trim()) {
    const [tagId] = await resolveOrCreateTagsByNames(prisma, params.storeId, [
      params.addTagName.trim(),
    ]);
    if (tagId) {
      await prisma.storeCustomerTag.upsert({
        where: { customerId_tagId: { customerId: cust.id, tagId } },
        create: { customerId: cust.id, tagId },
        update: {},
      });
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
  const [tags, segments] = await Promise.all([
    prisma.chatbotTag.findMany({
      where: { storeId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, color: true },
    }),
    prisma.contactSegment.findMany({
      where: { storeId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, groupOperator: true },
    }),
  ]);
  return { tags, segments };
}
