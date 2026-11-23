import {
  ContactCustomFieldDTO,
  ContactFilterGroup,
  ContactLogicOp,
  ContactOptInStatus,
  ContactsBootstrapPayload,
  ContactSegmentDTO,
  ContactTagDTO,
  CrmContact,
} from '../types';
import { fetchWithAuthRetry } from './storeService';

export interface ParsedCsvContactRow {
  rowNumber: number;
  phone: string;
  name: string;
  email: string;
  country: string;
  language: string;
  tags: string;
  valid: boolean;
  error?: string;
}

export function validateInternationalPhone(rawInput: string): {
  valid: boolean;
  e164: string;
  digits: string;
  error?: string;
} {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      e164: '',
      digits: '',
      error: 'Escribe el teléfono en formato internacional, con + y código de país: +51987654321.',
    };
  }
  if (!trimmed.startsWith('+')) {
    return {
      valid: false,
      e164: '',
      digits: '',
      error: 'Escribe el teléfono en formato internacional, con + y código de país: +51987654321.',
    };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) {
    return {
      valid: false,
      e164: `+${digits}`,
      digits,
      error: 'El teléfono debe tener entre 8 y 15 dígitos después del signo +.',
    };
  }
  return {
    valid: true,
    e164: `+${digits}`,
    digits,
  };
}

export function formatContactPhoneDisplay(rawPhone?: string | null): string {
  const raw = String(rawPhone || '').trim();
  if (!raw) return '—';
  return raw;
}

export function formatShortDateEs(dateInput?: string | Date | null): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

