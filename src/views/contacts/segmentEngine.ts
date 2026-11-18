import {
  ContactCustomFieldDTO,
  ContactFilterCondition,
  ContactFilterGroup,
  ContactLogicOp,
  ContactSegmentDTO,
  CrmContact,
} from '../../types';

export type BuiltInSegmentId =
  | 'todos'
  | 'tus_mejores_clientes'
  | 'vence_ciclo'
  | 'aun_no_compran'
  | 'clientes_nuevos'
  | 'los_que_no_vuelven'
  | 'compraron_una_vez_reciente'
  | 'recurrentes'
  | 'vip';

export interface BuiltInSegmentDef {
  id: BuiltInSegmentId;
  label: string;
  isCampaignHighlight?: boolean;
}

export const BUILTIN_SEGMENTS: BuiltInSegmentDef[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'tus_mejores_clientes', label: 'Tus mejores clientes', isCampaignHighlight: true },
  { id: 'vence_ciclo', label: 'Vence ciclo' },
  { id: 'aun_no_compran', label: 'Aún no compran' },
  { id: 'clientes_nuevos', label: 'Clientes nuevos' },
  { id: 'los_que_no_vuelven', label: 'Los que no vuelven', isCampaignHighlight: true },
  { id: 'compraron_una_vez_reciente', label: 'Compraron una vez hace poco', isCampaignHighlight: true },
  { id: 'recurrentes', label: 'Recurrentes' },
  { id: 'vip', label: 'VIP' },
];

export interface FilterOperatorDef {
  value: string;
  label: string;
  requiresValue: boolean;
  inputType?: 'text' | 'number' | 'days' | 'optin' | 'tag';
}

export interface FilterFieldDef {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'date' | 'optin' | 'tag' | 'repurchase';
  operators: FilterOperatorDef[];
}

const TEXT_OPERATORS: FilterOperatorDef[] = [
  { value: 'contains', label: 'contiene', requiresValue: true, inputType: 'text' },
  { value: 'not_contains', label: 'no contiene', requiresValue: true, inputType: 'text' },
  { value: 'equals', label: 'es igual a', requiresValue: true, inputType: 'text' },
  { value: 'has_value', label: 'tiene valor', requiresValue: false },
  { value: 'empty', label: 'no tiene valor', requiresValue: false },
];

const EMAIL_OPERATORS: FilterOperatorDef[] = [
  { value: 'contains', label: 'contiene', requiresValue: true, inputType: 'text' },
  { value: 'has_value', label: 'tiene valor', requiresValue: false },
  { value: 'not_contains', label: 'no contiene', requiresValue: true, inputType: 'text' },
  { value: 'empty', label: 'no tiene valor', requiresValue: false },
];

const TAG_OPERATORS: FilterOperatorDef[] = [
  { value: 'contains', label: 'contiene', requiresValue: true, inputType: 'tag' },
  { value: 'not_contains', label: 'no contiene', requiresValue: true, inputType: 'tag' },
  { value: 'has_value', label: 'tiene valor', requiresValue: false },
  { value: 'empty', label: 'no tiene valor', requiresValue: false },
];

const NUMBER_OPERATORS: FilterOperatorDef[] = [
  { value: 'gte', label: '≥', requiresValue: true, inputType: 'number' },
  { value: 'lte', label: '≤', requiresValue: true, inputType: 'number' },
  { value: 'eq', label: '=', requiresValue: true, inputType: 'number' },
  { value: 'gt', label: '>', requiresValue: true, inputType: 'number' },
  { value: 'lt', label: '<', requiresValue: true, inputType: 'number' },
];

const DATE_OPERATORS: FilterOperatorDef[] = [
  { value: 'last_n_days', label: 'últimos N días', requiresValue: true, inputType: 'days' },
  { value: 'older_than_days', label: 'hace más de N días', requiresValue: true, inputType: 'days' },
  { value: 'has_value', label: 'tiene valor', requiresValue: false },
  { value: 'empty', label: 'no tiene valor', requiresValue: false },
];

