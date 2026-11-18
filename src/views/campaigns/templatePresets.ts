import {
  CampaignTemplateCategory,
  CampaignTemplateDTO,
  TemplateButtonDTO,
  TemplateVariableDTO,
} from '../../types';

export interface TemplatePresetDefinition {
  presetKey: string;
  tag: string;
  title: string;
  description?: string;
  category: CampaignTemplateCategory;
  language: 'es' | 'en' | 'pt_BR';
  headerType: 'none' | 'text';
  headerText: string;
  bodyText: string;
  footerText: string;
  buttons: TemplateButtonDTO[];
  variables: TemplateVariableDTO[];
}

export const TEMPLATE_VARIABLE_SOURCE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'lang_greeting', label: 'Saludo según el idioma' },
  { value: 'contact_name', label: 'Dato del contacto: Nombre' },
  { value: 'contact_phone', label: 'Dato del contacto: Teléfono' },
  { value: 'contact_country', label: 'Dato del contacto: País' },
  { value: 'campaign_discount', label: 'Promo de la campaña: descuento %' },
  { value: 'campaign_validity', label: 'Promo de la campaña: vigencia' },
  { value: 'campaign_min_amount', label: 'Promo de la campaña: monto mínimo' },
  { value: 'campaign_code', label: 'Promo de la campaña: código' },
  { value: 'store_name', label: 'Dato de tu tienda: Nombre' },
  { value: 'external_api', label: 'Dato externo (API / carrito)' },
];

export const QUICK_VARIABLE_SUGGESTIONS: Array<{
  varKey: string;
  label: string;
  source: string;
  sampleValue: string;
  fallbackValue: string;
}> = [
  { varKey: 'name', label: 'Nombre del cliente', source: 'contact_name', sampleValue: 'María', fallbackValue: 'cliente' },
  { varKey: 'saludo', label: 'Saludo según idioma', source: 'lang_greeting', sampleValue: '¡Hola', fallbackValue: 'Hola' },
  { varKey: 'discount', label: 'Descuento %', source: 'campaign_discount', sampleValue: '20%', fallbackValue: '10%' },
  { varKey: 'valid_until', label: 'Vigencia de promo', source: 'campaign_validity', sampleValue: 'este domingo', fallbackValue: 'pronto' },
  { varKey: 'min_amount', label: 'Monto mínimo', source: 'campaign_min_amount', sampleValue: 'S/ 100', fallbackValue: 'S/ 80' },
  { varKey: 'code', label: 'Código promocional', source: 'campaign_code', sampleValue: 'BIENVENIDO20', fallbackValue: 'PROMO10' },
  { varKey: 'order_name', label: 'N° de pedido', source: 'external_api', sampleValue: '#1042', fallbackValue: '#1001' },
  { varKey: 'products', label: 'Productos', source: 'external_api', sampleValue: '2x Polera Oversize', fallbackValue: 'tus productos' },
  { varKey: 'total_price', label: 'Total del pedido', source: 'external_api', sampleValue: 'S/ 149.00', fallbackValue: 'S/ 0.00' },
  { varKey: 'link', label: 'Enlace del carrito', source: 'external_api', sampleValue: 'https://lidini.com/carrito', fallbackValue: 'https://lidini.com' },
];

