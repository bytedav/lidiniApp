import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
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
  IoDownloadOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '../../components/ui/field';
import { FileUpload } from '../../components/ui/file-upload';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Checkbox } from '../../components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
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
  canManageCrmStructure?: boolean;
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
  canManageCrmStructure = true,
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

  const canSaveSegmentBase = useMemo(
    () => !incomplete && segmentName.trim().length > 0 && !saving,
    [incomplete, segmentName, saving]
  );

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

  const canSaveSegment = canSaveSegmentBase;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-[40rem] sm:max-h-[90dvh] sm:rounded-3xl p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-4 sm:px-5 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4 pb-2.5 pr-12">
          <DialogTitle className="text-base font-bold text-slate-900">
            {mode === 'segment' ? 'Nuevo segmento' : 'Filtros avanzados'}
          </DialogTitle>
        </DialogHeader>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-4 space-y-3">
          {mode === 'segment' && (
            <div className="space-y-1">
              <Label htmlFor="crm-segment-name" className="text-sm sm:text-[0.8125rem] font-semibold text-slate-800">
                Nombre del segmento
              </Label>
              <Input
                id="crm-segment-name"
                type="text"
                value={segmentName}
                onChange={(e) => setSegmentName(e.target.value)}
                placeholder="Nombre del segmento"
                autoFocus
                className="h-11 sm:h-9 text-base sm:text-sm rounded-xl border-2 border-[#164e43]/80 focus-visible:border-[#164e43]"
              />
            </div>
          )}

          {/* Condition Groups */}
          {groups.map((group, gIdx) => (
            <div key={group.id} className="flex flex-col sm:flex-row sm:items-start gap-2">
              <div className="sm:w-12 shrink-0 sm:pt-2.5">
                {gIdx === 0 ? (
                  <span className="text-xs font-medium text-slate-500">Donde</span>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => handleToggleGroupOp(gIdx)}
                    className="h-11 min-w-11 sm:min-w-0 sm:h-6 rounded-full bg-[#ecfdf5] border-emerald-300 text-[#164e43] font-bold hover:bg-emerald-100 select-none"
                  >
                    <span>{group.logicOp === 'OR' ? 'O' : 'Y'}</span>
                    <span className="text-xs sm:text-[0.625rem]">⇄</span>
                  </Button>
                )}
              </div>

              <div className="flex-1 rounded-2xl border border-slate-200/90 bg-slate-50/40 p-2.5 sm:p-3 space-y-2">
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
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => handleToggleConditionOp(gIdx, cIdx)}
                            title="Cambiar entre Y / O"
                            className="h-11 min-w-11 sm:min-w-0 sm:h-6 rounded-full bg-[#ecfdf5] border-emerald-300 text-[#164e43] font-bold hover:bg-emerald-100 shrink-0 select-none"
                          >
                            <span>{cond.logicOp === 'OR' ? 'O' : 'Y'}</span>
                            <span className="text-xs sm:text-[0.625rem]">⇄</span>
                          </Button>
                        )}

                        {/* Field selector */}
                        <div className="min-w-[8.75rem] flex-1 sm:flex-initial">
                          <Select
                            value={cond.fieldKey}
                            onValueChange={(val) =>
                              handleUpdateCondition(gIdx, cIdx, { fieldKey: val })
                            }
                          >
                            <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-[0.8125rem] font-medium text-slate-800">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="z-[160]">
                              {allFields.map((f) => (
                                <SelectItem key={f.key} value={f.key}>
                                  {f.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Operator selector */}
                        <div className="min-w-[8.125rem] flex-1 sm:flex-initial">
                          <Select
                            value={cond.operator}
                            onValueChange={(val) =>
                              handleUpdateCondition(gIdx, cIdx, { operator: val })
                            }
                          >
                            <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-[0.8125rem] font-medium text-slate-800">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="z-[160]">
                              {fieldDef.operators.map((op) => (
                                <SelectItem key={op.value} value={op.value}>
                                  {op.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Value Input */}
                        {opDef.requiresValue && (
                          <div className="flex items-center gap-1.5 min-w-[8.75rem] flex-1">
                            {opDef.inputType === 'tag' && tags.length > 0 ? (
                              <div className="w-full">
                                <Select
                                  value={cond.value || undefined}
                                  onValueChange={(val) =>
                                    handleUpdateCondition(gIdx, cIdx, { value: val })
                                  }
                                >
                                  <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-[0.8125rem] text-slate-800">
                                    <SelectValue placeholder="Etiqueta" />
                                  </SelectTrigger>
                                  <SelectContent className="z-[160]">
                                    {tags.map((t) => (
                                      <SelectItem key={t.id} value={t.name}>
                                        {t.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            ) : opDef.inputType === 'optin' ? (
                              <div className="w-full">
                                <Select
                                  value={cond.value || 'confirmado'}
                                  onValueChange={(val) =>
                                    handleUpdateCondition(gIdx, cIdx, { value: val })
                                  }
                                >
                                  <SelectTrigger className="h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-[0.8125rem] text-slate-800">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent className="z-[160]">
                                    <SelectItem value="confirmado">con permiso (formulario)</SelectItem>
                                    <SelectItem value="sin_confirmar">sin confirmar</SelectItem>
                                    <SelectItem value="de_baja">de baja</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            ) : (
                              <Input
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
                                className="h-11 sm:h-9 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-white text-base sm:text-[0.8125rem] tabular-nums"
                              />
                            )}
                          </div>
                        )}

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveCondition(gIdx, cIdx)}
                          aria-label="Eliminar condición"
                          className="h-11 w-11 sm:h-8 sm:w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddCondition(gIdx)}
                  className="h-11 sm:h-8 gap-1.5 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-sm sm:text-[0.8125rem] font-semibold text-slate-800 select-none"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Agregar condición</span>
                </Button>
              </div>
            </div>
          ))}

          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddGroup}
              className="h-11 sm:h-8 gap-1.5 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-sm sm:text-[0.8125rem] font-semibold text-slate-800 select-none"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar grupo</span>
            </Button>
          </div>

          {incomplete && (
            <p className="text-xs text-slate-500">
              Completa las condiciones vacías antes de continuar.
            </p>
          )}

          {mode === 'segment' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm sm:text-[0.8125rem] text-slate-700 tabular-nums">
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
        <DialogFooter className="px-4 sm:px-5 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-3 border-t border-slate-100 flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-2 bg-white">
          <div className="flex flex-col sm:flex-row">
            {mode === 'filter' && hasActiveFilter && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClearFilter();
                  onClose();
                }}
                className="h-11 sm:h-9 w-full sm:w-auto rounded-xl text-sm sm:text-[0.8125rem] font-semibold text-slate-600 select-none"
              >
                Limpiar filtro
              </Button>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:ml-auto">
            {mode === 'filter' || !canManageCrmStructure ? (
              <>
                {canManageCrmStructure && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onSwitchToSegmentMode(groups, groupOperator)}
                    className="h-11 sm:h-9 w-full sm:w-auto rounded-xl border-slate-200 text-sm sm:text-[0.8125rem] font-semibold text-slate-800 whitespace-nowrap select-none"
                  >
                    Crear segmento
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={incomplete}
                  onClick={() => {
                    onApplyFilter(groups, groupOperator);
                    onClose();
                  }}
                  className="h-11 sm:h-9 w-full sm:w-auto rounded-xl bg-[#164e43] hover:bg-[#123e35] text-sm sm:text-[0.8125rem] font-semibold text-white whitespace-nowrap select-none"
                >
                  Aplicar filtro
                </Button>
              </>
            ) : (
              <Button
                type="button"
                disabled={!canSaveSegment}
                onClick={() => void onSaveSegment(segmentName.trim(), groups, groupOperator)}
                className="h-11 sm:h-9 w-full sm:w-auto px-5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-sm sm:text-[0.8125rem] font-semibold text-white whitespace-nowrap select-none"
              >
                {saving ? 'Guardando...' : 'Guardar'}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-[30rem] sm:rounded-3xl p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-4 sm:px-5 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-5 pb-2.5 pr-12 border-b border-slate-100 sm:border-0">
          <DialogTitle className="text-base font-bold text-slate-900">Crear contacto</DialogTitle>
          <DialogDescription className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
            Pasa por la misma validación que la importación: teléfono con código de país.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 sm:py-0 space-y-2.5">
            <Field className="gap-1">
              <FieldLabel htmlFor="crm-create-phone" className="text-sm sm:text-[0.8125rem] font-semibold text-slate-800">
                Teléfono
              </FieldLabel>
              <Input
                id="crm-create-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="+51 987 654 321"
                autoFocus
                className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-2 border-[#164e43]/75 focus-visible:border-[#164e43]"
              />
              <FieldDescription className="text-xs text-slate-500 leading-snug">
                Escribe el teléfono en formato internacional, con + y código de país: +51987654321.
              </FieldDescription>
            </Field>

            <Field className="gap-1">
              <FieldLabel htmlFor="crm-create-name" className="text-sm sm:text-[0.8125rem] font-semibold text-slate-800">
                Nombre
              </FieldLabel>
              <Input
                id="crm-create-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:border-[#164e43]"
              />
            </Field>

            <Field className="gap-1">
              <FieldLabel htmlFor="crm-create-email" className="text-sm sm:text-[0.8125rem] font-semibold text-slate-800">
                Email
              </FieldLabel>
              <Input
                id="crm-create-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:border-[#164e43]"
              />
            </Field>

            <Field className="gap-1">
              <FieldLabel htmlFor="crm-create-tags" className="text-sm sm:text-[0.8125rem] font-semibold text-slate-800">
                Etiquetas
              </FieldLabel>
              <Input
                id="crm-create-tags"
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="vip|mayorista"
                className="h-11 sm:h-10 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:border-[#164e43]"
              />
            </Field>

            {error && (
              <FieldError className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </FieldError>
            )}
          </div>

          <DialogFooter className="px-4 sm:px-5 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 sm:pt-4 border-t border-slate-100 sm:border-0 bg-white">
            <Button
              type="submit"
              disabled={!phoneCheck.valid || saving}
              className="w-full sm:w-auto h-11 sm:h-9 px-5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-sm sm:text-[0.8125rem] font-semibold text-white select-none"
            >
              {saving ? 'Creando...' : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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

  const csvPreviewScrollRef = useRef<HTMLDivElement | null>(null);
  const csvPreviewVirtualizer = useVirtualizer({
    count: open ? parsedRows.length : 0,
    getScrollElement: () => csvPreviewScrollRef.current,
    estimateSize: () => 36,
    overscan: 8,
    getItemKey: (idx) => parsedRows[idx]?.rowNumber ?? idx,
  });
  const csvPreviewVirtualItems = open ? csvPreviewVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!open || parsedRows.length === 0) return;
    const raf = window.requestAnimationFrame(() => csvPreviewVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [open, parsedRows.length, csvPreviewVirtualizer]);

  const handleCsvFileAccepted = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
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

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-[37.5rem] sm:max-h-[90dvh] sm:rounded-3xl p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-4 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] sm:py-3 pb-2.5 pr-12 border-b border-slate-100">
          <DialogTitle className="text-base font-bold text-slate-900">
            Importar contactos desde CSV
          </DialogTitle>
          <DialogDescription className="hidden md:block text-xs text-slate-500 mt-0.5">
            Usa teléfono en formato internacional (+51987654321). Etiquetas separadas por |
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          <div className="flex justify-end">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={downloadSampleCsvTemplate}
              className="gap-1.5 h-auto min-h-11 sm:min-h-0 px-1 py-0 text-xs font-semibold text-[#164e43]"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>Descargar plantilla CSV</span>
            </Button>
          </div>

          <FileUpload
            accept=".csv,text/csv"
            multiple={false}
            maxFiles={1}
            maxSize={5 * 1024 * 1024}
            title="Suelta tu archivo .csv aquí"
            description="Solo archivos .csv hasta 5 MB, o pega el contenido abajo"
            browseLabel="Subir archivo .csv"
            onFilesAccepted={handleCsvFileAccepted}
          />

          <Textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={5}
            placeholder={'telefono,nombre,email,pais,idioma,etiquetas\n+51987654321,María Gómez,maria@ejemplo.com,Perú,Español,vip|mayorista'}
            className="rounded-2xl border-slate-200 focus-visible:border-[#164e43] text-base sm:text-xs font-mono resize-y"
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
              <div ref={csvPreviewScrollRef} className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200 text-xs">
                {csvPreviewVirtualItems.length > 0 ? (
                  <div
                    style={{
                      height: `${csvPreviewVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {csvPreviewVirtualItems.map((vi) => {
                      const row = parsedRows[vi.index];
                      if (!row) return null;
                      return (
                        <div
                          key={row.rowNumber}
                          data-index={vi.index}
                          ref={csvPreviewVirtualizer.measureElement}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${vi.start}px)`,
                          }}
                          className="px-3.5 py-2 flex items-center justify-between gap-3 bg-white border-b border-slate-100"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">
                              {row.name || 'Sin nombre'}
                            </span>{' '}
                            <span className="text-slate-500 tabular-nums">{row.phone || '—'}</span>
                          </div>
                          {row.valid ? (
                            <Badge variant="success" appearance="light" size="sm" className="shrink-0">
                              Válido
                            </Badge>
                          ) : (
                            <Badge variant="destructive" appearance="light" size="sm" className="shrink-0">
                              Sin código +
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {parsedRows.slice(0, 20).map((row) => (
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
                          <Badge variant="success" appearance="light" size="sm" className="shrink-0">
                            Válido
                          </Badge>
                        ) : (
                          <Badge variant="destructive" appearance="light" size="sm" className="shrink-0">
                            Sin código +
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="px-4 sm:px-5 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-3 border-t border-slate-100 flex-col-reverse sm:flex-row gap-2 bg-white">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="w-full sm:w-auto h-11 sm:h-9 rounded-xl border-slate-200 text-sm sm:text-xs font-semibold text-slate-700 select-none"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={validRows.length === 0 || importing}
            onClick={() => void handleImportSubmit()}
            className="w-full sm:w-auto h-11 sm:h-9 px-5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-sm sm:text-xs font-semibold text-white select-none"
          >
            {importing ? 'Importando...' : `Importar (${validRows.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/* ============================================================================
   4. COLUMNS / CAMPOS MANAGER MODAL ("Campos" & "+ Columna")
   ============================================================================ */

interface ColumnsManagerModalProps {
  open: boolean;
  focusNewColumn?: boolean;
  canManageCrmStructure?: boolean;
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
  canManageCrmStructure = true,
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

  const builtInCols: Array<{ key: keyof TableColumnVisibility; label: string }> = [
    { key: 'ordersCount', label: 'Compras' },
    { key: 'lastOrderAt', label: 'Última compra' },
    { key: 'nextRepurchaseAt', label: 'Recompra prevista' },
    { key: 'optIn', label: 'Opt-in' },
    { key: 'tags', label: 'Etiquetas' },
  ];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCrmStructure || !label.trim() || creating) return;
    setCreating(true);
    const ok = await onCreateColumn(label.trim(), fieldType);
    setCreating(false);
    if (ok) {
      setLabel('');
      setFieldType('text');
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-[28.75rem] sm:max-h-[90dvh] sm:rounded-3xl p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-4 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] sm:py-3 pb-2.5 pr-12 border-b border-slate-100">
          <DialogTitle className="text-base font-bold text-slate-900">
            Campos y columnas
          </DialogTitle>
          <DialogDescription className="hidden md:block text-xs text-slate-500 mt-0.5">
            Personaliza las columnas visibles o agrega campos propios por contacto.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 space-y-3.5">
          <div className="space-y-1.5">
            <span className="text-xs sm:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
              Columnas del sistema
            </span>
            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {builtInCols.map((col) => {
                const checked = visibility[col.key];
                return (
                  <label
                    key={col.key}
                    className="w-full min-h-11 sm:min-h-0 px-3.5 py-2 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="text-sm sm:text-[0.8125rem] font-medium text-slate-800">{col.label}</span>
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() =>
                        onChangeVisibility({ ...visibility, [col.key]: !checked })
                      }
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs sm:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
              Campos personalizados ({customFields.length})
            </span>
            {customFields.length > 0 ? (
              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {customFields.map((cf) => (
                  <div
                    key={cf.id}
                    className="min-h-11 sm:min-h-0 px-3.5 py-1.5 sm:py-2 flex items-center justify-between gap-2 bg-white"
                  >
                    <label
                      className={`flex items-center gap-2.5 flex-1 text-left min-w-0 ${
                        canManageCrmStructure ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <Checkbox
                        checked={cf.isVisible}
                        disabled={!canManageCrmStructure}
                        onCheckedChange={() => {
                          if (!canManageCrmStructure) return;
                          void onToggleCustomVisibility(cf.id, !cf.isVisible);
                        }}
                      />
                      <span className="text-sm sm:text-[0.84375rem] font-medium text-slate-800 truncate">
                        {cf.label}
                      </span>
                    </label>
                    {canManageCrmStructure && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => void onDeleteColumn(cf.id)}
                        aria-label={`Eliminar columna ${cf.label}`}
                        className="h-11 w-11 sm:h-7 sm:w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 px-1">
                Aún no hay columnas personalizadas (ej. Cumpleaños, RUC, Distrito).
              </p>
            )}
          </div>

          {canManageCrmStructure ? (
            <form onSubmit={handleAdd} className="space-y-2.5 pt-2 border-t border-slate-100">
              <span className="text-xs sm:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
                Nueva columna
              </span>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="text"
                  autoFocus={focusNewColumn}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Ej. Ciudad, RUC, Tipo cliente"
                  className="flex-1 h-11 sm:h-9 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:border-[#164e43]"
                />
                <Select
                  value={fieldType}
                  onValueChange={(val) => setFieldType(val as 'text' | 'number' | 'date')}
                >
                  <SelectTrigger className="w-full sm:w-[7.5rem] h-11 sm:h-9 rounded-xl border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[160]">
                    <SelectItem value="text">Texto</SelectItem>
                    <SelectItem value="number">Número</SelectItem>
                    <SelectItem value="date">Fecha</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="submit"
                disabled={!label.trim() || creating}
                className="w-full h-11 sm:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-sm sm:text-xs font-semibold text-white select-none"
              >
                {creating ? 'Agregando...' : 'Agregar columna'}
              </Button>
            </form>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-500">
              Solo un Propietario o Admin puede crear, ocultar o eliminar campos personalizados del negocio.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ============================================================================
   5. GUIDE MODAL ("Ver guía")
   ============================================================================ */

export const CrmGuideModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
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
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-[calc(100%-2rem)] max-w-[30rem] rounded-2xl sm:rounded-3xl p-4 sm:p-5 space-y-3">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-base font-bold text-slate-900">
            Guía de Contactos CRM
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          {tips.map((t) => (
            <div key={t.title} className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
              <p className="text-sm sm:text-[0.8125rem] font-bold text-[#164e43]">{t.title}</p>
              <p className="text-xs text-slate-600 mt-0.5 leading-snug">{t.body}</p>
            </div>
          ))}
        </div>

        <DialogFooter className="pt-0.5">
          <Button
            type="button"
            size="sm"
            onClick={onClose}
            className="w-full sm:w-auto h-11 sm:h-9 px-5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm sm:text-xs font-semibold select-none"
          >
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
