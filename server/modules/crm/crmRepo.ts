import type { ContactOptInStatus, PrismaClient } from '@prisma/client';

export async function findUnlinkedConversationsInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.chatbotConversation.findMany({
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
}

export async function findStoreCustomersPhonesInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.storeCustomer.findMany({
    where: { storeId },
    select: { id: true, phone: true },
  });
}

export async function findStoreCustomersForImportInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.storeCustomer.findMany({
    where: { storeId },
    select: { id: true, phone: true, name: true, email: true, country: true, language: true },
  });
}

export async function findCustomerByPhonePairInRepo(
  prisma: PrismaClient,
  storeId: string,
  digits: string,
  e164: string
) {
  const exact = await prisma.storeCustomer.findFirst({
    where: {
      storeId,
      OR: [{ phone: digits }, { phone: e164 }],
    },
  });
  if (exact) return exact;
  if (digits.length >= 8) {
    const tail = digits.slice(-9);
    return prisma.storeCustomer.findFirst({
      where: {
        storeId,
        phone: { endsWith: tail },
      },
    });
  }
  return null;
}

export async function findCustomerByNameWithoutPhoneInRepo(
  prisma: PrismaClient,
  storeId: string,
  name: string
) {
  const clean = name.trim();
  if (!clean) return null;
  return prisma.storeCustomer.findFirst({
    where: {
      storeId,
      OR: [{ phone: null }, { phone: '' }],
      name: { equals: clean, mode: 'insensitive' },
    },
  });
}

export async function findEnrichedCustomerByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string
) {
  return prisma.storeCustomer.findFirst({
    where: { id: customerId, storeId },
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
  });
}

export async function findCustomerByIdInStoreRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string
) {
  return prisma.storeCustomer.findFirst({
    where: { id: customerId, storeId },
  });
}

export async function findCustomerByIdentifierInStoreRepo(
  prisma: PrismaClient,
  storeId: string,
  clean: string,
  cleanDigits: string
) {
  return prisma.storeCustomer.findFirst({
    where: {
      storeId,
      OR: [
        { id: clean },
        ...(cleanDigits.length >= 5 ? [{ phone: { contains: cleanDigits } }] : []),
        { name: { equals: clean, mode: 'insensitive' } },
      ],
    },
  });
}

export async function findOwnedCustomerIdsInRepo(
  prisma: PrismaClient,
  storeId: string,
  ids: string[]
) {
  return prisma.storeCustomer.findMany({
    where: { storeId, id: { in: ids } },
    select: { id: true },
  });
}

export async function createStoreCustomerInRepo(prisma: PrismaClient, data: any) {
  return prisma.storeCustomer.create({ data });
}

export async function createStoreCustomersManyInRepo(prisma: PrismaClient, rows: any[]) {
  if (rows.length === 0) return { count: 0 };
  return prisma.storeCustomer.createMany({
    data: rows,
    skipDuplicates: true,
  });
}

export async function updateStoreCustomerByIdInRepo(
  prisma: PrismaClient,
  customerId: string,
  data: any
) {
  return prisma.storeCustomer.update({
    where: { id: customerId },
    data,
  });
}

export async function deleteStoreCustomerByIdInRepo(prisma: PrismaClient, customerId: string) {
  return prisma.storeCustomer.delete({ where: { id: customerId } });
}

export async function deleteStoreCustomersManyInRepo(
  prisma: PrismaClient,
  storeId: string,
  ids: string[]
) {
  return prisma.storeCustomer.deleteMany({
    where: { storeId, id: { in: ids } },
  });
}

export async function updateStoreCustomersManyInRepo(
  prisma: PrismaClient,
  storeId: string,
  ids: string[],
  data: any
) {
  return prisma.storeCustomer.updateMany({
    where: { storeId, id: { in: ids } },
    data,
  });
}

export async function createCustomerEventInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    customerId: string;
    eventType: string;
    title: string;
    details?: string | null;
    occurredAt: Date;
  }
) {
  return prisma.storeCustomerEvent.create({ data });
}

