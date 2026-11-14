import React, { useState } from 'react';
import { IoChevronDownOutline, IoChevronUpOutline, IoTrashOutline, IoCloseOutline, IoCreateOutline, IoChatbubbleOutline, IoCheckmarkCircle, IoAddOutline } from 'react-icons/io5';
import { OrderField } from '../types';
import { DEFAULT_DELIVERY_OPTIONS, SYSTEM_FIELD_DESCRIPTIONS, isSystemOrderField, resolveDeliveryOptionsOrder, resolveSystemKey } from '../mockData';

/* ------------------------------------------------------------------ */
/* Constantes y utilidades                                             */
/* ------------------------------------------------------------------ */

type Format = 'Respuesta corta' | 'Respuesta larga' | 'Selección única' | 'Nota al cliente';

const FORMATS: { label: Format; type: NonNullable<OrderField['type']>; description: string }[] = [
  { label: 'Respuesta corta', type: 'text', description: 'Permite a tus clientes escribir una respuesta corta en el pedido' },
  { label: 'Respuesta larga', type: 'textarea', description: 'Permite a tus clientes escribir una respuesta larga en el pedido' },
  { label: 'Selección única', type: 'radio', description: 'Permite a tus clientes seleccionar una opción de los items que definas' },
  { label: 'Nota al cliente', type: 'note', description: 'Escribe un mensaje para tus clientes' },
];

const formatOf = (type?: OrderField['type']): Format | null => FORMATS.find((f) => f.type === type)?.label ?? null;

const MAX_NOTE = { text: 35, textarea: 70, note: 70, radio: 70 } as const;
const MAX_OPTION_LABEL = 40;
const MAX_OPTION_NOTE = 35;
const MAX_OPTIONS = 10;
const MIN_OPTIONS = 2;

export const newOrderFieldId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