export const TEMPLATE_PRESETS: TemplatePresetDefinition[] = [
  {
    presetKey: 'shopify_confirm',
    tag: 'CONFIRMACIÓN SHOPIFY',
    title: 'Confirmación de pedido de Shopify',
    category: 'utilidad',
    language: 'es',
    headerType: 'none',
    headerText: '',
    bodyText:
      'Hola, {{name}}. Ya registramos tu pedido {{order_name}}: {{products}} Total: {{total_price}} Entrega en: {{address}} Confírmanos que todo está correcto y coordinamos el envío 📦',
    footerText: '',
    buttons: [{ buttonType: 'quick_reply', text: 'Sí, está correcto' }],
    variables: [
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'cliente', sampleValue: 'María' },
      { varKey: 'order_name', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: '#1001', sampleValue: '#1042' },
      { varKey: 'products', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'tus productos', sampleValue: '1x Casaca Denim' },
      { varKey: 'total_price', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'S/ 120.00', sampleValue: 'S/ 189.00' },
      { varKey: 'address', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'tu dirección', sampleValue: 'Av. Larco 345, Miraflores' },
    ],
  },
  {
    presetKey: 'recover_cart',
    tag: 'CARRITO ABANDONADO',
    title: 'Recuperar carrito',
    category: 'marketing',
    language: 'es',
    headerType: 'none',
    headerText: '',
    bodyText:
      'Hola, {{name}}. Dejaste {{products}} en tu carrito, por un total de {{total}}. Puedes retomar tu compra aquí: {{link}}. Si tienes alguna duda, escríbenos.',
    footerText: 'Responde SALIR para no recibir más ofertas',
    buttons: [],
    variables: [
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'hola', sampleValue: 'Carlos' },
      { varKey: 'products', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'productos seleccionados', sampleValue: '2x Zapatillas Urban' },
      { varKey: 'total', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'tu pedido', sampleValue: 'S/ 210.00' },
      { varKey: 'link', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'https://lidini.com', sampleValue: 'https://lidini.com/c/98a2' },
    ],
  },
  {
    presetKey: 'repurchase',
    tag: 'RECOMPRA',
    title: 'Recordatorio de recompra',
    category: 'marketing',
    language: 'es',
    headerType: 'none',
    headerText: '',
    bodyText:
      'Hola, {{name}}. ¿Necesitas reponer tu último pedido? Podemos ayudarte a elegir los productos y revisar la disponibilidad.',
    footerText: 'Responde SALIR para no recibir más ofertas',
    buttons: [{ buttonType: 'quick_reply', text: 'Ver catálogo' }],
    variables: [
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'hola', sampleValue: 'Lucía' },
    ],
  },
  {
    presetKey: 'order_confirm',
    tag: 'PEDIDOS',
    title: 'Confirmación de pedido',
    category: 'utilidad',
    language: 'es',
    headerType: 'none',
    headerText: '',
    bodyText:
      'Hola, {{name}}. Recibimos tu pedido {{order_name}}: {{products}} Total: {{total_price}} Te avisamos apenas salga el envío 📦',
    footerText: '',
    buttons: [],
    variables: [
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'cliente', sampleValue: 'María' },
      { varKey: 'order_name', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: '#1001', sampleValue: '#1042' },
      { varKey: 'products', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'tus productos', sampleValue: '2x Polos básicos' },
      { varKey: 'total_price', source: 'external_api', fallbackAction: 'use_fallback', fallbackValue: 'S/ 0.00', sampleValue: 'S/ 95.00' },
    ],
  },
  {
    presetKey: 'reactivation',
    tag: 'REACTIVACIÓN',
    title: 'Reactivación de clientes',
    category: 'marketing',
    language: 'es',
    headerType: 'none',
    headerText: '',
    bodyText:
      '{{saludo}}, {{name}}! Hace tiempo que no conversamos y tenemos novedades que podrían gustarte. Si quieres, te cuento lo nuevo.',
    footerText: 'Responde SALIR para no recibir más ofertas',
    buttons: [{ buttonType: 'quick_reply', text: 'Quiero ver novedades' }],
    variables: [
      { varKey: 'saludo', source: 'lang_greeting', fallbackAction: 'use_fallback', fallbackValue: 'Hola', sampleValue: '¡Hola' },
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'amigo', sampleValue: 'Andrea' },
    ],
  },
  {
    presetKey: 'products_available',
    tag: 'PRODUCTOS / LIQUIDACIÓN',
    title: 'Productos disponibles',
    category: 'marketing',
    language: 'es',
    headerType: 'none',
    headerText: '',
    bodyText:
      '{{saludo}}, {{name}}! Tenemos {{discount}} en productos seleccionados hasta el {{valid_until}}. Si te interesa alguno, dime y te doy el detalle.',
    footerText: 'Responde SALIR para no recibir más ofertas',
    buttons: [{ buttonType: 'quick_reply', text: 'Ver ofertas' }],
    variables: [
      { varKey: 'saludo', source: 'lang_greeting', fallbackAction: 'use_fallback', fallbackValue: 'Hola', sampleValue: '¡Hola' },
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'cliente', sampleValue: 'Jorge' },
      { varKey: 'discount', source: 'campaign_discount', fallbackAction: 'use_fallback', fallbackValue: 'descuentos especiales', sampleValue: '25% de descuento' },
      { varKey: 'valid_until', source: 'campaign_validity', fallbackAction: 'use_fallback', fallbackValue: 'fin de semana', sampleValue: 'domingo 30' },
    ],
  },
  {
    presetKey: 'welcome',
    tag: 'BIENVENIDA',
    title: 'Bienvenida',
    category: 'marketing',
    language: 'es',
    headerType: 'text',
    headerText: 'Hola',
    bodyText:
      '{{saludo}}, {{name}}! Qué bueno tenerte por aquí. Tienes {{discount}} en tu primera compra 🎉',
    footerText: 'Responde SALIR para no recibir más ofertas',
    buttons: [{ buttonType: 'quick_reply', text: 'Ver catálogo' }],
    variables: [
      { varKey: 'saludo', source: 'lang_greeting', fallbackAction: 'use_fallback', fallbackValue: 'Hola', sampleValue: '¡Hola' },
      { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'cliente', sampleValue: 'María' },
      { varKey: 'discount', source: 'campaign_discount', fallbackAction: 'use_fallback', fallbackValue: '15% de descuento', sampleValue: '15% de descuento' },
    ],
  },
];