export async function createCustomerEventsManyInRepo(
  prisma: PrismaClient,
  rows: Array<{
    storeId: string;
    customerId: string;
    eventType: string;
    title: string;
    details?: string | null;
    occurredAt: Date;
  }>
) {
  if (rows.length === 0) return { count: 0 };
  return prisma.storeCustomerEvent.createMany({ data: rows });
}

export async function linkConversationCustomerInRepo(
  prisma: PrismaClient,
  conversationId: string,
  customerId: string
) {
  return prisma.chatbotConversation.update({
    where: { id: conversationId },
    data: { customerId },
  });
}

export async function linkConversationCustomersBatchInRepo(
  prisma: PrismaClient,
  links: Array<{ conversationId: string; customerId: string }>
) {
  if (links.length === 0) return;

  if (typeof (prisma as any).$executeRawUnsafe === 'function' && links.length > 3) {
    try {
      const convIds = links.map((l) => l.conversationId);
      const custIds = links.map((l) => l.customerId);
      await prisma.$executeRawUnsafe(
        `
        UPDATE chatbot_conversations AS c
        SET "customerId" = v."customerId", "updatedAt" = NOW()
        FROM (
          SELECT unnest($1::text[]) AS id, unnest($2::text[]) AS "customerId"
        ) AS v
        WHERE c.id = v.id
        `,
        convIds,
        custIds
      );
      return;
    } catch {
      // Fall back to grouped Prisma updates below
    }
  }

  const byCustomer = new Map<string, string[]>();
  for (const l of links) {
    const arr = byCustomer.get(l.customerId) || [];
    arr.push(l.conversationId);
    byCustomer.set(l.customerId, arr);
  }
  const entries = Array.from(byCustomer.entries());
  const CHUNK_SIZE = 15;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    await Promise.all(
      entries.slice(i, i + CHUNK_SIZE).map(([customerId, conversationIds]) =>
        prisma.chatbotConversation.updateMany({
          where: { id: { in: conversationIds } },
          data: { customerId },
        })
      )
    );
  }
}

export async function linkConversationsByPhoneTailInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string,
  convTail: string
) {
  return prisma.chatbotConversation.updateMany({
    where: {
      storeId,
      customerId: null,
      OR: [
        { realPhone: { contains: convTail } },
        { customerPhone: { contains: convTail } },
      ],
    },
    data: { customerId },
  });
}

export async function findLinkedConversationsInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string
) {
  return prisma.chatbotConversation.findMany({
    where: { storeId, customerId },
    select: { id: true },
  });
}

export async function updateLinkedConversationsPatchInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string,
  patch: Record<string, any>
) {
  return prisma.chatbotConversation.updateMany({
    where: { storeId, customerId },
    data: patch,
  });
}

export async function updateBulkConversationsByCustomerIdsInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerIds: string[],
  data: Record<string, any>
) {
  return prisma.chatbotConversation.updateMany({
    where: { storeId, customerId: { in: customerIds } },
    data,
  });
}

export async function findStoreTagsInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.chatbotTag.findMany({
    where: { storeId },
    orderBy: { createdAt: 'asc' },
  });
}

export async function findStoreTagByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  tagId: string
) {
  return prisma.chatbotTag.findFirst({
    where: { id: tagId, storeId },
  });
}

export async function createStoreTagInRepo(
  prisma: PrismaClient,
  storeId: string,
  name: string,
  color: string
) {
  return prisma.chatbotTag.create({
    data: { storeId, name, color },
  });
}

export async function upsertCustomerTagInRepo(
  prisma: PrismaClient,
  customerId: string,
  tagId: string
) {
  return prisma.storeCustomerTag.upsert({
    where: { customerId_tagId: { customerId, tagId } },
    create: { customerId, tagId },
    update: {},
  });
}