const uniqueName = (base: string, fields: OrderField[]): string => {
  const taken = new Set(fields.map((f) => f.name.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
};

/**
 * Deja la lista lista para guardar en la base de datos:
 *  - descarta campos que nunca llegaron a tener un formato (borradores),
 *  - alinea opciones y notas de opciones, y limpia valores que no aplican al tipo,
 *  - normaliza el envío (solo "Costo fijo" lleva monto) y los nombres únicos.
 */
export const sanitizeOrderFields = (fields: OrderField[]): OrderField[] => {
  const usedNames = new Set<string>();
  return fields
    .filter((f) => !!f.type)
    .map((f) => {
      let name = (f.name || '').trim() || 'Nuevo Campo';
      if (usedNames.has(name.toLowerCase())) {
        let n = 2;
        while (usedNames.has(`${name} ${n}`.toLowerCase())) n++;
        name = `${name} ${n}`;
      }
      usedNames.add(name.toLowerCase());

      const sysKey = resolveSystemKey(f);
      const isDelivery = sysKey === 'entrega';
      const base: OrderField = {
        ...f,
        systemKey: sysKey,
        name,
        isRequired: f.isActive && f.type !== 'note' ? f.isRequired : false,
        clientNote: (f.clientNote || '').trim(),
      };

      if (isDelivery) {
        const service = f.shippingService || 'costo-fijo';
        return {
          ...base,
          type: 'radio' as const,
          options: resolveDeliveryOptionsOrder(f.options),
          optionNotes: [],
          shippingService: service,
          fixedShippingCost: service === 'costo-fijo' ? Number(f.fixedShippingCost) || 0 : undefined,
        };
      }

      if (f.type === 'radio' && !sysKey) {
        const rows = (f.options || [])
          .map((label, i) => ({ label: (label || '').trim(), note: ((f.optionNotes || [])[i] || '').trim() }))
          .filter((r) => r.label);
        return {
          ...base,
          options: rows.map((r) => r.label),
          optionNotes: rows.map((r) => r.note),
          shippingService: undefined,
          fixedShippingCost: undefined,
        };
      }

      return { ...base, options: sysKey === 'pago' ? f.options || [] : [], optionNotes: [], shippingService: undefined, fixedShippingCost: undefined };
    });
};

/* ------------------------------------------------------------------ */
/* Piezas pequeñas                                                     */
/* ------------------------------------------------------------------ */

const Toggle: React.FC<{ checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, disabled, onChange, label }) => (
  <label className={`flex items-center gap-2 select-none ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}>
    <span className="text-sm text-slate-800">{label}</span>
    <span className="relative inline-flex items-center">
      <input type="checkbox" className="sr-only peer" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="w-9 h-5 rounded-full bg-slate-300 peer-checked:bg-[#1b4d3e] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500" />
      <span className="absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-white transition-transform peer-checked:translate-x-4" />
    </span>
  </label>
);

const Checkbox: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({ checked, onChange }) => (
  <label className="flex items-center gap-2 cursor-pointer select-none">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] focus:ring-[#1b4d3e] cursor-pointer"
    />
    <span className="text-sm font-bold text-slate-900">Activar</span>
  </label>
);

/** "+ Agregar nota al cliente" → input con contador → texto verde con lápiz. */
const NoteEditor: React.FC<{ value: string; max: number; onChange: (v: string) => void; startEditing?: boolean }> = ({ value, max, onChange, startEditing }) => {
  const [editing, setEditing] = useState(!!startEditing);

  if (editing) {
    return (
      <div className="flex items-center gap-2 bg-[#edf2f7] rounded-md px-3 py-2.5">
        <input
          autoFocus
          type="text"
          value={value}
          maxLength={max}
          placeholder="Nota al cliente"
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => value.trim() && setEditing(false)}
          onKeyDown={(e) => e.key === 'Enter' && value.trim() && setEditing(false)}
          className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
        />
        <span className="text-xs text-slate-500 font-mono shrink-0">{value.length}/{max}</span>
        <span className="w-px h-5 bg-slate-300" />
        <button
          type="button"
          aria-label="Quitar nota"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onChange(''); setEditing(false); }}
          className="text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <IoCloseOutline className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (value.trim()) {
    return (
      <div className="flex items-center gap-2 text-sm text-[#1b4d3e] break-all">
        <span>{value}</span>
        <button type="button" aria-label="Editar nota" onClick={() => setEditing(true)} className="text-slate-800 hover:text-black cursor-pointer shrink-0">
          <IoCreateOutline className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1.5 text-sm text-[#1b4d3e] hover:underline cursor-pointer">
      <IoAddOutline className="w-4 h-4" />
      <span>Agregar nota al cliente</span>
    </button>
  );
};

const NameEditor: React.FC<{ name: string; editable: boolean; isTaken: (n: string) => boolean; onCommit: (n: string) => void }> = ({ name, editable, isTaken, onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState('');

  const commit = () => {
    const clean = draft.trim();
    if (!clean) { setDraft(name); setError(''); setEditing(false); return; }
    if (clean.toLowerCase() !== name.toLowerCase() && isTaken(clean)) {
      setError('Ya existe un campo con ese nombre.');
      return;
    }
    setError('');
    onCommit(clean);
    setEditing(false);
  };

  if (!editable) return <span className="font-semibold text-base text-slate-900">{name}</span>;

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        {editing ? (
          <input
            autoFocus
            value={draft}
            maxLength={40}
            onChange={(e) => { setDraft(e.target.value); setError(''); }}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setDraft(name); setError(''); setEditing(false); } }}
            className="px-2 py-0.5 bg-slate-100 border border-slate-300 rounded text-base font-semibold outline-none focus:border-emerald-500"
          />
        ) : (
          <span className="font-semibold text-base text-slate-900 truncate">{name}</span>
        )}
        <button
          type="button"
          aria-label="Editar nombre del campo"
          onClick={() => { setDraft(name); setEditing(true); }}
          className="text-slate-900 cursor-pointer shrink-0"
        >
          <IoCreateOutline className="w-4 h-4" />
        </button>
      </div>
      {error && <p className="text-xs text-rose-600 mt-1">{error}</p>}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Cuerpo del método de entrega                                        */
/* ------------------------------------------------------------------ */

const SHIPPING_LABELS: Record<NonNullable<OrderField['shippingService']>, string> = {
  'sin-cargo': 'Sin cargo',
  coordinar: 'A coordinar',
  'costo-fijo': 'Costo fijo',
};

const DeliveryBody: React.FC<{ field: OrderField; update: (patch: Partial<OrderField>) => void }> = ({ field, update }) => {
  const [retiro, envio] = DEFAULT_DELIVERY_OPTIONS;
  const ordered = resolveDeliveryOptionsOrder(field.options);
  const defaultOption: 'retiro' | 'envio' = ordered[0] === envio ? 'envio' : 'retiro';

  const [showShippingConfig, setShowShippingConfig] = useState(defaultOption === 'envio');
  const [costText, setCostText] = useState(field.fixedShippingCost != null ? String(field.fixedShippingCost) : '');
  const service = field.shippingService || 'costo-fijo';

  const selectDefaultOption = (id: 'retiro' | 'envio') => {
    const nextOptions = id === 'envio' ? [envio, retiro] : [retiro, envio];
    update({ options: nextOptions });
    if (id === 'envio') setShowShippingConfig(true);
  };

  const Row: React.FC<{ id: 'retiro' | 'envio'; label: string }> = ({ id, label }) => {
    const isDefault = defaultOption === id;
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => selectDefaultOption(id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectDefaultOption(id);
          }
        }}
        className={`w-full flex items-center justify-between gap-3 rounded-md px-3 py-3 text-left cursor-pointer transition-colors ${
          isDefault ? 'bg-emerald-50/80 border border-emerald-200' : 'bg-[#e9ebee] border border-transparent hover:bg-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${isDefault ? 'bg-[#1b4d3e]' : 'bg-white border border-slate-300'}`}>
            {isDefault && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
          </span>
          <span className={`text-sm ${isDefault ? 'font-semibold text-slate-900' : 'text-slate-900'}`}>{label}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isDefault && (
            <span className="text-[11px] font-semibold text-[#1b4d3e]">Por defecto</span>
          )}
          {id === 'envio' && !isDefault && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowShippingConfig((v) => !v);
              }}
              className="text-[11px] font-semibold text-slate-600 hover:text-[#1b4d3e] underline cursor-pointer"
            >
              {showShippingConfig ? 'Ocultar costo' : 'Configurar envío'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        Ambas opciones aparecerán en tu tienda; la seleccionada quedará marcada por defecto.
      </p>
      <Row id="retiro" label={retiro} />
      <Row id="envio" label={envio} />

      {(defaultOption === 'envio' || showShippingConfig) && (
        <div className="pt-1">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <span className="text-sm text-slate-800">Servicio de envío</span>
            <div className="relative w-44">
              <select
                value={service}
                onChange={(e) => {
                  const next = e.target.value as NonNullable<OrderField['shippingService']>;
                  update({ shippingService: next, fixedShippingCost: next === 'costo-fijo' ? field.fixedShippingCost : undefined });
                }}
                className="w-full appearance-none bg-white border border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-300 outline-none rounded-md pl-3 pr-9 py-2 text-sm text-slate-900 cursor-pointer"
              >
                {(Object.keys(SHIPPING_LABELS) as (keyof typeof SHIPPING_LABELS)[]).map((k) => (
                  <option key={k} value={k}>{SHIPPING_LABELS[k]}</option>
                ))}
              </select>
              <IoChevronDownOutline className="w-4 h-4 text-slate-800 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {service === 'costo-fijo' && (
            <div className="pt-3 pb-3 border-b border-slate-200">
              <div className="flex items-stretch rounded-md overflow-hidden bg-[#e9ebee]">
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Costo fijo de envío"
                  value={costText}
                  onChange={(e) => {
                    const v = e.target.value.replace(',', '.');
                    if (!/^\d{0,6}(\.\d{0,2})?$/.test(v)) return;
                    setCostText(v);
                    update({ fixedShippingCost: v === '' || v === '.' ? undefined : Number(v) });
                  }}
                  className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm text-slate-900 outline-none"
                />
                <span className="w-12 bg-[#1b4d3e] text-white text-base font-bold flex items-center justify-center">S/</span>
              </div>
              <p className="text-xs text-slate-500 mt-2">Se sumará al total a pagar</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Cuerpo de "Selección única" personalizada                           */
/* ------------------------------------------------------------------ */

const OptionsBody: React.FC<{ field: OrderField; update: (patch: Partial<OrderField>) => void }> = ({ field, update }) => {
  const options = field.options || [];
  const notes = options.map((_, i) => (field.optionNotes || [])[i] || '');

  const set = (nextOptions: string[], nextNotes: string[]) => update({ options: nextOptions, optionNotes: nextNotes });

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">Opciones</p>
      {options.map((opt, i) => (
        <div key={i} className="flex items-center bg-[#edf2f7] rounded-md">
          <input
            value={opt}
            maxLength={MAX_OPTION_LABEL}
            aria-label={`Opción ${i + 1}`}
            onChange={(e) => set(options.map((o, j) => (j === i ? e.target.value : o)), notes)}
            className="w-[40%] min-w-0 bg-transparent px-3 py-3 text-sm text-slate-900 outline-none"
          />
          <span className="w-px h-6 bg-slate-300" />
          <input
            value={notes[i]}
            maxLength={MAX_OPTION_NOTE}
            placeholder="Nota"
            aria-label={`Nota de la opción ${i + 1}`}
            onChange={(e) => set(options, notes.map((n, j) => (j === i ? e.target.value : n)))}
            className="flex-1 min-w-0 bg-transparent px-3 py-3 text-sm text-slate-800 outline-none placeholder:text-slate-400"
          />
          <span className="w-px h-6 bg-slate-300" />
          <button
            type="button"
            aria-label={`Quitar opción ${i + 1}`}
            disabled={options.length <= MIN_OPTIONS}
            onClick={() => set(options.filter((_, j) => j !== i), notes.filter((_, j) => j !== i))}
            className="px-3 py-3 text-slate-700 hover:text-rose-600 disabled:opacity-30 disabled:hover:text-slate-700 cursor-pointer disabled:cursor-not-allowed"
          >
            <IoCloseOutline className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={options.length >= MAX_OPTIONS}
        onClick={() => set([...options, `Opción ${options.length + 1}`], [...notes, ''])}
        className="flex items-center gap-2 text-sm text-[#1b4d3e] py-2 hover:underline disabled:opacity-40 cursor-pointer"
      >
        <IoAddOutline className="w-5 h-5" />
        <span>Agregar opción</span>
      </button>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Tarjeta de un campo                                                 */
/* ------------------------------------------------------------------ */

interface CardProps {
  field: OrderField;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  update: (patch: Partial<OrderField>) => void;
  onDelete: () => void;
  isNameTaken: (name: string) => boolean;
  dragHandlers: {
    onHandleDown: () => void;
    onHandleUp: () => void;
    draggable: boolean;
    onDragStart: (e: React.DragEvent) => void;
    onDragOver: (e: React.DragEvent) => void;
    onDrop: (e: React.DragEvent) => void;
    onDragEnd: () => void;
    isOver: boolean;
  };
}

const FieldCard: React.FC<CardProps> = ({ field, collapsed, onToggleCollapsed, update, onDelete, isNameTaken, dragHandlers }) => {
  // Campos por defecto del sistema (incluidos registros heredados sin systemKey): no se pueden editar ni eliminar.
  const sysKey = resolveSystemKey(field);
  const isPayment = sysKey === 'pago';
  const isSystem = !!sysKey;
  const isCustom = !isSystem;
  const choosingFormat = isCustom && !field.type;
  const format = formatOf(field.type);
  const isNote = field.type === 'note' && !isPayment;
  const description = sysKey ? SYSTEM_FIELD_DESCRIPTIONS[sysKey] : undefined;

  const chooseFormat = (fmt: Format) => {
    const def = FORMATS.find((f) => f.label === fmt)!;
    const patch: Partial<OrderField> = { type: def.type };
    if (def.type === 'radio') {
      patch.options = field.options && field.options.length >= MIN_OPTIONS ? field.options : ['Opción 1', 'Opción 2'];
      patch.optionNotes = field.optionNotes || [];
      patch.clientNote = '';
    } else if (def.type === 'note') {
      patch.clientNote = field.type === 'note' && field.clientNote ? field.clientNote : 'Nota';
      patch.isRequired = false;
    } else {
      patch.clientNote = (field.type === 'note' ? '' : field.clientNote || '').slice(0, MAX_NOTE[def.type]);
    }
    update(patch);
  };

  return (
    <div
      draggable={dragHandlers.draggable}
      onDragStart={dragHandlers.onDragStart}
      onDragOver={dragHandlers.onDragOver}
      onDrop={dragHandlers.onDrop}
      onDragEnd={dragHandlers.onDragEnd}
      className={`bg-white rounded-xl border overflow-visible flex transition-colors ${
        dragHandlers.isOver ? 'border-[#1b4d3e] ring-2 ring-emerald-200' : 'border-emerald-300'
      }`}
    >
      {/* Asa para arrastrar */}
      <div
        onMouseDown={dragHandlers.onHandleDown}
        onMouseUp={dragHandlers.onHandleUp}
        title="Arrastrar para ordenar"
        className="w-10 shrink-0 border-r border-slate-200 flex items-center justify-center cursor-grab"
      >
        <div className="flex flex-col gap-1">
          <span className="w-1 h-1 rounded-full bg-slate-400" />
          <span className="w-1 h-1 rounded-full bg-slate-400" />
          <span className="w-1 h-1 rounded-full bg-slate-400" />
        </div>
      </div>

      <div className="flex-1 min-w-0 px-4 pt-4 pb-3">
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-3">
          <NameEditor name={field.name} editable={isCustom} isTaken={isNameTaken} onCommit={(n) => update({ name: n })} />
          <button type="button" aria-label={collapsed ? 'Expandir' : 'Contraer'} onClick={onToggleCollapsed} className="text-slate-800 cursor-pointer shrink-0 pt-1">
            {collapsed ? <IoChevronDownOutline className="w-4 h-4" /> : <IoChevronUpOutline className="w-4 h-4" />}
          </button>
        </div>

        {!collapsed && (
          <div className="mt-2 space-y-3">
            {/* ---------- Elegir formato (campo nuevo) ---------- */}
            {choosingFormat && (
              <div className="space-y-2">
                <p className="text-sm text-slate-800">¿Qué formato de pregunta necesitas crear?</p>
                {FORMATS.map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => chooseFormat(f.label)}
                    className="w-full text-left flex items-start gap-3 bg-emerald-50 hover:bg-emerald-100 rounded-lg px-4 py-3 cursor-pointer transition-colors"
                  >
                    <span className="text-[#1b4d3e] mt-0.5">
                      {f.type === 'radio' ? <IoCheckmarkCircle className="w-5 h-5" /> : f.type === 'note' ? <IoCreateOutline className="w-5 h-5" /> : <IoChatbubbleOutline className="w-5 h-5" />}
                    </span>
                    <span>
                      <span className="block font-bold text-sm text-[#1b4d3e]">{f.label}</span>
                      <span className="block text-xs text-slate-600">{f.description}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* ---------- Selector de formato (campo ya creado) ---------- */}
            {isCustom && !choosingFormat && (
              <div className="relative">
                <select
                  value={format || ''}
                  aria-label="Formato del campo"
                  onChange={(e) => chooseFormat(e.target.value as Format)}
                  className="w-full appearance-none bg-white border border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-300 outline-none rounded-md pl-3 pr-9 py-2.5 text-sm text-slate-900 cursor-pointer"
                >
                  {FORMATS.map((f) => (
                    <option key={f.label} value={f.label}>{f.label}</option>
                  ))}
                </select>
                <IoChevronDownOutline className="w-4 h-4 text-slate-800 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {/* ---------- Descripción fija de campos base ---------- */}
            {description && <p className="text-sm text-slate-600">{description}</p>}

            {/* ---------- Cuerpo por tipo ---------- */}
            {sysKey === 'entrega' && (
              <>
                <DeliveryBody field={field} update={update} />
                <NoteEditor key={field.id} value={field.clientNote || ''} max={MAX_NOTE.radio} onChange={(v) => update({ clientNote: v })} />
              </>
            )}

            {(sysKey === 'nombre' || sysKey === 'direccion' || sysKey === 'aclaraciones') && (
              <NoteEditor key={field.id} value={field.clientNote || ''} max={sysKey === 'aclaraciones' ? MAX_NOTE.textarea : MAX_NOTE.text} onChange={(v) => update({ clientNote: v })} />
            )}

            {isCustom && field.type === 'text' && (
              <NoteEditor key={`${field.id}-text`} startEditing={!field.clientNote} value={field.clientNote || ''} max={MAX_NOTE.text} onChange={(v) => update({ clientNote: v })} />
            )}

            {isCustom && field.type === 'textarea' && (
              <NoteEditor key={`${field.id}-textarea`} value={field.clientNote || ''} max={MAX_NOTE.textarea} onChange={(v) => update({ clientNote: v })} />
            )}

            {isCustom && field.type === 'radio' && <OptionsBody field={field} update={update} />}

            {isCustom && isNote && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-900">Escribe una nota para tus clientes</p>
                <textarea
                  value={field.clientNote || ''}
                  maxLength={MAX_NOTE.note}
                  rows={3}
                  placeholder="Nota"
                  onChange={(e) => update({ clientNote: e.target.value })}
                  className="w-full resize-none bg-[#e9ebee] rounded-md px-3 py-3 text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-500"
                />
                <p className="text-right text-xs text-slate-500 font-mono">{(field.clientNote || '').length}/{MAX_NOTE.note}</p>
              </div>
            )}
          </div>
        )}

        {/* Pie: Activar · papelera · Obligatorio */}
        <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
          <Checkbox checked={field.isActive} onChange={(v) => update({ isActive: v, isRequired: v ? field.isRequired : false })} />
          <div className="flex items-center gap-3">
            {isCustom && (
              <button type="button" aria-label="Eliminar campo" onClick={onDelete} className="text-slate-900 hover:text-rose-600 cursor-pointer">
                <IoTrashOutline className="w-4 h-4" />
              </button>
            )}
            {isCustom && !isNote && !choosingFormat && <span className="w-px h-5 bg-slate-300" />}
            {!isNote && !choosingFormat && (
              <Toggle label="Obligatorio" checked={field.isActive && field.isRequired} disabled={!field.isActive} onChange={(v) => update({ isRequired: v })} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Editor completo                                                     */
/* ------------------------------------------------------------------ */

interface EditorProps {
  fields: OrderField[];
  onChange: (fields: OrderField[]) => void;
  /** Se llama al eliminar un campo personalizado, para borrarlo también de la base de datos. */
  onDeleteField: (field: OrderField) => void;
}

export const OrderFieldsEditor: React.FC<EditorProps> = ({ fields, onChange, onDeleteField }) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [handleDownId, setHandleDownId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const hasDraft = fields.some((f) => !resolveSystemKey(f) && !f.type);

  const updateField = (id: string, patch: Partial<OrderField>) => onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const addField = () => {
    if (hasDraft) return;
    onChange([...fields, { id: newOrderFieldId(), systemKey: null, name: uniqueName('Nuevo Campo', fields), isActive: false, isRequired: false, clientNote: '' }]);
  };

  const move = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const from = fields.findIndex((f) => f.id === fromId);
    const to = fields.findIndex((f) => f.id === toId);
    if (from < 0 || to < 0) return;
    const next = [...fields];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  const resetDrag = () => { setDragId(null); setOverId(null); setHandleDownId(null); };

  return (
    <div className="space-y-3">
      {fields.map((field) => (
        <FieldCard
          key={field.id}
          field={field}
          collapsed={collapsed.has(field.id)}
          onToggleCollapsed={() => setCollapsed((prev) => { const n = new Set(prev); n.has(field.id) ? n.delete(field.id) : n.add(field.id); return n; })}
          update={(patch) => updateField(field.id, patch)}
          onDelete={() => {
            if (isSystemOrderField(field)) return;
            onChange(fields.filter((f) => f.id !== field.id));
            if (field.type) onDeleteField(field);
          }}
          isNameTaken={(name) => fields.some((f) => f.id !== field.id && f.name.trim().toLowerCase() === name.trim().toLowerCase())}
          dragHandlers={{
            draggable: handleDownId === field.id,
            onHandleDown: () => setHandleDownId(field.id),
            onHandleUp: () => setHandleDownId(null),
            onDragStart: (e) => { setDragId(field.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', field.id); },
            onDragOver: (e) => { if (dragId && dragId !== field.id) { e.preventDefault(); setOverId(field.id); } },
            onDrop: (e) => { e.preventDefault(); if (dragId) move(dragId, field.id); resetDrag(); },
            onDragEnd: resetDrag,
            isOver: overId === field.id && dragId !== field.id,
          }}
        />
      ))}

      <button
        type="button"
        onClick={addField}
        disabled={hasDraft}
        className="w-full py-3 px-4 border border-dashed border-emerald-600 rounded-lg text-[#1b4d3e] text-sm flex items-center justify-between hover:bg-emerald-50/60 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span>Agregar campo</span>
        <IoAddOutline className="w-5 h-5" />
      </button>
    </div>
  );
};