const REPURCHASE_OPERATORS: FilterOperatorDef[] = [
  { value: 'next_n_days', label: 'próximos N días', requiresValue: true, inputType: 'days' },
  { value: 'has_value', label: 'tiene valor', requiresValue: false },
  { value: 'empty', label: 'no tiene valor', requiresValue: false },
];

const OPTIN_OPERATORS: FilterOperatorDef[] = [
  { value: 'is', label: 'es', requiresValue: true, inputType: 'optin' },
  { value: 'is_not', label: 'no es', requiresValue: true, inputType: 'optin' },
];

export const BASE_FILTER_FIELDS: FilterFieldDef[] = [
  { key: 'name', label: 'Nombre', kind: 'text', operators: TEXT_OPERATORS },
  { key: 'email', label: 'Email', kind: 'text', operators: EMAIL_OPERATORS },
  { key: 'tag', label: 'Etiqueta', kind: 'tag', operators: TAG_OPERATORS },
  { key: 'ordersCount', label: 'Número de compras', kind: 'number', operators: NUMBER_OPERATORS },
  { key: 'avgTicket', label: 'Ticket promedio', kind: 'number', operators: NUMBER_OPERATORS },
  { key: 'lastOrderAt', label: 'Última compra', kind: 'date', operators: DATE_OPERATORS },
  { key: 'optInStatus', label: 'Permiso', kind: 'optin', operators: OPTIN_OPERATORS },
  { key: 'optInSource', label: 'Origen del permiso', kind: 'text', operators: TEXT_OPERATORS },
  { key: 'country', label: 'País', kind: 'text', operators: TEXT_OPERATORS },
  { key: 'language', label: 'Idioma', kind: 'text', operators: TEXT_OPERATORS },
  { key: 'lastActivityAt', label: 'Actividad', kind: 'date', operators: DATE_OPERATORS },
  { key: 'nextRepurchaseAt', label: 'Recompra prevista', kind: 'repurchase', operators: REPURCHASE_OPERATORS },
];

export function getAllFilterFields(customFields: ContactCustomFieldDTO[]): FilterFieldDef[] {
  const customDefs: FilterFieldDef[] = customFields.map((col) => ({
    key: `custom:${col.id}`,
    label: col.label,
    kind: col.fieldType === 'number' ? 'number' : col.fieldType === 'date' ? 'date' : 'text',
    operators:
      col.fieldType === 'number'
        ? NUMBER_OPERATORS
        : col.fieldType === 'date'
          ? DATE_OPERATORS
          : TEXT_OPERATORS,
  }));
  return [...BASE_FILTER_FIELDS, ...customDefs];
}

export function getFieldDef(
  fieldKey: string,
  customFields: ContactCustomFieldDTO[]
): FilterFieldDef {
  const all = getAllFilterFields(customFields);
  return all.find((f) => f.key === fieldKey) || BASE_FILTER_FIELDS[0];
}

export function getOperatorDef(
  fieldKey: string,
  operatorValue: string,
  customFields: ContactCustomFieldDTO[]
): FilterOperatorDef {
  const field = getFieldDef(fieldKey, customFields);
  return field.operators.find((op) => op.value === operatorValue) || field.operators[0];
}

export function hasIncompleteConditions(
  groups: ContactFilterGroup[],
  customFields: ContactCustomFieldDTO[]
): boolean {
  if (groups.length === 0) return true;
  for (const g of groups) {
    if (!g.conditions || g.conditions.length === 0) return true;
    for (const c of g.conditions) {
      const opDef = getOperatorDef(c.fieldKey, c.operator, customFields);
      if (opDef.requiresValue && !String(c.value || '').trim()) {
        return true;
      }
    }
  }
  return false;
}