export async function createCustomerTagsManyInRepo(
  prisma: PrismaClient,
  pairs: Array<{ customerId: string; tagId: string }>
) {
  return prisma.storeCustomerTag.createMany({
    data: pairs,
    skipDuplicates: true,
  });
}

export async function deleteCustomerTagsByPairInRepo(
  prisma: PrismaClient,
  customerIds: string[],
  tagId: string
) {
  return prisma.storeCustomerTag.deleteMany({
    where: { customerId: { in: customerIds }, tagId },
  });
}

export async function syncConversationTagLinksInRepo(
  prisma: PrismaClient,
  customerId: string,
  storeId: string
) {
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
  if (linkedConvs.length > 0) {
    const convIds = linkedConvs.map((c) => c.id);
    const convTagRows = tagIds.length > 0
      ? convIds.flatMap((conversationId) => tagIds.map((tagId) => ({ conversationId, tagId })))
      : [];
    await prisma.$transaction([
      prisma.chatbotConversationTag.deleteMany({ where: { conversationId: { in: convIds } } }),
      ...(convTagRows.length > 0
        ? [
            prisma.chatbotConversationTag.createMany({
              data: convTagRows,
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);
  }
  return { tagIds, linkedConvIds: linkedConvs.map((c) => c.id) };
}

export async function syncBulkConversationTagLinksInRepo(
  prisma: PrismaClient,
  customerIds: string[],
  storeId: string
): Promise<Array<{ conversationId: string; tagIds: string[] }>> {
  if (customerIds.length === 0) return [];
  const [custTags, linkedConvs] = await Promise.all([
    prisma.storeCustomerTag.findMany({
      where: { customerId: { in: customerIds } },
      select: { customerId: true, tagId: true },
    }),
    prisma.chatbotConversation.findMany({
      where: { storeId, customerId: { in: customerIds } },
      select: { id: true, customerId: true },
    }),
  ]);
  if (linkedConvs.length === 0) return [];

  const tagsByCustId = new Map<string, string[]>();
  for (const ct of custTags) {
    const arr = tagsByCustId.get(ct.customerId) || [];
    arr.push(ct.tagId);
    tagsByCustId.set(ct.customerId, arr);
  }

  const convIds = linkedConvs.map((c) => c.id);
  const convTagRows: Array<{ conversationId: string; tagId: string }> = [];
  const synced: Array<{ conversationId: string; tagIds: string[] }> = [];

  for (const conv of linkedConvs) {
    const tagIds = conv.customerId ? tagsByCustId.get(conv.customerId) || [] : [];
    synced.push({ conversationId: conv.id, tagIds });
    for (const tagId of tagIds) {
      convTagRows.push({ conversationId: conv.id, tagId });
    }
  }

  await prisma.$transaction([
    prisma.chatbotConversationTag.deleteMany({ where: { conversationId: { in: convIds } } }),
    ...(convTagRows.length > 0
      ? [
          prisma.chatbotConversationTag.createMany({
            data: convTagRows,
            skipDuplicates: true,
          }),
        ]
      : []),
  ]);

  return synced;
}

export async function loadEnrichedContactsSnapshotInRepo(prisma: PrismaClient, storeId: string) {
  return Promise.all([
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
      where: { storeId, isTestOrder: false, customerId: { not: null } },
      select: {
        id: true,
        orderNumber: true,
        amount: true,
        currency: true,
        status: true,
        workflowStage: true,
        customerId: true,
        createdAt: true,
        items: {
          select: { name: true, quantity: true, price: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 1500,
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
}

export async function findStoreCustomFieldIdsInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.contactCustomField.findMany({
    where: { storeId },
    select: { id: true },
  });
}

export async function upsertCustomerCustomFieldValueInRepo(
  prisma: PrismaClient,
  customerId: string,
  fieldId: string,
  value: string
) {
  return prisma.storeCustomerFieldValue.upsert({
    where: { customerId_fieldId: { customerId, fieldId } },
    create: { customerId, fieldId, value },
    update: { value },
  });
}

export async function findCustomFieldByKeyInRepo(
  prisma: PrismaClient,
  storeId: string,
  key: string
) {
  return prisma.contactCustomField.findFirst({
    where: { storeId, key },
  });
}

export async function findCustomFieldByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  colId: string
) {
  return prisma.contactCustomField.findFirst({
    where: { id: colId, storeId },
  });
}

export async function countStoreCustomFieldsInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.contactCustomField.count({ where: { storeId } });
}

export async function createCustomFieldInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    key: string;
    label: string;
    fieldType: string;
    isVisible: boolean;
    sortOrder: number;
  }
) {
  return prisma.contactCustomField.create({ data });
}

export async function updateCustomFieldByIdInRepo(
  prisma: PrismaClient,
  colId: string,
  data: Record<string, any>
) {
  return prisma.contactCustomField.update({
    where: { id: colId },
    data,
  });
}

export async function deleteCustomFieldByIdInRepo(prisma: PrismaClient, colId: string) {
  return prisma.contactCustomField.delete({ where: { id: colId } });
}

export async function findSegmentByNameInRepo(
  prisma: PrismaClient,
  storeId: string,
  name: string
) {
  return prisma.contactSegment.findFirst({
    where: { storeId, name },
  });
}

export async function findSegmentByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  segId: string
) {
  return prisma.contactSegment.findFirst({
    where: { id: segId, storeId },
  });
}

export async function deleteSegmentByIdInRepo(prisma: PrismaClient, segId: string) {
  return prisma.contactSegment.delete({ where: { id: segId } });
}

export async function createSegmentWithGroupsInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    name: string;
    groupOperator: 'AND' | 'OR';
    groups: any[];
  }
) {
  return prisma.contactSegment.create({
    data: {
      storeId: params.storeId,
      name: params.name,
      groupOperator: params.groupOperator,
      groups: {
        create: params.groups.map((g: any, gIdx: number) => ({
          sortOrder: gIdx,
          logicOp: g.logicOp === 'OR' ? 'OR' : 'AND',
          conditions: {
            create: (Array.isArray(g.conditions) ? g.conditions : []).map(
              (c: any, cIdx: number) => ({
                fieldKey: String(c.fieldKey || 'name'),
                operator: String(c.operator || 'contains'),
                value: String(c.value ?? ''),
                logicOp: c.logicOp === 'OR' ? 'OR' : 'AND',
                sortOrder: cIdx,
              })
            ),
          },
        })),
      },
    },
    include: {
      groups: {
        orderBy: { sortOrder: 'asc' },
        include: { conditions: { orderBy: { sortOrder: 'asc' } } },
      },
    },
  });
}

export async function searchStoreCustomersInRepo(
  prisma: PrismaClient,
  storeId: string,
  options: {
    search?: string;
    tagName?: string;
    optInStatus?: ContactOptInStatus;
    limit: number;
  }
) {
  const where: any = { storeId };

  if (
    options.optInStatus &&
    ['confirmado', 'sin_confirmar', 'de_baja'].includes(options.optInStatus)
  ) {
    where.optInStatus = options.optInStatus;
  }
  if (options.search && options.search.trim()) {
    const q = options.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q.replace(/\D/g, '') || q } },
      { email: { contains: q, mode: 'insensitive' } },
    ];
  }
  if (options.tagName && options.tagName.trim()) {
    where.tags = {
      some: {
        tag: {
          name: { equals: options.tagName.trim(), mode: 'insensitive' },
        },
      },
    };
  }

  return prisma.storeCustomer.findMany({
    where,
    include: {
      tags: { include: { tag: { select: { id: true, name: true } } } },
    },
    orderBy: [{ ordersCount: 'desc' }, { lastActivityAt: 'desc' }],
    take: options.limit,
  });
}

export async function listTagsAndSegmentsSummaryInRepo(prisma: PrismaClient, storeId: string) {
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