export function formatCurrencyPen(amount?: number | null): string {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return 'S/ 0.00';
  return `S/ ${n.toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatOptInLabel(status?: ContactOptInStatus): string {
  if (status === 'confirmado') return '✓ formulario';
  if (status === 'de_baja') return 'de baja';
  return 'sin confirmar';
}

export function getContactInitial(contact: Pick<CrmContact, 'name' | 'phone'>): string {
  const name = String(contact.name || '').trim();
  if (name) return name[0].toUpperCase();
  return '#';
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseContactsCsvText(csvText: string): ParsedCsvContactRow[] {
  const lines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const headerCells = splitCsvLine(firstLine, delimiter).map((h) =>
    h
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
  );

  const hasHeader = headerCells.some((h) =>
    ['phone', 'telefono', 'tel', 'celular', 'whatsapp', 'name', 'nombre', 'email', 'correo'].includes(h)
  );

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const found = headerCells.findIndex((h) => candidates.includes(h));
    return found >= 0 ? found : fallbackIdx;
  };

  const phoneIdx = hasHeader ? findCol(['phone', 'telefono', 'tel', 'celular', 'whatsapp'], 0) : 0;
  const nameIdx = hasHeader ? findCol(['name', 'nombre', 'cliente'], 1) : 1;
  const emailIdx = hasHeader ? findCol(['email', 'correo', 'mail'], 2) : 2;
  const countryIdx = hasHeader ? findCol(['country', 'pais'], 3) : -1;
  const languageIdx = hasHeader ? findCol(['language', 'idioma'], 4) : -1;
  const tagsIdx = hasHeader ? findCol(['tags', 'etiquetas', 'tag', 'etiqueta'], 5) : 3;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  return dataLines.map((line, idx) => {
    const cells = splitCsvLine(line, delimiter);
    const phone = String(cells[phoneIdx] || '').trim();
    const name = nameIdx >= 0 ? String(cells[nameIdx] || '').trim() : '';
    const email = emailIdx >= 0 ? String(cells[emailIdx] || '').trim() : '';
    const country = countryIdx >= 0 ? String(cells[countryIdx] || '').trim() : '';
    const language = languageIdx >= 0 ? String(cells[languageIdx] || '').trim() : '';
    const tags = tagsIdx >= 0 ? String(cells[tagsIdx] || '').trim() : '';
    const validation = validateInternationalPhone(phone);
    return {
      rowNumber: idx + 1,
      phone,
      name,
      email,
      country,
      language,
      tags,
      valid: validation.valid,
      error: validation.error,
    };
  });
}

function escapeCsvField(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportContactsCsv(
  contacts: CrmContact[],
  customFields: ContactCustomFieldDTO[],
  filename = 'contactos.csv'
): void {
  const headers = [
    'Teléfono',
    'Nombre',
    'Email',
    'Compras',
    'Total gastado',
    'Última compra',
    'Opt-in',
    'Origen permiso',
    'País',
    'Idioma',
    'Etiquetas',
    ...customFields.map((f) => f.label),
  ];

  const rows = contacts.map((c) => [
    c.phone,
    c.name || '',
    c.email || '',
    c.ordersCount || 0,
    Number(c.totalSpent || 0).toFixed(2),
    c.lastOrderAt ? new Date(c.lastOrderAt).toISOString().slice(0, 10) : '',
    c.optInStatus,
    c.optInSource || '',
    c.country || '',
    c.language || '',
    c.tags.map((t) => t.name).join('|'),
    ...customFields.map((f) => c.fieldValues?.[f.id] || ''),
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvField).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSampleCsvTemplate(): void {
  const sample =
    '\uFEFFtelefono,nombre,email,pais,idioma,etiquetas\n' +
    '+51987654321,María Gómez,maria@ejemplo.com,Perú,Español,vip|mayorista\n' +
    '+51912345678,Carlos Ruiz,carlos@ejemplo.com,Perú,Español,nuevo\n';
  const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'plantilla_contactos.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const inFlightContactsFetch = new Map<
  string,
  Promise<{ success: boolean; data?: ContactsBootstrapPayload; error?: string }>
>();

export async function fetchContactsData(
  storeSlug: string
): Promise<{ success: boolean; data?: ContactsBootstrapPayload; error?: string }> {
  const clean = (storeSlug || '').toLowerCase().trim();
  if (!clean) return { success: false, error: 'Tienda no identificada.' };
  const existing = inFlightContactsFetch.get(clean);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetchWithAuthRetry(
        `/api/contacts?storeSlug=${encodeURIComponent(clean)}`,
        { method: 'GET' }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error || 'No se pudieron cargar los contactos.' };
      }
      return {
        success: true,
        data: {
          contacts: json.contacts || [],
          tags: json.tags || [],
          customFields: json.customFields || [],
          segments: json.segments || [],
          whatsappStatus: json.whatsappStatus || {
            connectionStatus: 'disconnected',
            connectedPhone: null,
            isEnabled: false,
            hasConnectedBefore: false,
          },
          balance: Number(json.balance || 0),
        },
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error de conexión al cargar contactos.' };
    }
  })().finally(() => {
    if (inFlightContactsFetch.get(clean) === task) {
      inFlightContactsFetch.delete(clean);
    }
  });

  inFlightContactsFetch.set(clean, task);
  return task;
}

export async function createContactApi(
  storeSlug: string,
  payload: {
    phone?: string;
    countryCode?: string;
    name?: string;
    email?: string;
    notes?: string;
    docType?: string;
    docNumber?: string;
    tags?: string | string[];
    country?: string;
    language?: string;
    optInStatus?: ContactOptInStatus;
    upsertIfExists?: boolean;
    allowWithoutPhone?: boolean;
    source?: 'crm' | 'caja';
  }
): Promise<{
  success: boolean;
  customerId?: string;
  contact?: CrmContact;
  isUpdate?: boolean;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(`/api/contacts?storeSlug=${encodeURIComponent(storeSlug)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...payload }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo crear el contacto.' };
    }
    return {
      success: true,
      customerId: json.customerId,
      contact: json.contact,
      isUpdate: Boolean(json.isUpdate),
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error creando contacto.' };
  }
}

