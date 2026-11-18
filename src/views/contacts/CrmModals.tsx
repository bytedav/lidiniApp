import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ContactCustomFieldDTO,
  ContactFilterCondition,
  ContactFilterGroup,
  ContactLogicOp,
  ContactTagDTO,
  CrmContact,
} from '../../types';
import {
  IoAddOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoDownloadOutline,
  IoTrashOutline,
} from '../../components/Icons';
import {
  downloadSampleCsvTemplate,
  parseContactsCsvText,
  ParsedCsvContactRow,
  validateInternationalPhone,
} from '../../services/contactService';
import {
  countWhatsappReachable,
  createEmptyCondition,
  createEmptyGroup,
  evaluateFilterGroups,
  getAllFilterFields,
  getFieldDef,
  getOperatorDef,
  hasIncompleteConditions,
} from './segmentEngine';

export interface TableColumnVisibility {
  ordersCount: boolean;
  lastOrderAt: boolean;
  nextRepurchaseAt: boolean;
  optIn: boolean;
  tags: boolean;
}

/* ============================================================================
   1. ADVANCED FILTER MODAL & NEW SEGMENT MODAL (Zero Purple - Brand Emerald)
   ============================================================================ */

interface FilterSegmentModalProps {
  open: boolean;
  mode: 'filter' | 'segment';
  contacts: CrmContact[];
  tags: ContactTagDTO[];
  customFields: ContactCustomFieldDTO[];
  initialGroups: ContactFilterGroup[];
  initialGroupOperator: ContactLogicOp;
  initialSegmentName?: string;
  hasActiveFilter?: boolean;
  saving?: boolean;
  onClose: () => void;
  onSwitchToSegmentMode: (groups: ContactFilterGroup[], groupOperator: ContactLogicOp) => void;
  onApplyFilter: (groups: ContactFilterGroup[], groupOperator: ContactLogicOp) => void;
  onClearFilter: () => void;
  onSaveSegment: (
    name: string,
    groups: ContactFilterGroup[],
    groupOperator: ContactLogicOp
  ) => Promise<void>;
}

