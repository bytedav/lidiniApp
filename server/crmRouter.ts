import express, { Request, Response } from 'express';
import { PrismaClient, ContactOptInStatus } from '@prisma/client';

export interface CrmRouterDeps {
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
    balance?: any;
  } | null>;
  isStoreOwnerOrAdmin: (auth: any, storeUserId: string) => boolean;
  isStoreAdminSuspended: (store: any) => boolean;
  publishStoreEvent?: (event: any) => void;
}

const KNOWN_DIAL_CODES = ['+593', '+591', '+595', '+598', '+502', '+503', '+504', '+505', '+506', '+507', '+51', '+52', '+54', '+55', '+56', '+57', '+58', '+34', '+1'];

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
      error: 'Escribe el teléfono en formato internacional, con + y código de país (ej: +51987654321).',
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
  const matchedDial = KNOWN_DIAL_CODES.find((code) => e164.startsWith(code)) || `+${digits.slice(0, 2)}`;
  return {
    valid: true,
    digits,
    e164,
    countryCode: matchedDial,
  };
}

function normalizePhoneTail(raw?: string | null): string {
  const digits = String(raw || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-9) : digits;
}

function slugifyFieldKey(label: string): string {
  return String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

const TAG_PALETTE = ['#164e43', '#0f766e', '#0369a1', '#b45309', '#be123c', '#334155'];

export function createCrmRouter(deps: CrmRouterDeps) {
  const {
    prisma,
    getVerifiedAuth,
    getCachedStoreSummary,
    isStoreOwnerOrAdmin,
    isStoreAdminSuspended,
    publishStoreEvent,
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

  async function ensureUnlinkedConversationsSynced(storeId: string) {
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

  async function resolveOrCreateTagsByNames(storeId: string, names: string[]): Promise<string[]> {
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
            color: TAG_PALETTE[colorCursor % TAG_PALETTE.length],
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

  async function syncCustomerTagsToConversations(customerId: string, storeId: string) {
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

  async function buildEnrichedContactPayload(storeId: string) {
    await ensureUnlinkedConversationsSynced(storeId);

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

    // Group orders by customerId and phone tail for accurate per-contact stats & favorite products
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

      const effectiveOrdersCount = validOrders.length > 0 ? validOrders.length : Number(c.ordersCount || 0);
      const effectiveTotalSpent =
        validOrders.length > 0
          ? validOrders.reduce((sum, o) => sum + Number(o.amount || 0), 0)
          : Number(c.totalSpent || 0);
      const avgTicket =
        effectiveOrdersCount > 0 ? Number((effectiveTotalSpent / effectiveOrdersCount).toFixed(2)) : 0;
      const effectiveLastOrderAt =
        validOrders[0]?.createdAt?.toISOString() ||
        (c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : null);

      // Compute favorite products across valid orders
      const prodCountMap = new Map<string, number>();
      for (const o of validOrders) {
        for (const it of o.items || []) {
          const pname = String(it.name || '').trim();
          if (!pname) continue;
          prodCountMap.set(pname, (prodCountMap.get(pname) || 0) + Math.max(1, Number(it.quantity || 1)));
        }
      }
      const favoriteProducts = Array.from(prodCountMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ name, count }));

      // Compute repurchase prediction if customer has >=2 orders with measurable cadence or explicit repurchaseCycleDays
      let nextRepurchaseAt: string | null = c.nextRepurchaseAt
        ? new Date(c.nextRepurchaseAt).toISOString()
        : null;
      let repurchaseCycleDays = c.repurchaseCycleDays ?? null;
      if (!nextRepurchaseAt && validOrders.length >= 2 && effectiveLastOrderAt) {
        const newestMs = new Date(validOrders[0].createdAt).getTime();
        const oldestMs = new Date(validOrders[validOrders.length - 1].createdAt).getTime();
        const avgGapDays = Math.round((newestMs - oldestMs) / (1000 * 60 * 60 * 24) / (validOrders.length - 1));
        if (avgGapDays >= 1) {
          repurchaseCycleDays = avgGapDays;
          nextRepurchaseAt = new Date(newestMs + avgGapDays * 86400_000).toISOString();
        }
      } else if (!nextRepurchaseAt && repurchaseCycleDays && repurchaseCycleDays > 0 && effectiveLastOrderAt) {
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

  // GET /api/contacts
  router.get('/', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res);
      if (!ctx) return;
      const payload = await buildEnrichedContactPayload(ctx.store.id);
      return res.json({ success: true, ...payload });
    } catch (err: any) {
      console.error('Error in GET /api/contacts:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error cargando contactos' });
    }
  });

  // POST /api/contacts
  router.post('/', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const { phone, name, email, tags, country, language, optInStatus, optInSource } = req.body || {};

      const parsedPhone = parseInternationalPhone(phone);
      if (!parsedPhone.valid) {
        return res.status(400).json({ success: false, error: parsedPhone.error });
      }

      const existing = await prisma.storeCustomer.findFirst({
        where: {
          storeId: ctx.store.id,
          OR: [{ phone: parsedPhone.digits }, { phone: parsedPhone.e164 }],
        },
      });
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'Ya existe un contacto registrado con este número de teléfono.',
        });
      }

      const tagNames = Array.isArray(tags)
        ? tags
        : typeof tags === 'string'
          ? tags.split(/[|,]/g).map((s) => s.trim())
          : [];
      const tagIds = await resolveOrCreateTagsByNames(ctx.store.id, tagNames);

      const nextOptIn: ContactOptInStatus =
        optInStatus === 'confirmado' || optInStatus === 'de_baja' ? optInStatus : 'sin_confirmar';
      const now = new Date();

      const created = await prisma.storeCustomer.create({
        data: {
          storeId: ctx.store.id,
          name: String(name || '').trim(),
          phone: parsedPhone.digits,
          countryCode: parsedPhone.countryCode,
          email: email ? String(email).trim() : null,
          country: country ? String(country).trim() : null,
          language: language ? String(language).trim() : null,
          channel: 'whatsapp',
          optInStatus: nextOptIn,
          optInSource: nextOptIn === 'confirmado' ? String(optInSource || 'formulario') : null,
          optInAt: nextOptIn === 'confirmado' ? now : null,
          lastActivityAt: now,
        },
      });

      if (tagIds.length > 0) {
        await prisma.storeCustomerTag.createMany({
          data: tagIds.map((tagId) => ({ customerId: created.id, tagId })),
          skipDuplicates: true,
        });
      }

      await prisma.storeCustomerEvent.create({
        data: {
          storeId: ctx.store.id,
          customerId: created.id,
          eventType: 'contacto_creado',
          title: 'Contacto creado',
          occurredAt: now,
        },
      });

      // Link existing conversation if any matches phone
      const convTail = normalizePhoneTail(parsedPhone.digits);
      if (convTail) {
        await prisma.chatbotConversation
          .updateMany({
            where: {
              storeId: ctx.store.id,
              customerId: null,
              OR: [
                { realPhone: { contains: convTail } },
                { customerPhone: { contains: convTail } },
              ],
            },
            data: { customerId: created.id },
          })
          .catch(() => {});
        await syncCustomerTagsToConversations(created.id, ctx.store.id);
      }

      return res.status(201).json({ success: true, customerId: created.id });
    } catch (err: any) {
      console.error('Error in POST /api/contacts:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error creando contacto' });
    }
  });

  // POST /api/contacts/import
  router.post('/import', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        return res.status(400).json({ success: false, error: 'No hay filas válidas para importar.' });
      }
      if (rows.length > 1000) {
        return res.status(400).json({ success: false, error: 'Máximo 1000 contactos por importación.' });
      }

      let imported = 0;
      let updated = 0;
      const errors: Array<{ row: number; phone: string; error: string }> = [];

      const existingCustomers = await prisma.storeCustomer.findMany({
        where: { storeId: ctx.store.id },
        select: { id: true, phone: true, name: true, email: true, country: true, language: true },
      });
      const phoneMap = new Map<string, (typeof existingCustomers)[number]>();
      for (const c of existingCustomers) {
        const d = String(c.phone || '').replace(/\D/g, '');
        if (d) phoneMap.set(d, c);
      }

      const now = new Date();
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

        const cleanName = String(r.name || r.nombre || '').trim();
        const cleanEmail = String(r.email || r.correo || '').trim() || null;
        const cleanCountry = String(r.country || r.pais || '').trim() || null;
        const cleanLang = String(r.language || r.idioma || '').trim() || null;
        const rawTags = String(r.tags || r.etiquetas || '');
        const tagIds = await resolveOrCreateTagsByNames(
          ctx.store.id,
          rawTags
            .split(/[|,]/g)
            .map((s) => s.trim())
            .filter(Boolean)
        );

        const match = phoneMap.get(parsed.digits);
        let custId = '';
        if (match) {
          await prisma.storeCustomer.update({
            where: { id: match.id },
            data: {
              ...(cleanName && !match.name ? { name: cleanName } : {}),
              ...(cleanEmail && !match.email ? { email: cleanEmail } : {}),
              ...(cleanCountry && !match.country ? { country: cleanCountry } : {}),
              ...(cleanLang && !match.language ? { language: cleanLang } : {}),
            },
          });
          custId = match.id;
          updated += 1;
        } else {
          const created = await prisma.storeCustomer.create({
            data: {
              storeId: ctx.store.id,
              name: cleanName,
              phone: parsed.digits,
              countryCode: parsed.countryCode,
              email: cleanEmail,
              country: cleanCountry,
              language: cleanLang,
              optInStatus: 'sin_confirmar',
              lastActivityAt: now,
            },
          });
          custId = created.id;
          phoneMap.set(parsed.digits, {
            id: custId,
            phone: parsed.digits,
            name: cleanName,
            email: cleanEmail,
            country: cleanCountry,
            language: cleanLang,
          });
          await prisma.storeCustomerEvent
            .create({
              data: {
                storeId: ctx.store.id,
                customerId: custId,
                eventType: 'contacto_creado',
                title: 'Contacto creado',
                details: 'Importación CSV',
                occurredAt: now,
              },
            })
            .catch(() => {});
          imported += 1;
        }

        if (tagIds.length > 0 && custId) {
          await prisma.storeCustomerTag.createMany({
            data: tagIds.map((tagId) => ({ customerId: custId, tagId })),
            skipDuplicates: true,
          });
        }
      }

      return res.json({ success: true, imported, updated, skipped: errors.length, errors });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/import:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error importando contactos' });
    }
  });

  // PATCH /api/contacts/:id
  router.patch('/:id', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      const body = req.body || {};
      const data: any = {};
      const convPatch: any = {};
      const now = new Date();

      if ('name' in body) {
        data.name = String(body.name || '').trim().slice(0, 120);
        convPatch.customerName = data.name || null;
      }
      if ('email' in body) {
        data.email = body.email ? String(body.email).trim().slice(0, 160) : null;
        convPatch.contactEmail = data.email;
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
        if (nextStatus === 'confirmado' || nextStatus === 'de_baja' || nextStatus === 'sin_confirmar') {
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

      if (Object.keys(data).length > 0) {
        await prisma.storeCustomer.update({
          where: { id: cust.id },
          data,
        });
      }

      if (statusEvent) {
        await prisma.storeCustomerEvent
          .create({
            data: {
              storeId: ctx.store.id,
              customerId: cust.id,
              eventType: statusEvent.eventType,
              title: statusEvent.title,
              details: statusEvent.details || null,
              occurredAt: now,
            },
          })
          .catch(() => {});
      }

      // Custom field values map: { [fieldId]: value }
      if (body.fieldValues && typeof body.fieldValues === 'object') {
        const storeFields = await prisma.contactCustomField.findMany({
          where: { storeId: ctx.store.id },
          select: { id: true },
        });
        const validFieldIds = new Set(storeFields.map((f) => f.id));
        for (const [fieldId, val] of Object.entries(body.fieldValues)) {
          if (!validFieldIds.has(fieldId)) continue;
          const cleanVal = String(val ?? '').trim().slice(0, 500);
          await prisma.storeCustomerFieldValue.upsert({
            where: { customerId_fieldId: { customerId: cust.id, fieldId } },
            create: { customerId: cust.id, fieldId, value: cleanVal },
            update: { value: cleanVal },
          });
        }
      }

      // Mirror updates onto linked conversations
      if (Object.keys(convPatch).length > 0) {
        const linkedConvs = await prisma.chatbotConversation.findMany({
          where: { storeId: ctx.store.id, customerId: cust.id },
          select: { id: true },
        });
        if (linkedConvs.length > 0) {
          await prisma.chatbotConversation.updateMany({
            where: { storeId: ctx.store.id, customerId: cust.id },
            data: convPatch,
          });
          for (const lc of linkedConvs) {
            publishStoreEvent?.({
              type: 'conversation:updated',
              storeId: ctx.store.id,
              conversationId: lc.id,
              patch: convPatch,
            });
          }
        }
      }

      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in PATCH /api/contacts/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando contacto' });
    }
  });

  // DELETE /api/contacts/:id
  router.delete('/:id', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
        select: { id: true },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      await prisma.storeCustomer.delete({ where: { id: cust.id } });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/:id:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error eliminando contacto' });
    }
  });

  // POST /api/contacts/bulk
  router.post('/bulk', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const { customerIds, action, tagName, tagId } = req.body || {};
      const ids: string[] = Array.isArray(customerIds)
        ? customerIds.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      if (ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Selecciona al menos un contacto.' });
      }

      const owned = await prisma.storeCustomer.findMany({
        where: { storeId: ctx.store.id, id: { in: ids } },
        select: { id: true },
      });
      const validIds = owned.map((c) => c.id);
      if (validIds.length === 0) {
        return res.status(404).json({ success: false, error: 'No se encontraron contactos válidos.' });
      }

      const now = new Date();
      if (action === 'delete') {
        await prisma.storeCustomer.deleteMany({
          where: { storeId: ctx.store.id, id: { in: validIds } },
        });
      } else if (action === 'grant_optin') {
        await prisma.storeCustomer.updateMany({
          where: { storeId: ctx.store.id, id: { in: validIds } },
          data: { optInStatus: 'confirmado', optInSource: 'formulario', optInAt: now },
        });
        await prisma.chatbotConversation.updateMany({
          where: { storeId: ctx.store.id, customerId: { in: validIds } },
          data: { unsubscribed: false, contactPermission: true },
        });
      } else if (action === 'unsubscribe') {
        await prisma.storeCustomer.updateMany({
          where: { storeId: ctx.store.id, id: { in: validIds } },
          data: { optInStatus: 'de_baja' },
        });
        await prisma.chatbotConversation.updateMany({
          where: { storeId: ctx.store.id, customerId: { in: validIds } },
          data: { unsubscribed: true, contactPermission: false },
        });
      } else if (action === 'add_tag') {
        let resolvedTagId = tagId ? String(tagId).trim() : '';
        if (!resolvedTagId && tagName) {
          const [createdId] = await resolveOrCreateTagsByNames(ctx.store.id, [String(tagName)]);
          resolvedTagId = createdId || '';
        }
        if (!resolvedTagId) {
          return res.status(400).json({ success: false, error: 'Etiqueta requerida.' });
        }
        await prisma.storeCustomerTag.createMany({
          data: validIds.map((customerId) => ({ customerId, tagId: resolvedTagId })),
          skipDuplicates: true,
        });
        await Promise.all(validIds.map((cid) => syncCustomerTagsToConversations(cid, ctx.store.id)));
      } else if (action === 'remove_tag' && tagId) {
        await prisma.storeCustomerTag.deleteMany({
          where: { customerId: { in: validIds }, tagId: String(tagId) },
        });
        await Promise.all(validIds.map((cid) => syncCustomerTagsToConversations(cid, ctx.store.id)));
      }

      return res.json({ success: true, affected: validIds.length });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/bulk:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error en acción masiva' });
    }
  });

  // POST /api/contacts/:id/tags
  router.post('/:id/tags', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
        select: { id: true },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      let targetTagId = req.body?.tagId ? String(req.body.tagId).trim() : '';
      const label = req.body?.label ? String(req.body.label).trim() : '';
      if (!targetTagId && label) {
        const [tid] = await resolveOrCreateTagsByNames(ctx.store.id, [label]);
        targetTagId = tid || '';
      }
      if (!targetTagId) {
        return res.status(400).json({ success: false, error: 'Falta etiqueta' });
      }

      const validTag = await prisma.chatbotTag.findFirst({
        where: { id: targetTagId, storeId: ctx.store.id },
      });
      if (!validTag) {
        return res.status(404).json({ success: false, error: 'Etiqueta no encontrada' });
      }

      await prisma.storeCustomerTag.upsert({
        where: { customerId_tagId: { customerId: cust.id, tagId: validTag.id } },
        create: { customerId: cust.id, tagId: validTag.id },
        update: {},
      });

      await syncCustomerTagsToConversations(cust.id, ctx.store.id);
      return res.json({
        success: true,
        tag: { id: validTag.id, storeId: validTag.storeId, name: validTag.name, color: validTag.color },
      });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/:id/tags:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error agregando etiqueta' });
    }
  });

  // DELETE /api/contacts/:id/tags/:tagId
  router.delete('/:id/tags/:tagId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const cust = await prisma.storeCustomer.findFirst({
        where: { id: req.params.id, storeId: ctx.store.id },
        select: { id: true },
      });
      if (!cust) {
        return res.status(404).json({ success: false, error: 'Contacto no encontrado' });
      }

      await prisma.storeCustomerTag.deleteMany({
        where: { customerId: cust.id, tagId: req.params.tagId },
      });
      await syncCustomerTagsToConversations(cust.id, ctx.store.id);
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/:id/tags/:tagId:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error quitando etiqueta' });
    }
  });

  // POST /api/contacts/columns
  router.post('/columns', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const label = String(req.body?.label || '').trim().slice(0, 60);
      const fieldType = ['text', 'number', 'date'].includes(req.body?.fieldType)
        ? req.body.fieldType
        : 'text';
      if (!label) {
        return res.status(400).json({ success: false, error: 'Ingresa un nombre para la columna.' });
      }
      const key = slugifyFieldKey(label) || `campo_${Date.now()}`;
      const existing = await prisma.contactCustomField.findFirst({
        where: { storeId: ctx.store.id, key },
      });
      if (existing) {
        return res.status(409).json({ success: false, error: 'Ya existe una columna con ese nombre.' });
      }

      const maxOrder = await prisma.contactCustomField.count({ where: { storeId: ctx.store.id } });
      const created = await prisma.contactCustomField.create({
        data: {
          storeId: ctx.store.id,
          key,
          label,
          fieldType,
          isVisible: true,
          sortOrder: maxOrder,
        },
      });
      return res.status(201).json({ success: true, column: created });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/columns:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error creando columna' });
    }
  });

  // PATCH /api/contacts/columns/:colId
  router.patch('/columns/:colId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const col = await prisma.contactCustomField.findFirst({
        where: { id: req.params.colId, storeId: ctx.store.id },
      });
      if (!col) {
        return res.status(404).json({ success: false, error: 'Columna no encontrada' });
      }

      const data: any = {};
      if ('label' in (req.body || {})) {
        const lbl = String(req.body.label || '').trim().slice(0, 60);
        if (lbl) data.label = lbl;
      }
      if ('isVisible' in (req.body || {})) {
        data.isVisible = Boolean(req.body.isVisible);
      }
      if ('sortOrder' in (req.body || {})) {
        data.sortOrder = Number(req.body.sortOrder || 0);
      }

      const updated = await prisma.contactCustomField.update({
        where: { id: col.id },
        data,
      });
      return res.json({ success: true, column: updated });
    } catch (err: any) {
      console.error('Error in PATCH /api/contacts/columns/:colId:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error actualizando columna' });
    }
  });

  // DELETE /api/contacts/columns/:colId
  router.delete('/columns/:colId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const col = await prisma.contactCustomField.findFirst({
        where: { id: req.params.colId, storeId: ctx.store.id },
      });
      if (!col) {
        return res.status(404).json({ success: false, error: 'Columna no encontrada' });
      }
      await prisma.contactCustomField.delete({ where: { id: col.id } });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/columns/:colId:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error eliminando columna' });
    }
  });

  // POST /api/contacts/segments
  router.post('/segments', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;
      const name = String(req.body?.name || '').trim().slice(0, 80);
      const groupOperator = req.body?.groupOperator === 'OR' ? 'OR' : 'AND';
      const groups = Array.isArray(req.body?.groups) ? req.body.groups : [];
      if (!name) {
        return res.status(400).json({ success: false, error: 'Ingresa el nombre del segmento.' });
      }
      if (groups.length === 0) {
        return res.status(400).json({ success: false, error: 'Agrega al menos una condición.' });
      }

      const existing = await prisma.contactSegment.findFirst({
        where: { storeId: ctx.store.id, name },
      });
      if (existing) {
        await prisma.contactSegment.delete({ where: { id: existing.id } });
      }

      const created = await prisma.contactSegment.create({
        data: {
          storeId: ctx.store.id,
          name,
          groupOperator,
          groups: {
            create: groups.map((g: any, gIdx: number) => ({
              sortOrder: gIdx,
              logicOp: g.logicOp === 'OR' ? 'OR' : 'AND',
              conditions: {
                create: (Array.isArray(g.conditions) ? g.conditions : []).map((c: any, cIdx: number) => ({
                  fieldKey: String(c.fieldKey || 'name'),
                  operator: String(c.operator || 'contains'),
                  value: String(c.value ?? ''),
                  logicOp: c.logicOp === 'OR' ? 'OR' : 'AND',
                  sortOrder: cIdx,
                })),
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

      return res.status(201).json({ success: true, segment: created });
    } catch (err: any) {
      console.error('Error in POST /api/contacts/segments:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error guardando segmento' });
    }
  });

  // DELETE /api/contacts/segments/:segId
  router.delete('/segments/:segId', async (req, res) => {
    try {
      const ctx = await resolveStoreAndAuth(req, res, { checkSuspension: true });
      if (!ctx) return;

      const seg = await prisma.contactSegment.findFirst({
        where: { id: req.params.segId, storeId: ctx.store.id },
      });
      if (!seg) {
        return res.status(404).json({ success: false, error: 'Segmento no encontrado' });
      }
      await prisma.contactSegment.delete({ where: { id: seg.id } });
      return res.json({ success: true });
    } catch (err: any) {
      console.error('Error in DELETE /api/contacts/segments/:segId:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error eliminando segmento' });
    }
  });

  return router;
}