export const BLANK_TEMPLATE_DRAFT: TemplatePresetDefinition = {
  presetKey: 'blank',
  tag: 'DESDE CERO',
  title: 'Plantilla en blanco',
  description: 'Redacta el mensaje desde cero.',
  category: 'marketing',
  language: 'es',
  headerType: 'none',
  headerText: '',
  bodyText: 'Hola, {{name}}. ',
  footerText: '',
  buttons: [],
  variables: [
    { varKey: 'name', source: 'contact_name', fallbackAction: 'use_fallback', fallbackValue: 'cliente', sampleValue: 'María' },
  ],
};

export function slugifyMetaTemplateName(raw: string): string {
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

export function extractTemplateVariables(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text || '')) !== null) {
    const key = match[1].trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function syncVariablesWithText(
  headerText: string,
  bodyText: string,
  buttons: TemplateButtonDTO[],
  existingVars: TemplateVariableDTO[]
): TemplateVariableDTO[] {
  const urlTexts = (buttons || []).map((b) => b.url || '').join(' ');
  const keys = extractTemplateVariables(`${headerText || ''} ${bodyText || ''} ${urlTexts}`);
  const existingMap = new Map(existingVars.map((v) => [v.varKey, v]));

  return keys.map((key, idx) => {
    const prev = existingMap.get(key);
    if (prev) return { ...prev, sortOrder: idx };
    const known = QUICK_VARIABLE_SUGGESTIONS.find((s) => s.varKey.toLowerCase() === key.toLowerCase());
    return {
      varKey: key,
      source: known?.source || 'external_api',
      fallbackAction: 'use_fallback',
      fallbackValue: known?.fallbackValue || '',
      sampleValue: known?.sampleValue || '',
      sortOrder: idx,
    };
  });
}

export function getButtonValidationError(btn: TemplateButtonDTO): string | null {
  const text = (btn.text || '').trim();
  if (text.length < 1 || text.length > 25) {
    return 'El texto del botón debe tener entre 1 y 25 caracteres.';
  }
  if (btn.buttonType === 'phone') {
    const phone = String(btn.phoneNumber || '').trim();
    if (!/^\+\d{8,15}$/.test(phone)) {
      return 'Escribe el teléfono con código de país (ej: +51987654321).';
    }
  }
  if (btn.buttonType === 'url') {
    const url = String(btn.url || '').trim();
    if (!url.startsWith('https://') || url.length > 2000) {
      return 'La URL debe empezar con https:// y tener máximo 2000 caracteres.';
    }
    const vars = extractTemplateVariables(url);
    if (vars.length > 1) {
      return 'La URL admite máximo una variable, solo al final.';
    }
    if (vars.length === 1 && !url.endsWith(`{{${vars[0]}}}`)) {
      return 'La variable de la URL debe ir únicamente al final.';
    }
  }
  if (btn.buttonType === 'copy_code') {
    const code = String(btn.exampleValue || '').trim();
    if (code.length < 1 || code.length > 15) {
      return 'El código de ejemplo debe tener entre 1 y 15 caracteres.';
    }
  }
  return null;
}

export interface TemplateValidationReport {
  valid: boolean;
  checks: Array<{ id: string; ok: boolean; label: string }>;
  errors: string[];
}

export function validateTemplateWizard(
  tpl: Pick<
    CampaignTemplateDTO,
    'name' | 'metaName' | 'category' | 'headerType' | 'headerText' | 'bodyText' | 'footerText' | 'buttons' | 'variables'
  >
): TemplateValidationReport {
  const checks: Array<{ id: string; ok: boolean; label: string }> = [];
  const errors: string[] = [];

  const metaClean = slugifyMetaTemplateName(tpl.metaName || tpl.name);
  const metaOk = /^[a-z0-9_]{1,64}$/.test(metaClean) && Boolean((tpl.name || '').trim());
  checks.push({
    id: 'meta_name',
    ok: metaOk,
    label: metaOk
      ? 'Nombre técnico válido'
      : 'Escribe un nombre y un nombre técnico válido (minúsculas, números y guion bajo).',
  });
  if (!metaOk) errors.push('Nombre técnico en Meta inválido.');

  const body = (tpl.bodyText || '').trim();
  const startsOrEndsVar = /^\{\{[^}]+\}\}/.test(body) || /\{\{[^}]+\}\}$/.test(body);
  const bodyOk = body.length > 0 && body.length <= 1024 && !startsOrEndsVar;
  let bodyMsg = 'Cuerpo dentro de 1024 caracteres, sin variable en las puntas';
  if (!body) bodyMsg = 'El cuerpo del mensaje no puede estar vacío.';
  else if (body.length > 1024) bodyMsg = 'El cuerpo supera el máximo de 1024 caracteres.';
  else if (startsOrEndsVar) bodyMsg = 'El cuerpo no puede empezar ni terminar directamente con una variable.';
  checks.push({ id: 'body', ok: bodyOk, label: bodyMsg });
  if (!bodyOk) errors.push(bodyMsg);

  if (tpl.headerType === 'text' && (tpl.headerText || '').trim().length > 60) {
    const msg = 'El encabezado no puede superar los 60 caracteres.';
    checks.push({ id: 'header', ok: false, label: msg });
    errors.push(msg);
  }

  const footer = (tpl.footerText || '').trim();
  if (footer.length > 60) {
    const msg = 'El pie de mensaje supera los 60 caracteres.';
    checks.push({ id: 'footer', ok: false, label: msg });
    errors.push(msg);
  } else if (tpl.category === 'marketing') {
    const hasExit = footer.length > 0;
    checks.push({
      id: 'footer',
      ok: true,
      label: hasExit
        ? 'Pie con salida clara (recomendado en Marketing)'
        : 'Recomendado añadir pie con opción de baja en Marketing (ej. Responde SALIR)',
    });
  }

  // Validate buttons
  let buttonErr: string | null = null;
  for (const btn of tpl.buttons || []) {
    const err = getButtonValidationError(btn);
    if (err) {
      buttonErr = err;
      break;
    }
  }
  if ((tpl.buttons || []).length > 0) {
    checks.push({
      id: 'buttons',
      ok: !buttonErr,
      label: buttonErr || `Botones configurados correctamente (${tpl.buttons.length})`,
    });
    if (buttonErr) errors.push(buttonErr);
  }

  // Validate variables have examples
  const usedVars = extractTemplateVariables(
    `${tpl.headerType === 'text' ? tpl.headerText : ''} ${tpl.bodyText} ${(tpl.buttons || []).map((b) => b.url || '').join(' ')}`
  );
  const missingSampleVars = usedVars.filter((k) => {
    const found = (tpl.variables || []).find((v) => v.varKey === k);
    return !found || !String(found.sampleValue || '').trim();
  });
  if (usedVars.length > 0) {
    const varsOk = missingSampleVars.length === 0;
    const varMsg = varsOk
      ? `Todas las variables tienen ejemplo (${usedVars.length})`
      : `Falta ejemplo real en: ${missingSampleVars.map((k) => `{{${k}}}`).join(', ')}`;
    checks.push({ id: 'variables', ok: varsOk, label: varMsg });
    if (!varsOk) errors.push(varMsg);
  }

  return {
    valid: errors.length === 0,
    checks,
    errors,
  };
}