export const AdvancedFilterModal: React.FC<FilterSegmentModalProps> = ({
  open,
  mode,
  contacts,
  tags,
  customFields,
  initialGroups,
  initialGroupOperator,
  initialSegmentName = '',
  hasActiveFilter = false,
  saving = false,
  onClose,
  onSwitchToSegmentMode,
  onApplyFilter,
  onClearFilter,
  onSaveSegment,
}) => {
  const [groups, setGroups] = useState<ContactFilterGroup[]>(() =>
    initialGroups.length > 0 ? initialGroups : []
  );
  const [groupOperator, setGroupOperator] = useState<ContactLogicOp>(initialGroupOperator);
  const [segmentName, setSegmentName] = useState(initialSegmentName);

  // Keep synced when modal opens cleanly
  React.useEffect(() => {
    if (open) {
      setGroups(initialGroups.map((g) => ({ ...g, conditions: g.conditions.map((c) => ({ ...c })) })));
      setGroupOperator(initialGroupOperator);
      setSegmentName(initialSegmentName);
    }
  }, [open, initialGroups, initialGroupOperator, initialSegmentName]);

  const allFields = useMemo(() => getAllFilterFields(customFields), [customFields]);
  const incomplete = useMemo(
    () => hasIncompleteConditions(groups, customFields),
    [groups, customFields]
  );

  const liveMatchPreview = useMemo(() => {
    if (incomplete || groups.length === 0) return null;
    const matched = contacts.filter((c) => evaluateFilterGroups(c, groups, groupOperator));
    return {
      total: matched.length,
      whatsapp: countWhatsappReachable(matched),
    };
  }, [contacts, groups, groupOperator, incomplete]);

  if (!open || typeof document === 'undefined') return null;

  const handleAddGroup = () => {
    setGroups((prev) => [...prev, createEmptyGroup('tag')]);
  };

  const handleToggleGroupOp = (groupIndex: number) => {
    setGroups((prev) =>
      prev.map((g, idx) =>
        idx === groupIndex ? { ...g, logicOp: g.logicOp === 'AND' ? 'OR' : 'AND' } : g
      )
    );
    if (groupIndex === 1) {
      setGroupOperator((o) => (o === 'AND' ? 'OR' : 'AND'));
    }
  };

  const handleAddCondition = (groupIndex: number) => {
    setGroups((prev) =>
      prev.map((g, idx) =>
        idx === groupIndex
          ? { ...g, conditions: [...g.conditions, createEmptyCondition('email')] }
          : g
      )
    );
  };

  const handleRemoveCondition = (groupIndex: number, condIndex: number) => {
    setGroups((prev) => {
      const next = prev
        .map((g, idx) => {
          if (idx !== groupIndex) return g;
          return { ...g, conditions: g.conditions.filter((_, cIdx) => cIdx !== condIndex) };
        })
        .filter((g) => g.conditions.length > 0);
      return next;
    });
  };

  const handleUpdateCondition = (
    groupIndex: number,
    condIndex: number,
    patch: Partial<ContactFilterCondition>
  ) => {
    setGroups((prev) =>
      prev.map((g, idx) => {
        if (idx !== groupIndex) return g;
        return {
          ...g,
          conditions: g.conditions.map((c, cIdx) => {
            if (cIdx !== condIndex) return c;
            const updated = { ...c, ...patch };
            if (patch.fieldKey && patch.fieldKey !== c.fieldKey) {
              const fDef = getFieldDef(patch.fieldKey, customFields);
              updated.operator = fDef.operators[0].value;
              updated.value =
                fDef.key === 'optInStatus'
                  ? 'confirmado'
                  : fDef.operators[0].inputType === 'number'
                    ? '1'
                    : '';
            }
            if (patch.operator && patch.operator !== c.operator) {
              const opDef = getOperatorDef(updated.fieldKey, patch.operator, customFields);
              if (!opDef.requiresValue) updated.value = '';
            }
            return updated;
          }),
        };
      })
    );
  };

  const handleToggleConditionOp = (groupIndex: number, condIndex: number) => {
    setGroups((prev) =>
      prev.map((g, idx) =>
        idx === groupIndex
          ? {
              ...g,
              conditions: g.conditions.map((c, cIdx) =>
                cIdx === condIndex ? { ...c, logicOp: c.logicOp === 'AND' ? 'OR' : 'AND' } : c
              ),
            }
          : g
      )
    );
  };

  const canSaveSegment = !incomplete && segmentName.trim().length > 0 && !saving;

  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[640px] max-h-[90dvh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <h3 className="text-[17px] font-bold text-slate-900">
            {mode === 'segment' ? 'Nuevo segmento' : 'Filtros avanzados'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 pb-5 space-y-4">
          {mode === 'segment' && (
            <div className="space-y-1.5">
              <label className="block text-[13px] font-semibold text-slate-800">
                Nombre del segmento
              </label>
              <input
                type="text"
                value={segmentName}
                onChange={(e) => setSegmentName(e.target.value)}
                placeholder="Nombre del segmento"
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#164e43]/80 focus:border-[#164e43] bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors"
              />
            </div>
          )}

          {/* Condition Groups */}
          {groups.map((group, gIdx) => (
            <div key={group.id} className="flex flex-col sm:flex-row sm:items-start gap-2.5">
              <div className="sm:w-12 shrink-0 sm:pt-3">
                {gIdx === 0 ? (
                  <span className="text-xs font-medium text-slate-500">Donde</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleToggleGroupOp(gIdx)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ecfdf5] border border-emerald-300 text-[#164e43] text-xs font-bold cursor-pointer hover:bg-emerald-100 transition-colors"
                  >
                    <span>{group.logicOp === 'OR' ? 'O' : 'Y'}</span>
                    <span className="text-[10px]">⇄</span>
                  </button>
                )}
              </div>

              <div className="flex-1 rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-2.5">
                {group.conditions.map((cond, cIdx) => {
                  const fieldDef = getFieldDef(cond.fieldKey, customFields);
                  const opDef = getOperatorDef(cond.fieldKey, cond.operator, customFields);
                  return (
                    <div key={cond.id} className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {cIdx === 0 ? (
                          <span className="text-xs font-medium text-slate-500 w-10 shrink-0">
                            Donde
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleConditionOp(gIdx, cIdx)}
                            title="Cambiar entre Y / O"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ecfdf5] border border-emerald-300 text-[#164e43] text-xs font-bold cursor-pointer hover:bg-emerald-100 transition-colors shrink-0"
                          >
                            <span>{cond.logicOp === 'OR' ? 'O' : 'Y'}</span>
                            <span className="text-[10px]">⇄</span>
                          </button>
                        )}

                        {/* Field selector */}
                        <div className="relative min-w-[140px] flex-1 sm:flex-initial">
                          <select
                            value={cond.fieldKey}
                            onChange={(e) =>
                              handleUpdateCondition(gIdx, cIdx, { fieldKey: e.target.value })
                            }
                            className="w-full appearance-none pl-3 pr-8 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-[13px] font-medium text-slate-800 outline-none cursor-pointer"
                          >
                            {allFields.map((f) => (
                              <option key={f.key} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                          <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        {/* Operator selector */}
                        <div className="relative min-w-[130px] flex-1 sm:flex-initial">
                          <select
                            value={cond.operator}
                            onChange={(e) =>
                              handleUpdateCondition(gIdx, cIdx, { operator: e.target.value })
                            }
                            className="w-full appearance-none pl-3 pr-8 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-[13px] font-medium text-slate-800 outline-none cursor-pointer"
                          >
                            {fieldDef.operators.map((op) => (
                              <option key={op.value} value={op.value}>
                                {op.label}
                              </option>
                            ))}
                          </select>
                          <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        {/* Value Input */}
                        {opDef.requiresValue && (
                          <div className="flex items-center gap-1.5 min-w-[140px] flex-1">
                            {opDef.inputType === 'tag' && tags.length > 0 ? (
                              <div className="relative w-full">
                                <select
                                  value={cond.value}
                                  onChange={(e) =>
                                    handleUpdateCondition(gIdx, cIdx, { value: e.target.value })
                                  }
                                  className="w-full appearance-none pl-3 pr-8 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-[13px] text-slate-800 outline-none cursor-pointer"
                                >
                                  <option value="">Etiqueta</option>
                                  {tags.map((t) => (
                                    <option key={t.id} value={t.name}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                              </div>
                            ) : opDef.inputType === 'optin' ? (
                              <div className="relative w-full">
                                <select
                                  value={cond.value || 'confirmado'}
                                  onChange={(e) =>
                                    handleUpdateCondition(gIdx, cIdx, { value: e.target.value })
                                  }
                                  className="w-full appearance-none pl-3 pr-8 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-[13px] text-slate-800 outline-none cursor-pointer"
                                >
                                  <option value="confirmado">con permiso (formulario)</option>
                                  <option value="sin_confirmar">sin confirmar</option>
                                  <option value="de_baja">de baja</option>
                                </select>
                                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                              </div>
                            ) : (
                              <input
                                type={
                                  opDef.inputType === 'number' || opDef.inputType === 'days'
                                    ? 'number'
                                    : 'text'
                                }
                                min={opDef.inputType === 'days' ? 1 : undefined}
                                value={cond.value}
                                onChange={(e) =>
                                  handleUpdateCondition(gIdx, cIdx, { value: e.target.value })
                                }
                                placeholder={
                                  opDef.inputType === 'days'
                                    ? 'Días (ej: 30)'
                                    : opDef.inputType === 'number'
                                      ? '1'
                                      : 'Valor'
                                }
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-[13px] text-slate-900 placeholder:text-slate-400 outline-none tabular-nums"
                              />
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => handleRemoveCondition(gIdx, cIdx)}
                          aria-label="Eliminar condición"
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => handleAddCondition(gIdx)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Agregar condición</span>
                </button>
              </div>
            </div>
          ))}

          <div>
            <button
              type="button"
              onClick={handleAddGroup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar grupo</span>
            </button>
          </div>

          {incomplete && (
            <p className="text-xs text-slate-500">
              Completa las condiciones vacías antes de continuar.
            </p>
          )}

          {mode === 'segment' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-[13px] text-slate-700 tabular-nums">
              {liveMatchPreview ? (
                <span className="font-medium text-slate-900">
                  {liveMatchPreview.total} {liveMatchPreview.total === 1 ? 'contacto' : 'contactos'} · a{' '}
                  {liveMatchPreview.whatsapp} les llega por WhatsApp
                </span>
              ) : (
                <span className="text-slate-400">Agrega condiciones para ver el conteo.</span>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-white">
          <div>
            {mode === 'filter' && hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  onClearFilter();
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Limpiar filtro
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            {mode === 'filter' ? (
              <>
                <button
                  type="button"
                  onClick={() => onSwitchToSegmentMode(groups, groupOperator)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Crear segmento
                </button>
                <button
                  type="button"
                  disabled={incomplete}
                  onClick={() => {
                    onApplyFilter(groups, groupOperator);
                    onClose();
                  }}
                  className={`px-4 py-2 rounded-xl text-[13px] font-semibold text-white transition-colors whitespace-nowrap ${
                    incomplete
                      ? 'bg-[#164e43]/40 cursor-not-allowed'
                      : 'bg-[#164e43] hover:bg-[#123e35] cursor-pointer'
                  }`}
                >
                  Aplicar filtro
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!canSaveSegment}
                onClick={() => void onSaveSegment(segmentName.trim(), groups, groupOperator)}
                className={`px-5 py-2 rounded-xl text-[13px] font-semibold text-white transition-colors whitespace-nowrap ${
                  !canSaveSegment
                    ? 'bg-[#164e43]/40 cursor-not-allowed'
                    : 'bg-[#164e43] hover:bg-[#123e35] cursor-pointer'
                }`}
              >
                {saving ? 'Guardando...' : 'Guardar'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
   2. CREATE CONTACT MODAL (Exact match to screenshot)
   ============================================================================ */

interface CreateContactModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    phone: string;
    name: string;
    email: string;
    tags: string;
  }) => Promise<{ success: boolean; error?: string }>;
}

export const CreateContactModal: React.FC<CreateContactModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (open) {
      setPhone('');
      setName('');
      setEmail('');
      setTags('');
      setError(null);
      setSaving(false);
    }
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const phoneCheck = validateInternationalPhone(phone);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Teléfono inválido.');
      return;
    }
    setError(null);
    setSaving(true);
    const res = await onCreate({
      phone: phoneCheck.e164,
      name: name.trim(),
      email: email.trim(),
      tags: tags.trim(),
    });
    setSaving(false);
    if (res.success) {
      onClose();
    } else {
      setError(res.error || 'No se pudo crear el contacto.');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-[480px] rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 animate-scale-in"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[17px] font-bold text-slate-900">Crear contacto</h3>
            <p className="text-[13px] text-slate-500 mt-1 leading-snug">
              Pasa por la misma validación que la importación: teléfono con código de país.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3.5 pt-1">
          <div className="space-y-1">
            <label className="block text-[13px] font-semibold text-slate-800">Teléfono</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (error) setError(null);
              }}
              placeholder="+51 987 654 321"
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#164e43]/75 focus:border-[#164e43] bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors"
            />
            <p className="text-xs text-slate-500 leading-snug">
              Escribe el teléfono en formato internacional, con + y código de país: +51987654321.
            </p>
          </div>

          <div className="space-y-1">
            <label className="block text-[13px] font-semibold text-slate-800">Nombre</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-sm text-slate-900 outline-none transition-colors"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[13px] font-semibold text-slate-800">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-sm text-slate-900 outline-none transition-colors"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[13px] font-semibold text-slate-800">Etiquetas</label>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="vip|mayorista"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={!phoneCheck.valid || saving}
            className={`px-5 py-2 rounded-xl text-[13px] font-semibold text-white transition-colors ${
              !phoneCheck.valid || saving
                ? 'bg-[#164e43]/40 cursor-not-allowed'
                : 'bg-[#164e43] hover:bg-[#123e35] cursor-pointer'
            }`}
          >
            {saving ? 'Creando...' : 'Crear'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};

/* ============================================================================
   3. IMPORT CSV MODAL
   ============================================================================ */

interface ImportCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (rows: ParsedCsvContactRow[]) => Promise<void>;
}

export const ImportCsvModal: React.FC<ImportCsvModalProps> = ({ open, onClose, onImport }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  React.useEffect(() => {
    if (open) {
      setCsvText('');
      setImporting(false);
    }
  }, [open]);

  const parsedRows = useMemo(() => parseContactsCsvText(csvText), [csvText]);
  const validRows = useMemo(() => parsedRows.filter((r) => r.valid), [parsedRows]);
  const invalidRows = useMemo(() => parsedRows.filter((r) => !r.valid), [parsedRows]);

  if (!open || typeof document === 'undefined') return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleImportSubmit = async () => {
    if (validRows.length === 0 || importing) return;
    setImporting(true);
    try {
      await onImport(validRows);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[600px] max-h-[90dvh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[17px] font-bold text-slate-900">Importar contactos desde CSV</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Usa teléfono en formato internacional (+51987654321). Etiquetas separadas por |
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <IoCloudUploadOutline className="w-4 h-4 text-[#164e43]" />
              <span>Subir archivo .csv</span>
            </button>
            <button
              type="button"
              onClick={downloadSampleCsvTemplate}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>Descargar plantilla CSV</span>
            </button>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={5}
            placeholder={'telefono,nombre,email,pais,idioma,etiquetas\n+51987654321,María Gómez,maria@ejemplo.com,Perú,Español,vip|mayorista'}
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 focus:border-[#164e43] text-xs font-mono text-slate-800 outline-none resize-y"
          />

          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-[#164e43] font-semibold">
                  {validRows.length} listos para importar
                </span>
                {invalidRows.length > 0 && (
                  <span className="text-rose-600 font-semibold">
                    {invalidRows.length} con error (se omitirán)
                  </span>
                )}
              </div>
              <div className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs">
                {parsedRows.slice(0, 50).map((row) => (
                  <div
                    key={row.rowNumber}
                    className="px-3.5 py-2 flex items-center justify-between gap-3 bg-white"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">
                        {row.name || 'Sin nombre'}
                      </span>{' '}
                      <span className="text-slate-500 tabular-nums">{row.phone || '—'}</span>
                    </div>
                    {row.valid ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] font-semibold shrink-0">
                        Válido
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 font-semibold shrink-0">
                        Sin código +
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={validRows.length === 0 || importing}
            onClick={() => void handleImportSubmit()}
            className={`px-5 py-2 rounded-xl text-xs font-semibold text-white transition-colors ${
              validRows.length === 0 || importing
                ? 'bg-[#164e43]/40 cursor-not-allowed'
                : 'bg-[#164e43] hover:bg-[#123e35] cursor-pointer'
            }`}
          >
            {importing ? 'Importando...' : `Importar (${validRows.length})`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
   4. COLUMNS / CAMPOS MANAGER MODAL ("Campos" & "+ Columna")
   ============================================================================ */

interface ColumnsManagerModalProps {
  open: boolean;
  focusNewColumn?: boolean;
  visibility: TableColumnVisibility;
  customFields: ContactCustomFieldDTO[];
  onClose: () => void;
  onChangeVisibility: (next: TableColumnVisibility) => void;
  onCreateColumn: (label: string, fieldType: 'text' | 'number' | 'date') => Promise<boolean>;
  onToggleCustomVisibility: (colId: string, isVisible: boolean) => Promise<void>;
  onDeleteColumn: (colId: string) => Promise<void>;
}

export const ColumnsManagerModal: React.FC<ColumnsManagerModalProps> = ({
  open,
  focusNewColumn = false,
  visibility,
  customFields,
  onClose,
  onChangeVisibility,
  onCreateColumn,
  onToggleCustomVisibility,
  onDeleteColumn,
}) => {
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<'text' | 'number' | 'date'>('text');
  const [creating, setCreating] = useState(false);

  React.useEffect(() => {
    if (open) {
      setLabel('');
      setFieldType('text');
      setCreating(false);
    }
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const builtInCols: Array<{ key: keyof TableColumnVisibility; label: string }> = [
    { key: 'ordersCount', label: 'Compras' },
    { key: 'lastOrderAt', label: 'Última compra' },
    { key: 'nextRepurchaseAt', label: 'Recompra prevista' },
    { key: 'optIn', label: 'Opt-in' },
    { key: 'tags', label: 'Etiquetas' },
  ];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || creating) return;
    setCreating(true);
    const ok = await onCreateColumn(label.trim(), fieldType);
    setCreating(false);
    if (ok) {
      setLabel('');
      setFieldType('text');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[460px] max-h-[90dvh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-[17px] font-bold text-slate-900">Campos y columnas</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Personaliza las columnas visibles o agrega campos propios por contacto.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Columnas del sistema
            </span>
            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {builtInCols.map((col) => {
                const checked = visibility[col.key];
                return (
                  <button
                    key={col.key}
                    type="button"
                    onClick={() => onChangeVisibility({ ...visibility, [col.key]: !checked })}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="text-[13.5px] font-medium text-slate-800">{col.label}</span>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                        checked
                          ? 'bg-[#164e43] border-[#164e43] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Campos personalizados ({customFields.length})
            </span>
            {customFields.length > 0 ? (
              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {customFields.map((cf) => (
                  <div
                    key={cf.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => void onToggleCustomVisibility(cf.id, !cf.isVisible)}
                      className="flex items-center gap-2.5 flex-1 text-left cursor-pointer min-w-0"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          cf.isVisible
                            ? 'bg-[#164e43] border-[#164e43] text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {cf.isVisible && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                      </span>
                      <span className="text-[13.5px] font-medium text-slate-800 truncate">
                        {cf.label}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteColumn(cf.id)}
                      aria-label={`Eliminar columna ${cf.label}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 px-1">
                Aún no has creado columnas personalizadas (ej. Cumpleaños, RUC, Distrito).
              </p>
            )}
          </div>

          <form onSubmit={handleAdd} className="space-y-2.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Nueva columna
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                autoFocus={focusNewColumn}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej. Ciudad, RUC, Tipo cliente"
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
              />
              <select
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value as 'text' | 'number' | 'date')}
                className="px-3 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-xs font-medium text-slate-700 outline-none cursor-pointer"
              >
                <option value="text">Texto</option>
                <option value="number">Número</option>
                <option value="date">Fecha</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={!label.trim() || creating}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold text-white transition-colors ${
                !label.trim() || creating
                  ? 'bg-[#164e43]/40 cursor-not-allowed'
                  : 'bg-[#164e43] hover:bg-[#123e35] cursor-pointer'
              }`}
            >
              {creating ? 'Agregando...' : 'Agregar columna'}
            </button>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
   5. GUIDE MODAL ("Ver guía")
   ============================================================================ */

export const CrmGuideModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  if (!open || typeof document === 'undefined') return null;
  const tips = [
    {
      title: '1. Base única sincronizada',
      body: 'Cada cliente que conversa por WhatsApp o realiza un pedido en tu catálogo aparece aquí automáticamente con su historial de compras y ticket promedio.',
    },
    {
      title: '2. Permiso (Opt-in) de WhatsApp',
      body: 'Los contactos con estado "✓ formulario" otorgaron permiso explícito para recibir novedades. Desde el detalle puedes marcar o dar de baja un contacto.',
    },
    {
      title: '3. Segmentos inteligentes y filtros',
      body: 'Usa segmentos predefinidos como Tus mejores clientes, Vence ciclo o VIP, o guarda tus propios filtros avanzados con condiciones Y / O.',
    },
    {
      title: '4. Etiquetas compartidas',
      body: 'Las etiquetas agregadas en Contactos se reflejan al instante en Conversaciones para que tu equipo identifique a clientes VIP o mayoristas.',
    },
  ];
  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[480px] rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[17px] font-bold text-slate-900">Guía de Contactos CRM</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          {tips.map((t) => (
            <div key={t.title} className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3.5">
              <p className="text-[13px] font-bold text-[#164e43]">{t.title}</p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{t.body}</p>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