export function createEmptyCondition(defaultFieldKey = 'tag'): ContactFilterCondition {
  const id = `cond_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const field = BASE_FILTER_FIELDS.find((f) => f.key === defaultFieldKey) || BASE_FILTER_FIELDS[0];
  return {
    id,
    fieldKey: field.key,
    operator: field.operators[0].value,
    value: '',
    logicOp: 'AND',
  };
}

export function createEmptyGroup(defaultFieldKey = 'tag'): ContactFilterGroup {
  return {
    id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    logicOp: 'AND',
    conditions: [createEmptyCondition(defaultFieldKey)],
  };
}

export function evaluateSingleCondition(
  contact: CrmContact,
  cond: ContactFilterCondition
): boolean {
  const op = cond.operator;
  const valRaw = String(cond.value || '').trim();
  const valLower = valRaw.toLowerCase();

  if (cond.fieldKey === 'tag') {
    const tagNames = (contact.tags || []).map((t) => t.name.toLowerCase());
    if (op === 'has_value') return tagNames.length > 0;
    if (op === 'empty') return tagNames.length === 0;
    if (!valLower) return true;
    if (op === 'contains') return tagNames.some((n) => n.includes(valLower));
    if (op === 'not_contains') return !tagNames.some((n) => n.includes(valLower));
    return true;
  }

  if (cond.fieldKey === 'optInStatus') {
    const status = contact.optInStatus || 'sin_confirmar';
    if (op === 'is') return status === valRaw;
    if (op === 'is_not') return status !== valRaw;
    return true;
  }

  if (cond.fieldKey === 'ordersCount' || cond.fieldKey === 'avgTicket') {
    const actual = Number(contact[cond.fieldKey] || 0);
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
    const rawDate = contact[cond.fieldKey];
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
    const rawDate = contact.nextRepurchaseAt;
    const hasVal = Boolean(rawDate);
    if (op === 'has_value') return hasVal;
    if (op === 'empty') return !hasVal;
    if (!rawDate) return false;
    const ms = new Date(rawDate).getTime();
    if (Number.isNaN(ms)) return false;
    const days = Math.max(0, Number(valRaw || 0));
    const now = Date.now();
    if (op === 'next_n_days') return ms <= now + days * 86_400_000;
    return true;
  }

  // Custom column value or standard text field
  let rawText = '';
  if (cond.fieldKey.startsWith('custom:')) {
    const fieldId = cond.fieldKey.slice('custom:'.length);
    rawText = String(contact.fieldValues?.[fieldId] ?? '').trim();
    // Numeric custom check if operator is numeric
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
    rawText = String((contact as any)[cond.fieldKey] ?? '').trim();
  }

  if (op === 'has_value') return rawText.length > 0;
  if (op === 'empty') return rawText.length === 0;
  const actualLower = rawText.toLowerCase();
  if (op === 'contains') return actualLower.includes(valLower);
  if (op === 'not_contains') return !actualLower.includes(valLower);
  if (op === 'equals') return actualLower === valLower;
  return true;
}

export function evaluateFilterGroups(
  contact: CrmContact,
  groups: ContactFilterGroup[],
  groupOperator: ContactLogicOp = 'AND'
): boolean {
  if (!groups || groups.length === 0) return true;

  const groupResults = groups.map((g) => {
    if (!g.conditions || g.conditions.length === 0) return true;
    let acc = evaluateSingleCondition(contact, g.conditions[0]);
    for (let i = 1; i < g.conditions.length; i += 1) {
      const cond = g.conditions[i];
      const res = evaluateSingleCondition(contact, cond);
      if (cond.logicOp === 'OR') {
        acc = acc || res;
      } else {
        acc = acc && res;
      }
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

export function matchesBuiltInSegment(
  contact: CrmContact,
  segmentId: BuiltInSegmentId
): boolean {
  const now = Date.now();
  const ordersCount = Number(contact.ordersCount || 0);
  const totalSpent = Number(contact.totalSpent || 0);
  const lastOrderMs = contact.lastOrderAt ? new Date(contact.lastOrderAt).getTime() : NaN;
  const createdMs = contact.createdAt ? new Date(contact.createdAt).getTime() : NaN;
  const nextRepurchaseMs = contact.nextRepurchaseAt
    ? new Date(contact.nextRepurchaseAt).getTime()
    : NaN;
  const hasVipTag = (contact.tags || []).some((t) => t.name.trim().toLowerCase() === 'vip');

  switch (segmentId) {
    case 'todos':
      return true;
    case 'tus_mejores_clientes':
      return ordersCount >= 3 || totalSpent >= 300;
    case 'vence_ciclo':
      return (
        ordersCount >= 2 &&
        Number.isFinite(nextRepurchaseMs) &&
        nextRepurchaseMs <= now + 7 * 86_400_000
      );
    case 'aun_no_compran':
      return ordersCount === 0;
    case 'clientes_nuevos':
      return (
        (Number.isFinite(createdMs) && createdMs >= now - 30 * 86_400_000) ||
        (ordersCount === 1 && Number.isFinite(lastOrderMs) && lastOrderMs >= now - 30 * 86_400_000)
      );
    case 'los_que_no_vuelven':
      return ordersCount >= 1 && Number.isFinite(lastOrderMs) && lastOrderMs < now - 60 * 86_400_000;
    case 'compraron_una_vez_reciente':
      return ordersCount === 1 && Number.isFinite(lastOrderMs) && lastOrderMs >= now - 30 * 86_400_000;
    case 'recurrentes':
      return ordersCount >= 2;
    case 'vip':
      return hasVipTag || ordersCount >= 5 || totalSpent >= 500;
    default:
      return true;
  }
}

export function filterContactsBySegment(
  contacts: CrmContact[],
  segmentId: string,
  customSegments: ContactSegmentDTO[]
): CrmContact[] {
  if (!segmentId || segmentId === 'todos') return contacts;
  const builtIn = BUILTIN_SEGMENTS.find((s) => s.id === segmentId);
  if (builtIn) {
    return contacts.filter((c) => matchesBuiltInSegment(c, builtIn.id));
  }
  const custom = customSegments.find((s) => s.id === segmentId);
  if (custom) {
    return contacts.filter((c) => evaluateFilterGroups(c, custom.groups, custom.groupOperator));
  }
  return contacts;
}

export function inferContactSegmentLabel(
  contact: CrmContact
): { id: BuiltInSegmentId; label: string } {
  if (matchesBuiltInSegment(contact, 'vip')) {
    return { id: 'vip', label: 'VIP' };
  }
  if (matchesBuiltInSegment(contact, 'tus_mejores_clientes')) {
    return { id: 'tus_mejores_clientes', label: 'Tus mejores clientes' };
  }
  if (matchesBuiltInSegment(contact, 'recurrentes')) {
    return { id: 'recurrentes', label: 'Recurrentes' };
  }
  if (matchesBuiltInSegment(contact, 'compraron_una_vez_reciente')) {
    return { id: 'compraron_una_vez_reciente', label: 'Compraron una vez hace poco' };
  }
  if (matchesBuiltInSegment(contact, 'los_que_no_vuelven')) {
    return { id: 'los_que_no_vuelven', label: 'Los que no vuelven' };
  }
  if (matchesBuiltInSegment(contact, 'aun_no_compran')) {
    return { id: 'aun_no_compran', label: 'Aún no compra' };
  }
  return { id: 'todos', label: 'Cliente' };
}

export function countWhatsappReachable(contacts: CrmContact[]): number {
  return contacts.filter((c) => {
    const digits = String(c.phone || '').replace(/\D/g, '');
    return c.optInStatus === 'confirmado' && digits.length >= 8;
  }).length;
}