export async function importContactsCsvApi(
  storeSlug: string,
  rows: Array<{
    phone: string;
    name?: string;
    email?: string;
    country?: string;
    language?: string;
    tags?: string;
  }>
): Promise<{
  success: boolean;
  imported?: number;
  updated?: number;
  skipped?: number;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/import?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, rows }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'Error importando contactos.' };
    }
    return {
      success: true,
      imported: json.imported || 0,
      updated: json.updated || 0,
      skipped: json.skipped || 0,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error importando CSV.' };
  }
}

export async function updateContactApi(
  storeSlug: string,
  customerId: string,
  patch: {
    name?: string;
    email?: string | null;
    country?: string | null;
    language?: string | null;
    notes?: string | null;
    optInStatus?: ContactOptInStatus;
    optInSource?: string;
    repurchaseCycleDays?: number | null;
    fieldValues?: Record<string, string>;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/${encodeURIComponent(customerId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, ...patch }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo guardar el contacto.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando contacto.' };
  }
}

export async function deleteContactApi(
  storeSlug: string,
  customerId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/${encodeURIComponent(customerId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo eliminar el contacto.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error eliminando contacto.' };
  }
}

export async function bulkContactsActionApi(
  storeSlug: string,
  payload: {
    customerIds: string[];
    action: 'delete' | 'grant_optin' | 'unsubscribe' | 'add_tag' | 'remove_tag';
    tagName?: string;
    tagId?: string;
  }
): Promise<{ success: boolean; affected?: number; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/bulk?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, ...payload }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'Error ejecutando acción masiva.' };
    }
    return { success: true, affected: json.affected || 0 };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error en acción masiva.' };
  }
}

export async function addContactTagApi(
  storeSlug: string,
  customerId: string,
  label: string
): Promise<{ success: boolean; tag?: ContactTagDTO; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/${encodeURIComponent(customerId)}/tags?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, label }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo agregar la etiqueta.' };
    }
    return { success: true, tag: json.tag };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error agregando etiqueta.' };
  }
}

export async function removeContactTagApi(
  storeSlug: string,
  customerId: string,
  tagId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/${encodeURIComponent(customerId)}/tags/${encodeURIComponent(tagId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo quitar la etiqueta.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error quitando etiqueta.' };
  }
}

export async function createCustomColumnApi(
  storeSlug: string,
  label: string,
  fieldType: 'text' | 'number' | 'date' = 'text'
): Promise<{ success: boolean; column?: ContactCustomFieldDTO; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/columns?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, label, fieldType }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo crear la columna.' };
    }
    return { success: true, column: json.column };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error creando columna.' };
  }
}

export async function updateCustomColumnApi(
  storeSlug: string,
  colId: string,
  patch: { label?: string; isVisible?: boolean }
): Promise<{ success: boolean; column?: ContactCustomFieldDTO; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/columns/${encodeURIComponent(colId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, ...patch }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo actualizar la columna.' };
    }
    return { success: true, column: json.column };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error actualizando columna.' };
  }
}

export async function deleteCustomColumnApi(
  storeSlug: string,
  colId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/columns/${encodeURIComponent(colId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo eliminar la columna.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error eliminando columna.' };
  }
}

export async function createSegmentApi(
  storeSlug: string,
  payload: {
    name: string;
    groupOperator: ContactLogicOp;
    groups: ContactFilterGroup[];
  }
): Promise<{ success: boolean; segment?: ContactSegmentDTO; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/segments?storeSlug=${encodeURIComponent(storeSlug)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug, ...payload }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo guardar el segmento.' };
    }
    return { success: true, segment: json.segment };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando segmento.' };
  }
}

export async function deleteSegmentApi(
  storeSlug: string,
  segId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/contacts/segments/${encodeURIComponent(segId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, error: json.error || 'No se pudo eliminar el segmento.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error eliminando segmento.' };
  }
}
