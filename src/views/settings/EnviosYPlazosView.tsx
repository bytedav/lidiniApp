import React, { useEffect, useMemo, useState } from 'react';
import {
  CALLAO_DISTRICTS,
  LIMA_METROPOLITANA_DISTRICTS,
  LIMA_PROVINCIAS,
  PERU_OTHER_DEPARTMENTS,
  PROVINCIAS_DEPARTAMENTOS,
} from '../../data/peruRegions';
import {
  IoAddOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoHelpCircleOutline,
  IoPencilOutline,
  IoSearchOutline,
  IoTrashOutline,
} from '../../components/Icons';
import {
  createDefaultDeliveryType,
  DEFAULT_COURIER_NAMES,
  DEFAULT_PICKUP_HOURS,
  derivePickupDaysMode,
} from '../../mockData';
import {
  ConfiguracionSubTab,
  MinimumOrderConfig,
  PickupDaySchedule,
  ShippingCostMode,
  ShippingDeliveryDaysMode,
  ShippingDeliveryTemplate,
  ShippingDeliveryType,
  ShippingRequiredFieldKey,
  ShippingZone,
  StoreSettings,
} from '../../types';
import { notifyAction } from '../../components/ActionToast';
import { SaveSyncStatus, SellerPageHeader } from './SellerPageHeader';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import { formatPriceNumber } from '../../utils/formatMoney';
import { Button } from '../../components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../components/ui/collapsible';
import { Field, FieldDescription, FieldLabel } from '../../components/ui/field';
import { Input } from '../../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '../../components/ui/input-group';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { Checkbox } from '../../components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '../../components/ui/sheet';

interface EnviosYPlazosViewProps {
  zones: ShippingZone[];
  setZones: React.Dispatch<React.SetStateAction<ShippingZone[]>>;
  minOrder: MinimumOrderConfig;
  onChangeMinOrder: (next: MinimumOrderConfig) => void;
  lastPublishedAt?: string;
  saveStatus: SaveSyncStatus;
  hasPendingChanges: boolean;
  onPublish: () => void | Promise<void>;
  settings: StoreSettings;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  markDirty: () => void;
  collapseSignal?: number;
}

const DELIVERY_TEMPLATE_LABELS: Record<ShippingDeliveryTemplate, string> = {
  motorizado: 'Motorizado',
  olva: 'Olva Courier',
  shalom: 'Shalom',
  recojo_tienda: 'Recojo en tienda',
  personalizado: 'Personalizado / Otro',
};

const TIME_OPTIONS: string[] = (() => {
  const list: string[] = [];
  for (let h = 0; h < 24; h++) {
    const hh = String(h).padStart(2, '0');
    list.push(`${hh}:00`);
    list.push(`${hh}:30`);
  }
  return list;
})();

const CUTOFF_TIME_OPTIONS = ['Sin hora de corte', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];

const REQUIRED_FIELDS_META: Array<{ key: ShippingRequiredFieldKey; label: string }> = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'telefono', label: 'Teléfono' },
  { key: 'correo', label: 'Correo' },
  { key: 'dni', label: 'DNI' },
  { key: 'direccion', label: 'Dirección' },
  { key: 'ciudad_departamento', label: 'Ciudad y departamento' },
  { key: 'ubicacion', label: 'Ubicación' },
  { key: 'agencia_recojo', label: 'Agencia de recojo' },
];

const formatAutoPickupPromise = (
  val: string = '2',
  unit: 'minutos' | 'horas' | 'días' = 'horas',
  cutoff: string = 'Sin hora de corte'
): string => {
  const cleanNum = (val || '2').trim() || '2';
  const base = `Tu pedido queda listo en ${cleanNum} ${unit} dentro de nuestro horario de atención.`;
  if (cutoff && cutoff !== 'Sin hora de corte') {
    return `${base} Pedidos después de las ${cutoff} quedan listos al día siguiente.`;
  }
  return base;
};

interface ZoneStatusDropdownProps {
  isActive: boolean;
  disabled?: boolean;
  onChange: (active: boolean) => void;
}

const ZoneStatusDropdown: React.FC<ZoneStatusDropdownProps> = ({ isActive, disabled = false, onChange }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button
        type="button"
        variant="outline"
        size="xs"
        disabled={disabled}
        onClick={(e) => e.stopPropagation()}
        className={`relative before:absolute before:-inset-y-1.5 before:inset-x-0 md:before:hidden h-8 md:h-7 px-3 rounded-full text-xs md:text-[0.78125rem] font-semibold border-transparent select-none active:scale-[0.98] ${
          isActive
            ? 'bg-[#dcfce7] text-[#15803d] hover:bg-[#bbf7d0]/80 hover:text-[#15803d]'
            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-700'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${isActive ? 'bg-[#16a34a]' : 'bg-slate-400'}`}
        />
        <span>{isActive ? 'Activo' : 'Pausado'}</span>
        <IoChevronDownOutline className="w-3.5 h-3.5 opacity-80" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-36 max-w-[calc(100vw-1.5rem)]" onClick={(e) => e.stopPropagation()}>
      <DropdownMenuItem
        onClick={() => onChange(true)}
        className={isActive ? 'font-semibold text-[#15803d]' : ''}
      >
        <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
        <span>Activo</span>
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => onChange(false)}
        className={!isActive ? 'font-semibold text-slate-900' : ''}
      >
        <span className="w-2 h-2 rounded-full bg-slate-400" />
        <span>Pausado</span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

interface DeliveryTypeCardProps {
  index: number;
  item: ShippingDeliveryType;
  /** true: el tipo de envío se muestra resumido y se despliega con "Editar". */
  startCollapsed?: boolean;
  canEdit?: boolean;
  collapseSignal?: number;
  onChange: (updated: ShippingDeliveryType) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const DeliveryTypeCard: React.FC<DeliveryTypeCardProps> = ({
  index,
  item,
  startCollapsed = false,
  canEdit = true,
  collapseSignal = 0,
  onChange,
  onDuplicate,
  onDelete,
}) => {
  const [costOpen, setCostOpen] = useState(true);
  const [scheduleOpen, setScheduleOpen] = useState(true);
  const [pickupPointOpen, setPickupPointOpen] = useState(true);
  const [pickupHoursOpen, setPickupHoursOpen] = useState(true);
  const [pickupLeadOpen, setPickupLeadOpen] = useState(true);
  const [paymentOpen, setPaymentOpen] = useState(true);
  const [requiredOpen, setRequiredOpen] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(Boolean(item.additionalRules));
  const [showFreeFromHelp, setShowFreeFromHelp] = useState(false);
  const [showOtherScheduleHelp, setShowOtherScheduleHelp] = useState(false);
  const [pickupAddressTouched, setPickupAddressTouched] = useState(false);

  const isPickup = item.template === 'recojo_tienda';
  const pickupHours: PickupDaySchedule[] = useMemo(
    () => (item.pickupHours && item.pickupHours.length > 0 ? item.pickupHours : DEFAULT_PICKUP_HOURS),
    [item.pickupHours]
  );

  const safeChange = (updated: ShippingDeliveryType) => {
    if (!canEdit) return;
    onChange(updated);
  };

  const updateField = <K extends keyof ShippingDeliveryType>(key: K, value: ShippingDeliveryType[K]) => {
    if (!canEdit) return;
    safeChange({ ...item, [key]: value });
  };

  const handleTemplateChange = (nextTpl: ShippingDeliveryTemplate) => {
    if (!canEdit) return;
    const templateDefaults = createDefaultDeliveryType(nextTpl);
    const keepPayment = Boolean(item.paymentAhead || item.paymentOnDelivery);
    safeChange({
      ...templateDefaults,
      id: item.id,
      isReady: item.isReady,
      ...(nextTpl === 'recojo_tienda'
        ? { deliverySchedules: [], otherSchedulesNote: '' }
        : {}),
      ...(keepPayment
        ? {
            paymentAhead: Boolean(item.paymentAhead),
            paymentOnDelivery: item.paymentAhead ? false : Boolean(item.paymentOnDelivery),
            allowPartialPayments: item.paymentAhead ? Boolean(item.allowPartialPayments) : false,
            partialPaymentUnit: item.partialPaymentUnit,
            partialPaymentMin: item.partialPaymentMin,
          }
        : {}),
      additionalRules: item.additionalRules,
    });
  };

  const copyMondayToOpenDays = () => {
    if (!canEdit) return;
    const monday = pickupHours.find((d) => d.day === 'Lun');
    if (!monday) return;
    const next = pickupHours.map((d) => {
      if (!d.isOpen || d.day === 'Lun') return d;
      return {
        ...d,
        slots: monday.slots.map((s, idx) => ({
          id: `pk-${d.day.toLowerCase()}-${Date.now()}-${idx}`,
          open: s.open,
          close: s.close,
        })),
      };
    });
    updateField('pickupHours', next);
    notifyAction('Horario del lunes copiado a todos los días abiertos', 'success');
  };

  const toggleRequiredField = (key: ShippingRequiredFieldKey) => {
    const exists = item.requiredFields.includes(key);
    const next = exists
      ? item.requiredFields.filter((f) => f !== key)
      : [...item.requiredFields, key];
    updateField('requiredFields', next);
  };

  // Note: clicking "Listo" collapses the body cleanly to preview summary, clicking again expands!
  const [bodyCollapsed, setBodyCollapsed] = useState(startCollapsed);

  useEffect(() => {
    if (!collapseSignal) return;
    setBodyCollapsed(true);
    setRulesOpen(false);
    setShowFreeFromHelp(false);
    setShowOtherScheduleHelp(false);
  }, [collapseSignal]);

  const pickupAddressMissing = isPickup && (!item.pickupAddress || !item.pickupAddress.trim());

  const collapsedSummary = useMemo(() => {
    const parts: string[] = [];
    if (isPickup) {
      if (item.pickupPointName?.trim()) {
        parts.push(item.pickupPointName.trim());
      } else if (item.pickupAddress?.trim()) {
        parts.push(item.pickupAddress.trim());
      }
      if (item.pickupReadyValue) {
        parts.push(`Listo en ${item.pickupReadyValue} ${item.pickupReadyUnit || 'horas'}`);
      }
    } else {
      if (item.costMode === 'gratis') parts.push('Envío gratis');
      else if (item.costMode === 'fijo' && item.fixedCost) {
        parts.push(`Fijo S/ ${formatPriceNumber(Number(item.fixedCost), { trimZeroDecimals: true })}`);
      } else if (item.costMode === 'rango' && (item.minCost || item.maxCost)) {
        parts.push(
          `S/ ${formatPriceNumber(Number(item.minCost || 0), { trimZeroDecimals: true })} – ${formatPriceNumber(Number(item.maxCost || 0), { trimZeroDecimals: true })}`
        );
      } else if (item.costMode === 'transportista') {
        parts.push('Cobra transportista');
      }
      if (item.deliveryDaysMode) parts.push(item.deliveryDaysMode);
    }
    if (item.paymentAhead) parts.push('Pago adelantado');
    else if (item.paymentOnDelivery) parts.push('Contraentrega');
    return parts.join(' · ');
  }, [isPickup, item]);

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
      {/* Delivery Type Header */}
      <div className={`px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2 ${bodyCollapsed ? '' : 'border-b border-slate-100'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-full bg-[#164e43] text-white text-xs font-bold flex items-center justify-center shrink-0">
            {index + 1}
          </span>
          <div className="min-w-0">
            <span className="block text-sm md:text-[0.84375rem] font-bold text-slate-900 truncate">
              {bodyCollapsed
                ? (item.customName || '').trim() || DELIVERY_TEMPLATE_LABELS[item.template]
                : 'Tipo de envío'}
            </span>
            {bodyCollapsed && collapsedSummary && (
              <span className="block text-xs md:text-[0.71875rem] text-slate-500 truncate">
                {collapsedSummary}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              const nextReady = !bodyCollapsed;
              if (canEdit) {
                updateField('isReady', nextReady);
              }
              setBodyCollapsed(nextReady);
            }}
            className={`relative before:absolute before:-inset-y-1.5 before:inset-x-0 md:before:hidden h-8 md:h-7 px-2.5 rounded-xl text-xs font-semibold select-none active:scale-[0.98] ${
              bodyCollapsed
                ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
            }`}
          >
            <IoCheckmarkOutline className="w-3.5 h-3.5" />
            <span>{bodyCollapsed ? (canEdit ? 'Editar' : 'Ver') : (canEdit ? 'Listo' : 'Ocultar')}</span>
          </Button>

          {canEdit && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onDuplicate}
                title="Duplicar tipo de envío"
                aria-label="Duplicar tipo de envío"
                className="h-11 w-11 md:h-8 md:w-8 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <IoCopyOutline className="w-4 h-4" />
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onDelete}
                title="Eliminar tipo de envío"
                aria-label="Eliminar tipo de envío"
                className="h-11 w-11 md:h-8 md:w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
              >
                <IoTrashOutline className="w-4 h-4" />
              </Button>
            </>
          )}
        </div>
      </div>

      {!bodyCollapsed && (
        <div className={`p-3.5 space-y-3 md:space-y-2.5 ${!canEdit ? 'pointer-events-none opacity-85' : ''}`}>
          {/* Template Dropdown */}
          <div className="space-y-1.5">
            <Select
              value={item.template}
              onValueChange={(v) => handleTemplateChange(v as ShippingDeliveryTemplate)}
            >
              <SelectTrigger className="h-11 md:h-9 rounded-xl border-[#164e43]/40 bg-white text-base md:text-[0.84375rem] font-medium text-slate-900">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="motorizado">Motorizado</SelectItem>
                <SelectItem value="olva">Olva Courier</SelectItem>
                <SelectItem value="shalom">Shalom</SelectItem>
                <SelectItem value="recojo_tienda">Recojo en tienda</SelectItem>
                <SelectItem value="personalizado">Personalizado / Otro</SelectItem>
              </SelectContent>
            </Select>

            {(item.template === 'personalizado' || item.template === 'olva' || item.template === 'shalom') && (
              <div>
                {item.template !== 'personalizado' && (
                  <Label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nombre visible para el cliente
                  </Label>
                )}
                <Input
                  type="text"
                  value={item.customName ?? ''}
                  onChange={(e) => updateField('customName', e.target.value)}
                  placeholder={
                    item.template === 'personalizado'
                      ? 'Ej: Courier local, Envío express, Flores Lima...'
                      : DEFAULT_COURIER_NAMES[item.template] || ''
                  }
                  className="h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                />
              </div>
            )}
          </div>

          {isPickup ? (
            <>
              {/* Punto de recojo */}
              <div className="pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPickupPointOpen((v) => !v)}
                  className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
                >
                  <span>Punto de recojo</span>
                  {pickupPointOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {pickupPointOpen && (
                  <div className="mt-2 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div>
                        <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1">
                          Nombre del punto
                        </Label>
                        <Input
                          type="text"
                          value={item.pickupPointName || ''}
                          onChange={(e) => updateField('pickupPointName', e.target.value)}
                          placeholder="Ej. Almacén Gamarra"
                          className="h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                        />
                        <p className="hidden md:block mt-1 text-[0.6875rem] text-slate-500">
                          Se usa cuando tienes más de un punto de recojo.
                        </p>
                      </div>

                      <div>
                        <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1">
                          Link de Google Maps (opcional)
                        </Label>
                        <Input
                          type="url"
                          value={item.pickupMapsUrl || ''}
                          onChange={(e) => updateField('pickupMapsUrl', e.target.value)}
                          placeholder="https://maps.app.goo.gl/..."
                          className="h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1">
                        Dirección completa
                      </Label>
                      <Textarea
                        value={item.pickupAddress || ''}
                        onBlur={() => setPickupAddressTouched(true)}
                        onChange={(e) => updateField('pickupAddress', e.target.value)}
                        rows={2}
                        placeholder="Calle, número y referencia — tal como el vendedor se la enviará al cliente"
                        className={`rounded-xl bg-white text-base md:text-[0.84375rem] text-slate-900 resize-y ${
                          pickupAddressMissing
                            ? 'border-rose-600 focus-visible:ring-rose-500/15'
                            : 'border-slate-200'
                        }`}
                      />
                      {(pickupAddressMissing || pickupAddressTouched) && pickupAddressMissing && (
                        <p className="mt-1 text-xs md:text-[0.78125rem] font-medium text-rose-700">
                          La dirección del punto de recojo es obligatoria.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Horario de atención */}
              <div className="pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPickupHoursOpen((v) => !v)}
                  className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
                >
                  <span>Horario de atención</span>
                  {pickupHoursOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {pickupHoursOpen && (
                  <div className="mt-1.5 space-y-1.5">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={copyMondayToOpenDays}
                        className="min-h-11 md:min-h-0 inline-flex items-center text-xs font-semibold text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer select-none"
                      >
                        Copiar el horario del lunes a los días abiertos
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {pickupHours.map((dayRow) => (
                        <div key={dayRow.day} className="py-2 flex flex-col sm:flex-row sm:items-start gap-2">
                          <div className="flex items-center gap-2.5 w-28 shrink-0 pt-0.5">
                            <Switch
                              checked={dayRow.isOpen}
                              onCheckedChange={(checked) => {
                                const next = pickupHours.map((d) =>
                                  d.day === dayRow.day ? { ...d, isOpen: checked } : d
                                );
                                onChange({
                                  ...item,
                                  pickupHours: next,
                                  deliveryDaysMode: derivePickupDaysMode(next),
                                  deliverySchedules: [],
                                });
                              }}
                            />
                            <div className="leading-tight">
                              <div className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                                {dayRow.day}
                              </div>
                              <div className="text-xs md:text-[0.6875rem] text-slate-400">
                                {dayRow.isOpen ? 'Abierto' : 'Cerrado'}
                              </div>
                            </div>
                          </div>

                          {dayRow.isOpen ? (
                            <div className="flex-1 space-y-1.5">
                              {dayRow.slots.map((slot, sIdx) => (
                                <div key={slot.id} className="flex flex-wrap items-center gap-1.5">
                                  <Select
                                    value={slot.open}
                                    onValueChange={(val) => {
                                      const next = pickupHours.map((d) =>
                                        d.day === dayRow.day
                                          ? {
                                              ...d,
                                              slots: d.slots.map((s) =>
                                                s.id === slot.id ? { ...s, open: val } : s
                                              ),
                                            }
                                          : d
                                      );
                                      updateField('pickupHours', next);
                                    }}
                                  >
                                    <SelectTrigger className="w-[5.75rem] md:w-[5.5rem] h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.78125rem] font-medium">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {TIME_OPTIONS.map((t) => (
                                        <SelectItem key={t} value={t}>
                                          {t}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <span className="text-slate-400 text-xs">-</span>
                                  <Select
                                    value={slot.close}
                                    onValueChange={(val) => {
                                      const next = pickupHours.map((d) =>
                                        d.day === dayRow.day
                                          ? {
                                              ...d,
                                              slots: d.slots.map((s) =>
                                                s.id === slot.id ? { ...s, close: val } : s
                                              ),
                                            }
                                          : d
                                      );
                                      updateField('pickupHours', next);
                                    }}
                                  >
                                    <SelectTrigger className="w-[5.75rem] md:w-[5.5rem] h-11 md:h-9 rounded-xl border-slate-200 text-base md:text-[0.78125rem] font-medium">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {TIME_OPTIONS.map((t) => (
                                        <SelectItem key={t} value={t}>
                                          {t}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  {sIdx > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = pickupHours.map((d) =>
                                          d.day === dayRow.day
                                            ? { ...d, slots: d.slots.filter((s) => s.id !== slot.id) }
                                            : d
                                        );
                                        updateField('pickupHours', next);
                                      }}
                                      aria-label="Eliminar franja horaria"
                                      className="h-11 w-11 md:h-8 md:w-8 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer select-none"
                                    >
                                      <IoTrashOutline className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  const next = pickupHours.map((d) =>
                                    d.day === dayRow.day
                                      ? {
                                          ...d,
                                          slots: [
                                            ...d.slots,
                                            { id: `pk-${dayRow.day}-${Date.now()}`, open: '14:00', close: '19:00' },
                                          ],
                                        }
                                      : d
                                  );
                                  updateField('pickupHours', next);
                                }}
                                className="min-h-11 md:min-h-0 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#164e43] cursor-pointer select-none"
                              >
                                <IoAddOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                                <span>Agregar horario</span>
                              </button>
                            </div>
                          ) : (
                            <div className="text-xs text-slate-400 pt-1">No atiende</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Plazo para recojo */}
              <div className="pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPickupLeadOpen((v) => !v)}
                  className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
                >
                  <span>Plazo para recojo</span>
                  {pickupLeadOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {pickupLeadOpen && (
                  <div className="mt-2 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div>
                        <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1">
                          El pedido queda listo en
                        </Label>
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min={1}
                            value={item.pickupReadyValue || '2'}
                            onChange={(e) => {
                              const val = e.target.value;
                              const auto = item.pickupPromiseAuto ?? true;
                              onChange({
                                ...item,
                                pickupReadyValue: val,
                                ...(auto
                                  ? {
                                      pickupPromiseText: formatAutoPickupPromise(
                                        val,
                                        item.pickupReadyUnit || 'horas',
                                        item.pickupCutoffTime
                                      ),
                                    }
                                  : {}),
                              });
                            }}
                            className="w-20 h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                          />
                          <Select
                            value={item.pickupReadyUnit || 'horas'}
                            onValueChange={(val) => {
                              const unit = val as 'minutos' | 'horas' | 'días';
                              const auto = item.pickupPromiseAuto ?? true;
                              onChange({
                                ...item,
                                pickupReadyUnit: unit,
                                ...(auto
                                  ? {
                                      pickupPromiseText: formatAutoPickupPromise(
                                        item.pickupReadyValue || '2',
                                        unit,
                                        item.pickupCutoffTime
                                      ),
                                    }
                                  : {}),
                              });
                            }}
                          >
                            <SelectTrigger className="flex-1 sm:w-36 h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] font-medium">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="minutos">minutos</SelectItem>
                              <SelectItem value="horas">horas</SelectItem>
                              <SelectItem value="días">días</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div>
                        <Label className="block text-[0.8125rem] font-semibold text-slate-800 mb-1.5">
                          Hora de corte (opcional)
                        </Label>
                        <Select
                          value={item.pickupCutoffTime || 'Sin hora de corte'}
                          onValueChange={(cutoff) => {
                            const auto = item.pickupPromiseAuto ?? true;
                            onChange({
                              ...item,
                              pickupCutoffTime: cutoff,
                              ...(auto
                                ? {
                                    pickupPromiseText: formatAutoPickupPromise(
                                      item.pickupReadyValue || '2',
                                      item.pickupReadyUnit || 'horas',
                                      cutoff
                                    ),
                                  }
                                : {}),
                            });
                          }}
                        >
                          <SelectTrigger className="w-full h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] font-medium">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CUTOFF_TIME_OPTIONS.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="hidden md:block mt-1 text-[0.71875rem] text-slate-500">
                          Pedidos después de esta hora quedan listos al día siguiente.
                        </p>
                      </div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <Label className="text-[0.8125rem] font-semibold text-slate-800">
                          Promesa al cliente
                        </Label>
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...item,
                              pickupPromiseAuto: true,
                              pickupPromiseText: formatAutoPickupPromise(
                                item.pickupReadyValue || '2',
                                item.pickupReadyUnit || 'horas',
                                item.pickupCutoffTime
                              ),
                            })
                          }
                          className="relative before:absolute before:-inset-y-1.5 before:inset-x-0 md:before:hidden px-3 py-1.5 md:py-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs md:text-[0.71875rem] font-semibold text-slate-700 cursor-pointer transition-colors select-none active:scale-[0.98]"
                        >
                          Se genera automáticamente
                        </button>
                      </div>
                      <Textarea
                        value={
                          item.pickupPromiseText ??
                          formatAutoPickupPromise(
                            item.pickupReadyValue || '2',
                            item.pickupReadyUnit || 'horas',
                            item.pickupCutoffTime
                          )
                        }
                        onChange={(e) =>
                          onChange({
                            ...item,
                            pickupPromiseAuto: false,
                            pickupPromiseText: e.target.value,
                          })
                        }
                        rows={2}
                        className="rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] text-slate-900 resize-y"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Costo de envío */}
              <Collapsible open={costOpen} onOpenChange={setCostOpen} className="pt-2.5 border-t border-slate-100">
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full min-h-11 md:min-h-0 h-auto px-0 py-1 md:py-0.5 flex items-center justify-between text-sm md:text-[0.8125rem] font-bold text-slate-900 hover:bg-transparent select-none"
                  >
                    <span>Costo de envío</span>
                    {costOpen ? (
                      <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                    ) : (
                      <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                    )}
                  </Button>
                </CollapsibleTrigger>

                <CollapsibleContent className="mt-2 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        ['gratis', 'Gratis'],
                        ['fijo', 'Fijo'],
                        ['rango', 'Rango'],
                        ['transportista', 'Lo cobra el transportista'],
                      ] as Array<[ShippingCostMode, string]>
                    ).map(([mode, label]) => {
                      const active = item.costMode === mode;
                      return (
                        <Button
                          key={mode}
                          type="button"
                          variant={active ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => updateField('costMode', mode)}
                          className={`h-11 md:h-8 rounded-xl text-sm md:text-[0.8125rem] font-semibold select-none active:scale-[0.98] ${
                            active
                              ? 'bg-[#164e43] text-white border-[#164e43] hover:bg-[#164e43]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </Button>
                      );
                    })}

                    {item.costMode === 'fijo' && (
                      <InputGroup className="w-32 md:w-28 h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none ml-0 sm:ml-1">
                        <InputGroupAddon align="inline-start">
                          <InputGroupText className="text-[0.8125rem] font-medium text-slate-500">S/</InputGroupText>
                        </InputGroupAddon>
                        <InputGroupInput
                          type="number"
                          min={0}
                          step="0.5"
                          value={item.fixedCost || ''}
                          onChange={(e) => updateField('fixedCost', e.target.value)}
                          placeholder="10"
                          className="h-full px-2 text-base md:text-[0.84375rem] text-slate-900 tabular-nums"
                        />
                      </InputGroup>
                    )}

                    {item.costMode === 'rango' && (
                      <div className="inline-flex flex-wrap items-center gap-2 ml-0 sm:ml-1">
                        <InputGroup className="w-36 md:w-32 h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none">
                          <InputGroupAddon align="inline-start">
                            <InputGroupText className="text-xs md:text-[0.78125rem] text-slate-500">Mín S/</InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.minCost || ''}
                            onChange={(e) => updateField('minCost', e.target.value)}
                            className="h-full px-2 text-base md:text-[0.84375rem] text-slate-900 tabular-nums"
                          />
                        </InputGroup>
                        <InputGroup className="w-36 md:w-32 h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none">
                          <InputGroupAddon align="inline-start">
                            <InputGroupText className="text-xs md:text-[0.78125rem] text-slate-500">Máx S/</InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.maxCost || ''}
                            onChange={(e) => updateField('maxCost', e.target.value)}
                            className="h-full px-2 text-base md:text-[0.84375rem] text-slate-900 tabular-nums"
                          />
                        </InputGroup>
                      </div>
                    )}
                  </div>

                  {(item.costMode === 'fijo' || item.costMode === 'rango') && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 relative min-w-0">
                        <span className="text-[0.8125rem] font-semibold text-slate-800 whitespace-nowrap">
                          Envío gratis desde
                        </span>
                        <Popover open={showFreeFromHelp} onOpenChange={setShowFreeFromHelp}>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="relative before:absolute before:-inset-2 md:before:hidden h-7 w-7 md:h-6 md:w-6 text-slate-400 hover:text-slate-600 shrink-0"
                              aria-label="Ayuda sobre envío gratis desde"
                            >
                              <IoHelpCircleOutline className="w-4 h-4" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent
                            align="start"
                            sideOffset={6}
                            className="w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border-slate-200 bg-white p-2.5 text-xs text-slate-600 shadow-lg"
                          >
                            Si el pedido supera este monto total, Maya ofrecerá envío gratuito automáticamente.
                          </PopoverContent>
                        </Popover>
                        <InputGroup className="w-36 md:w-32 h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none">
                          <InputGroupAddon align="inline-start">
                            <InputGroupText className="text-[0.8125rem] text-slate-500">S/</InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            type="number"
                            min={0}
                            step="1"
                            value={item.freeShippingFrom || ''}
                            onChange={(e) => updateField('freeShippingFrom', e.target.value)}
                            placeholder="Ej. 150"
                            className="h-full px-2 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 tabular-nums"
                          />
                        </InputGroup>
                      </div>
                      <span className="text-xs text-slate-400 shrink-0">Opcional</span>
                    </div>
                  )}

                    {item.costMode === 'transportista' && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2 text-[0.8125rem]">
                          <span className="font-semibold text-slate-800">Referencia</span>
                          <span className="text-xs text-slate-400">Opcional</span>
                        </div>
                        <Input
                          type="text"
                          value={item.carrierReference || ''}
                          onChange={(e) => updateField('carrierReference', e.target.value)}
                          placeholder="Ej: tarifa de courier según destino"
                          className="w-full sm:w-80 h-11 md:h-9 rounded-xl border-slate-200 bg-white px-3.5 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400"
                        />
                        <p className="hidden md:block text-xs text-slate-500">
                          Tu vendedor dirá que se paga aparte, al transportista.
                        </p>
                      </div>
                    )}
                </CollapsibleContent>
              </Collapsible>

              {/* Plazos de entrega */}
              <div className="pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setScheduleOpen((v) => !v)}
                  className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
                >
                  <span>Plazos de entrega</span>
                  {scheduleOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {scheduleOpen && (
                  <div className="mt-2 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[0.8125rem] text-slate-700">¿Qué días entregas pedidos?</span>
                      <Select
                        value={item.deliveryDaysMode}
                        onValueChange={(v) =>
                          updateField('deliveryDaysMode', v as ShippingDeliveryDaysMode)
                        }
                      >
                        <SelectTrigger className="w-auto min-w-[10.3125rem] h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] font-semibold text-slate-800">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Todos los días">Todos los días</SelectItem>
                          <SelectItem value="Lunes a Viernes">Lunes a Viernes</SelectItem>
                          <SelectItem value="Lunes a Sábado">Lunes a Sábado</SelectItem>
                          <SelectItem value="Personalizado">Personalizado</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-12 gap-2 sm:gap-3 text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400 pt-1">
                      <div className="col-span-6 sm:col-span-5">Horario</div>
                      <div className="col-span-6 sm:col-span-7">Promesa al cliente</div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {item.deliverySchedules.map((row) => (
                        <div
                          key={row.id}
                          className="py-2.5 flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:gap-2.5"
                        >
                          <div className="sm:col-span-5 flex items-center gap-1.5 sm:gap-2 shrink-0">
                            <Select
                              value={row.from}
                              onValueChange={(val) =>
                                updateField(
                                  'deliverySchedules',
                                  item.deliverySchedules.map((r) =>
                                    r.id === row.id ? { ...r, from: val } : r
                                  )
                                )
                              }
                            >
                              <SelectTrigger className="w-[5.75rem] md:w-[5.5rem] h-11 md:h-9 rounded-xl border-slate-200 px-2 text-base md:text-[0.8125rem] font-medium">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {TIME_OPTIONS.map((t) => (
                                  <SelectItem key={t} value={t}>
                                    {t}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <span className="text-xs md:text-[0.78125rem] text-slate-400">a</span>
                            <Select
                              value={row.to}
                              onValueChange={(val) =>
                                updateField(
                                  'deliverySchedules',
                                  item.deliverySchedules.map((r) =>
                                    r.id === row.id ? { ...r, to: val } : r
                                  )
                                )
                              }
                            >
                              <SelectTrigger className="w-[5.75rem] md:w-[5.5rem] h-11 md:h-9 rounded-xl border-slate-200 px-2 text-base md:text-[0.8125rem] font-medium">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {TIME_OPTIONS.map((t) => (
                                  <SelectItem key={t} value={t}>
                                    {t}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="flex-1 min-w-0 sm:col-span-7 flex items-center gap-1.5 sm:gap-2">
                            <Input
                              type="text"
                              value={row.promise}
                              onChange={(e) =>
                                updateField(
                                  'deliverySchedules',
                                  item.deliverySchedules.map((r) =>
                                    r.id === row.id ? { ...r, promise: e.target.value } : r
                                  )
                                )
                              }
                              placeholder="Ej: Llega hoy antes de las 6pm"
                              className="flex-1 min-w-0 h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateField(
                                  'deliverySchedules',
                                  item.deliverySchedules.filter((r) => r.id !== row.id)
                                )
                              }
                              aria-label="Eliminar rango horario"
                              className="h-11 w-11 md:h-8 md:w-8 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer shrink-0 select-none"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {/* Resto de horarios */}
                      <div className="py-2.5 flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:gap-2.5 sm:items-center relative">
                        <div className="sm:col-span-5 flex items-center gap-1.5 text-xs sm:text-[0.8125rem] italic text-slate-600 min-w-0">
                          <span className="leading-tight">Resto de horarios (opcional)</span>
                          <button
                            type="button"
                            onClick={() => setShowOtherScheduleHelp((v) => !v)}
                            className="relative before:absolute before:-inset-2 md:before:hidden text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                            aria-label="Ayuda sobre resto de horarios"
                          >
                            <IoHelpCircleOutline className="w-4 h-4" />
                          </button>
                          {showOtherScheduleHelp && (
                            <div className="absolute left-0 top-10 z-30 w-64 max-w-[calc(100vw-2rem)] not-italic rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-600 shadow-lg">
                              Promesa general cuando el pedido llega fuera de los horarios detallados.
                            </div>
                          )}
                        </div>
                        <div className="sm:col-span-7">
                          <Input
                            type="text"
                            value={item.otherSchedulesNote || ''}
                            onChange={(e) => updateField('otherSchedulesNote', e.target.value)}
                            placeholder="Ej. 1-2 días hábiles"
                            className="h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateField('deliverySchedules', [
                          ...item.deliverySchedules,
                          {
                            id: `sp-${Date.now()}`,
                            from: '09:00',
                            to: '18:00',
                            promise: '',
                          },
                        ])
                      }
                      className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 text-sm md:text-[0.8125rem] font-medium text-slate-600 hover:text-[#164e43] cursor-pointer pt-1 select-none"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Agregar horario</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Forma de pago */}
          <div className="pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPaymentOpen((v) => !v)}
              className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
            >
              <span>Forma de pago</span>
              {paymentOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {paymentOpen && (
              <div className="mt-2 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {/* Según formas de pago (sin restricción extra) */}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...item,
                        paymentAhead: false,
                        paymentOnDelivery: false,
                        allowPartialPayments: false,
                        partialPaymentMin: '',
                      })
                    }
                    className={`text-left rounded-xl border p-3 flex items-start gap-2.5 transition-all cursor-pointer select-none active:scale-[0.98] ${
                      !item.paymentAhead && !item.paymentOnDelivery
                        ? 'border-[#164e43] bg-[#ecfdf5]/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        !item.paymentAhead && !item.paymentOnDelivery ? 'border-[#164e43]' : 'border-slate-300'
                      }`}
                    >
                      {!item.paymentAhead && !item.paymentOnDelivery && (
                        <span className="w-2 h-2 rounded-full bg-[#164e43]" />
                      )}
                    </span>
                    <div>
                      <div className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Según formas de pago</div>
                      <div className="hidden md:block text-[0.71875rem] text-slate-500 mt-0.5 leading-snug">
                        Usa las reglas y métodos configurados en Formas de pago
                      </div>
                    </div>
                  </button>

                  {/* Pago adelantado obligatorio */}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...item,
                        paymentAhead: true,
                        paymentOnDelivery: false,
                      })
                    }
                    className={`text-left rounded-xl border p-3 flex items-start gap-2.5 transition-all cursor-pointer select-none active:scale-[0.98] ${
                      item.paymentAhead
                        ? 'border-[#164e43] bg-[#ecfdf5]/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        item.paymentAhead ? 'border-[#164e43]' : 'border-slate-300'
                      }`}
                    >
                      {item.paymentAhead && <span className="w-2 h-2 rounded-full bg-[#164e43]" />}
                    </span>
                    <div>
                      <div className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Pago adelantado</div>
                      <div className="hidden md:block text-[0.71875rem] text-slate-500 mt-0.5 leading-snug">
                        Exige pago previo antes de enviar el pedido
                      </div>
                    </div>
                  </button>

                  {/* Contraentrega */}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...item,
                        paymentAhead: false,
                        paymentOnDelivery: true,
                        allowPartialPayments: false,
                        partialPaymentMin: '',
                      })
                    }
                    className={`text-left rounded-xl border p-3 flex items-start gap-2.5 transition-all cursor-pointer select-none active:scale-[0.98] ${
                      item.paymentOnDelivery && !item.paymentAhead
                        ? 'border-[#164e43] bg-[#ecfdf5]/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        item.paymentOnDelivery && !item.paymentAhead ? 'border-[#164e43]' : 'border-slate-300'
                      }`}
                    >
                      {item.paymentOnDelivery && !item.paymentAhead && (
                        <span className="w-2 h-2 rounded-full bg-[#164e43]" />
                      )}
                    </span>
                    <div>
                      <div className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Contraentrega</div>
                      <div className="hidden md:block text-[0.71875rem] text-slate-500 mt-0.5 leading-snug">
                        Permite pagar cuando el cliente recibe su pedido
                      </div>
                    </div>
                  </button>
                </div>

                {item.paymentAhead && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={item.allowPartialPayments}
                        onCheckedChange={(checked) => updateField('allowPartialPayments', checked)}
                      />
                      <span className="text-sm md:text-[0.8125rem] font-medium text-slate-800">
                        Permitir pagos parciales
                      </span>
                    </div>

                    {item.allowPartialPayments && (
                      <div className="flex flex-wrap items-end gap-3 pt-1">
                        <div className="inline-flex items-center gap-1.5">
                          {(['%', 'S/'] as const).map((unit) => (
                            <button
                              key={unit}
                              type="button"
                              onClick={() => updateField('partialPaymentUnit', unit)}
                              className={`w-11 h-11 md:w-10 md:h-10 rounded-xl text-sm md:text-[0.8125rem] font-bold border transition-colors cursor-pointer flex items-center justify-center select-none active:scale-[0.98] ${
                                item.partialPaymentUnit === unit
                                  ? 'bg-[#164e43] text-white border-[#164e43]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {unit}
                            </button>
                          ))}
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs font-medium text-slate-500">
                            Mínimo a adelantar
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm md:text-[0.8125rem] text-slate-400">
                              {item.partialPaymentUnit}
                            </span>
                            <Input
                              type="number"
                              min={1}
                              value={item.partialPaymentMin || ''}
                              onChange={(e) => updateField('partialPaymentMin', e.target.value)}
                              placeholder="50"
                              className="w-24 h-11 md:h-10 rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] text-slate-900"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Datos obligatorios */}
          <div className="pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRequiredOpen((v) => !v)}
              className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
            >
              <span>Datos obligatorios</span>
              {requiredOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {requiredOpen && (
              <div className="mt-2 space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2">
                  {REQUIRED_FIELDS_META.map((rf) => {
                    const checked = item.requiredFields.includes(rf.key);
                    return (
                      <label
                        key={rf.key}
                        className="min-h-11 md:min-h-0 flex items-center gap-2 text-left text-[0.8125rem] md:text-[0.78125rem] text-slate-800 hover:text-slate-950 cursor-pointer py-0.5 select-none"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleRequiredField(rf.key)}
                        />
                        <span className="truncate">{rf.label}</span>
                      </label>
                    );
                  })}
                </div>

                <Input
                  type="text"
                  value={item.customGuideField || ''}
                  onChange={(e) => updateField('customGuideField', e.target.value)}
                  placeholder="Ej: Nombre del guía"
                  className="h-11 md:h-9 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900"
                />
              </div>
            )}
          </div>

          {/* Reglas adicionales de envío (opcional) */}
          <div className="pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRulesOpen((v) => !v)}
              className="w-full min-h-11 md:min-h-0 flex items-center justify-between py-1 md:py-0.5 text-sm md:text-[0.8125rem] font-bold text-slate-900 cursor-pointer select-none"
            >
              <span>Reglas adicionales de envío (opcional)</span>
              {rulesOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {rulesOpen && (
              <div className="mt-2">
                <Textarea
                  value={item.additionalRules || ''}
                  onChange={(e) => updateField('additionalRules', e.target.value)}
                  rows={2}
                  placeholder="Ej: Indicar al cliente que el motorizado espera máximo 10 minutos en puerta."
                  className="rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] text-slate-900 resize-y"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface ZoneEditorContentProps {
  zone: ShippingZone;
  canEdit?: boolean;
  collapseSignal?: number;
  onUpdateZone: (next: ShippingZone) => void;
  onDuplicateZone: () => void;
  onDeleteZone: () => void;
  onCollapse: () => void;
}

const ZoneEditorContent: React.FC<ZoneEditorContentProps> = ({
  zone,
  canEdit = true,
  collapseSignal = 0,
  onUpdateZone,
  onDuplicateZone,
  onDeleteZone,
  onCollapse,
}) => {
  const [regionInput, setRegionInput] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [showTemplateBar, setShowTemplateBar] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const [deptSearch, setDeptSearch] = useState('');
  // Tipos de envío creados en esta sesión de edición: salen expandidos para configurarlos.
  // Los ya existentes se muestran colapsados hasta que el usuario pulse "Editar".
  const [freshDeliveryIds, setFreshDeliveryIds] = useState<string[]>([]);

  useEffect(() => {
    if (!collapseSignal) return;
    setShowTemplateBar(false);
    setOthersOpen(false);
    setFreshDeliveryIds([]);
  }, [collapseSignal]);

  const nameMissing = !zone.name.trim();

  const toggleGroupRegions = (groupItems: string[]) => {
    if (!canEdit) return;
    const allPresent = groupItems.every((r) => zone.regions.includes(r));
    const nextRegions = allPresent
      ? zone.regions.filter((r) => !groupItems.includes(r))
      : Array.from(new Set([...zone.regions, ...groupItems]));
    onUpdateZone({ ...zone, regions: nextRegions });
  };

  const addCustomRegions = (raw: string) => {
    if (!canEdit) return;
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const nextRegions = Array.from(new Set([...zone.regions, ...parts]));
    onUpdateZone({ ...zone, regions: nextRegions });
    setRegionInput('');
  };

  const removeRegion = (region: string) => {
    if (!canEdit) return;
    onUpdateZone({ ...zone, regions: zone.regions.filter((r) => r !== region) });
  };

  const isGroupSelected = (groupItems: string[]) =>
    groupItems.length > 0 && groupItems.every((item) => zone.regions.includes(item));

  const filteredDepartments = PERU_OTHER_DEPARTMENTS.filter((dept) =>
    dept.name.toLowerCase().includes(deptSearch.trim().toLowerCase())
  );

  const handleAddDeliveryTemplate = (tpl: ShippingDeliveryTemplate) => {
    if (!canEdit) return;
    const created = createDefaultDeliveryType(tpl);
    setFreshDeliveryIds((prev) => [...prev, created.id]);
    onUpdateZone({
      ...zone,
      deliveryTypes: [...zone.deliveryTypes, created],
    });
    setShowTemplateBar(false);
  };

  return (
    <div className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
      {/* Zone Header */}
      <div className="px-3.5 py-2.5 sm:px-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <Input
            type="text"
            value={zone.name}
            disabled={!canEdit}
            onBlur={() => setNameTouched(true)}
            onChange={(e) => {
              if (!canEdit) return;
              onUpdateZone({ ...zone, name: e.target.value });
            }}
            placeholder="Sin nombre"
            className={`w-full min-h-11 md:min-h-0 h-auto rounded-xl bg-white px-2.5 py-1.5 md:py-1 text-base md:text-[0.90625rem] font-bold text-slate-900 placeholder:italic placeholder:font-semibold placeholder:text-slate-400 shadow-none transition-all disabled:opacity-75 ${
              nameMissing && nameTouched
                ? 'border-rose-600 focus-visible:border-rose-600 focus-visible:ring-2 focus-visible:ring-rose-500/15'
                : 'border-transparent hover:border-slate-200 focus-visible:border-[#164e43]'
            }`}
          />
          {nameMissing ? (
            <p className={`mt-1 px-1 text-xs ${nameTouched ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
              {nameTouched ? 'El nombre de la zona es obligatorio.' : 'Ponle un nombre para guardar esta zona'}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {canEdit && (
            <button
              type="button"
              onClick={onDuplicateZone}
              title="Duplicar zona"
              aria-label="Duplicar zona"
              className="w-11 h-11 md:w-7 md:h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer select-none"
            >
              <IoCopyOutline className="w-4 h-4" />
            </button>
          )}

          <ZoneStatusDropdown
            isActive={zone.isActive}
            disabled={!canEdit}
            onChange={(active) => {
              if (!canEdit) return;
              onUpdateZone({ ...zone, isActive: active });
            }}
          />

          <button
            type="button"
            onClick={onCollapse}
            aria-label="Contraer zona"
            className="w-11 h-11 md:w-7 md:h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer select-none"
          >
            <IoChevronUpOutline className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Zone Body */}
      <div className="p-3 sm:px-4 sm:py-3.5 space-y-3">
        {/* Regiones cubiertas */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm md:text-[0.84375rem] font-bold text-slate-900">Regiones cubiertas</h3>
              <p className="hidden md:block text-[0.78125rem] text-slate-500 mt-0.5">
                Estados, ciudades, barrios o áreas donde puedes entregar. Presiona Enter para agregar.
              </p>
            </div>
            {zone.regions.length > 0 && (
              <span className="text-xs md:text-[0.71875rem] font-semibold text-slate-500 tabular-nums shrink-0">
                {zone.regions.length} {zone.regions.length === 1 ? 'distrito' : 'distritos'}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 focus-within:border-[#164e43] focus-within:ring-2 focus-within:ring-[#164e43]/15 transition-all">
            {zone.regions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 md:gap-1 mb-1.5 max-h-32 overflow-y-auto pr-1">
                {zone.regions.map((region) => (
                  <span
                    key={region}
                    className="inline-flex items-center gap-1.5 md:gap-1 px-2.5 md:px-2 py-1 md:py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0] text-xs md:text-[0.6875rem] leading-tight font-medium"
                  >
                    <span>{region}</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => removeRegion(region)}
                        aria-label={`Quitar ${region}`}
                        className="relative before:absolute before:-inset-3 md:before:hidden text-[#164e43]/70 hover:text-[#164e43] cursor-pointer"
                      >
                        <IoCloseOutline className="w-3.5 h-3.5 md:w-3 md:h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            <Input
              type="text"
              value={regionInput}
              disabled={!canEdit}
              data-dirty-ignore
              onChange={(e) => setRegionInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addCustomRegions(regionInput);
                }
              }}
              placeholder={canEdit ? 'Ej: Miraflores' : 'Solo lectura'}
              className="w-full min-h-10 md:min-h-0 h-auto border-0 shadow-none px-0 py-0 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 bg-transparent focus-visible:ring-0 disabled:opacity-60"
            />
          </div>

          {zone.regions.length === 0 && (
            <p className="text-xs text-slate-500">Aún no agregaste distritos.</p>
          )}

          {/* Quick Region Pills */}
          {canEdit && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'lima-metro',
                  label: 'Lima Metropolitana',
                  count: LIMA_METROPOLITANA_DISTRICTS.length,
                  items: LIMA_METROPOLITANA_DISTRICTS,
                },
                {
                  id: 'callao',
                  label: 'Callao',
                  count: CALLAO_DISTRICTS.length,
                  items: CALLAO_DISTRICTS,
                },
                {
                  id: 'lima-prov',
                  label: 'Lima Provincias',
                  count: LIMA_PROVINCIAS.length,
                  items: LIMA_PROVINCIAS,
                },
                {
                  id: 'provincias',
                  label: 'Provincias',
                  count: PROVINCIAS_DEPARTAMENTOS.length,
                  items: PROVINCIAS_DEPARTAMENTOS,
                },
              ] as const
            ).map((grp) => {
              const selected = isGroupSelected(grp.items);
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => toggleGroupRegions(grp.items)}
                  className={`min-h-11 md:min-h-0 inline-flex items-center gap-1 px-3 md:px-2.5 py-2 md:py-1 rounded-full border text-xs md:text-[0.71875rem] font-medium transition-colors cursor-pointer select-none active:scale-[0.98] ${
                    selected
                      ? 'bg-[#ecfdf5] text-[#164e43] border-[#6ee7b7]'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {selected ? (
                    <IoCheckmarkOutline className="w-3.5 h-3.5 md:w-3 md:h-3 text-[#164e43]" />
                  ) : (
                    <IoAddOutline className="w-3.5 h-3.5 md:w-3 md:h-3 text-slate-500" />
                  )}
                  <span>{grp.label}</span>
                  <span className="text-xs md:text-[0.65625rem] opacity-70">({grp.count})</span>
                </button>
              );
            })}

            <Popover open={othersOpen} onOpenChange={setOthersOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`min-h-11 md:min-h-0 inline-flex items-center gap-1 px-3 md:px-2.5 py-2 md:py-1 rounded-full border text-xs md:text-[0.71875rem] font-medium transition-colors cursor-pointer select-none active:scale-[0.98] ${
                    othersOpen || PERU_OTHER_DEPARTMENTS.some((d) => isGroupSelected(d.subRegions))
                      ? 'bg-[#ecfdf5] text-[#164e43] border-[#6ee7b7]'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <IoAddOutline className="w-3.5 h-3.5 md:w-3 md:h-3" />
                  <span>Otros</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 md:w-3 md:h-3 opacity-75" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-72 max-w-[calc(100vw-1.5rem)] p-0 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-[180]"
              >
                <div className="p-2.5 border-b border-slate-100">
                  <InputGroup className="h-11 md:h-9 rounded-xl border-2 border-[#164e43] bg-white shadow-none">
                    <InputGroupAddon align="inline-start" className="text-slate-400">
                      <IoSearchOutline className="w-4 h-4" />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="text"
                      value={deptSearch}
                      data-dirty-ignore
                      onChange={(e) => setDeptSearch(e.target.value)}
                      placeholder="Buscar departamento"
                      autoFocus
                      className="h-full pr-3 text-base md:text-[0.8125rem]"
                    />
                  </InputGroup>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  {filteredDepartments.map((dept) => {
                    const deptSelected = isGroupSelected(dept.subRegions);
                    return (
                      <button
                        key={dept.name}
                        type="button"
                        onClick={() => toggleGroupRegions(dept.subRegions)}
                        className={`w-full min-h-11 md:min-h-9 px-3 py-2 flex items-center justify-between text-sm md:text-[0.78125rem] transition-colors cursor-pointer ${
                          deptSelected
                            ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                            : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          {deptSelected ? (
                            <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                          ) : (
                            <IoAddOutline className="w-4 h-4 text-slate-400" />
                          )}
                          <span>{dept.name}</span>
                        </span>
                        <span className="text-xs text-slate-400 tabular-nums">{dept.count}</span>
                      </button>
                    );
                  })}
                  {filteredDepartments.length === 0 && (
                    <div className="px-4 py-3 text-[0.8125rem] md:text-[0.78125rem] text-slate-400 text-center">
                      Sin coincidencias
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
          )}
        </div>

        {/* Tipos de entrega */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm md:text-[0.84375rem] font-bold text-slate-900">Tipos de entrega</h3>
            {canEdit && (
              <Button
                type="button"
                size="sm"
                onClick={() => setShowTemplateBar((v) => !v)}
                className="h-11 md:h-8 px-3.5 md:px-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold select-none active:scale-[0.98]"
              >
                <IoAddOutline className="w-4 h-4" />
                <span>Agregar</span>
              </Button>
            )}
          </div>

          {canEdit && showTemplateBar && (
            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              <span className="text-xs text-slate-400 mr-1">Plantillas:</span>
              {(
                [
                  ['motorizado', 'Motorizado'],
                  ['olva', 'Olva'],
                  ['shalom', 'Shalom'],
                  ['recojo_tienda', 'Recojo en tienda'],
                ] as Array<[ShippingDeliveryTemplate, string]>
              ).map(([tpl, label]) => (
                <Button
                  key={tpl}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddDeliveryTemplate(tpl)}
                  className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#6ee7b7] hover:text-[#164e43] text-sm md:text-[0.78125rem] font-semibold text-slate-800 select-none active:scale-[0.98]"
                >
                  {label}
                </Button>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleAddDeliveryTemplate('personalizado')}
                className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#6ee7b7] hover:text-[#164e43] text-sm md:text-[0.78125rem] font-semibold text-slate-800 select-none active:scale-[0.98]"
              >
                <IoAddOutline className="w-3.5 h-3.5" />
                <span>Personalizado / Otro</span>
              </Button>
            </div>
          )}

          {zone.deliveryTypes.length === 0 ? (
            <p className="text-xs text-slate-500">Aún no agregaste tipos de entrega.</p>
          ) : (
            <div className="space-y-2.5">
              {zone.deliveryTypes.map((dt, idx) => (
                <DeliveryTypeCard
                  key={dt.id}
                  index={idx}
                  item={dt}
                  canEdit={canEdit}
                  collapseSignal={collapseSignal}
                  startCollapsed={!freshDeliveryIds.includes(dt.id)}
                  onChange={(updatedDt) => {
                    if (!canEdit) return;
                    onUpdateZone({
                      ...zone,
                      deliveryTypes: zone.deliveryTypes.map((d) =>
                        d.id === dt.id ? updatedDt : d
                      ),
                    });
                  }}
                  onDuplicate={() => {
                    if (!canEdit) return;
                    const newDtId = `dt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                    const clonedRaw: ShippingDeliveryType = JSON.parse(JSON.stringify(dt));
                    const cloned: ShippingDeliveryType = {
                      ...clonedRaw,
                      id: newDtId,
                      deliverySchedules: Array.isArray(clonedRaw.deliverySchedules)
                        ? clonedRaw.deliverySchedules.map((sp, spIdx) => ({
                            ...sp,
                            id: `sp-${newDtId}-${spIdx}-${Math.random().toString(36).slice(2, 6)}`,
                          }))
                        : [],
                    };
                    setFreshDeliveryIds((prev) => [...prev, cloned.id]);
                    onUpdateZone({
                      ...zone,
                      deliveryTypes: [...zone.deliveryTypes, cloned],
                    });
                  }}
                  onDelete={() => {
                    if (!canEdit) return;
                    onUpdateZone({
                      ...zone,
                      deliveryTypes: zone.deliveryTypes.filter((d) => d.id !== dt.id),
                    });
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Zone Footer */}
      <div className="px-3.5 sm:px-4 py-2 border-t border-slate-100 flex items-center justify-between gap-3 bg-white">
        <span className="text-xs text-slate-400">
          {zone.regions.length} {zone.regions.length === 1 ? 'región' : 'regiones'} ·{' '}
          {zone.deliveryTypes.length}{' '}
          {zone.deliveryTypes.length === 1 ? 'tipo de entrega' : 'tipos de entrega'}
        </span>

        {canEdit && (
          <div className="flex items-center gap-2 md:gap-3">
            <button
              type="button"
              onClick={() => onUpdateZone({ ...zone, isActive: !zone.isActive })}
              className="min-h-11 md:min-h-0 px-2 md:px-0 inline-flex items-center gap-1.5 text-sm md:text-[0.8125rem] font-medium text-slate-600 hover:text-slate-900 cursor-pointer select-none"
            >
              {zone.isActive ? (
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <line x1="9" y1="5" x2="9" y2="19" />
                  <line x1="15" y1="5" x2="15" y2="19" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
              <span>{zone.isActive ? 'Pausar' : 'Reanudar'}</span>
            </button>

            <button
              type="button"
              onClick={onDeleteZone}
              aria-label="Eliminar zona"
              className="h-11 w-11 md:h-8 md:w-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer select-none"
            >
              <IoTrashOutline className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const EnviosYPlazosView: React.FC<EnviosYPlazosViewProps> = ({
  zones,
  setZones,
  minOrder,
  onChangeMinOrder,
  lastPublishedAt,
  saveStatus,
  hasPendingChanges,
  onPublish,
  settings,
  onNavigateSubTab,
  markDirty,
  collapseSignal = 0,
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canEditStoreSettings;

  const [expandedZoneId, setExpandedZoneId] = useState<string | null>(null);
  const [mobileModalZoneId, setMobileModalZoneId] = useState<string | null>(null);

  useEffect(() => {
    if (!collapseSignal) return;
    setExpandedZoneId(null);
    setMobileModalZoneId(null);
  }, [collapseSignal]);

  const isMobileViewport = () =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

  const openZoneEditor = (zoneId: string) => {
    if (isMobileViewport()) {
      setMobileModalZoneId(zoneId);
    } else {
      setExpandedZoneId((curr) => (curr === zoneId ? null : zoneId));
    }
  };

  const handleAddZone = () => {
    if (!canEdit) return;
    const newZone: ShippingZone = {
      id: `zone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: '',
      isActive: true,
      regions: [],
      deliveryTypes: [],
    };
    setZones((prev) => [...prev, newZone]);
    markDirty();
    if (isMobileViewport()) {
      setMobileModalZoneId(newZone.id);
    } else {
      setExpandedZoneId(newZone.id);
    }
  };

  const handleUpdateZone = (zoneId: string, nextZone: ShippingZone) => {
    if (!canEdit) return;
    setZones((prev) => prev.map((z) => (z.id === zoneId ? nextZone : z)));
    markDirty();
  };

  const handleDuplicateZone = (zone: ShippingZone) => {
    if (!canEdit) return;
    const rawCopy: ShippingZone = JSON.parse(JSON.stringify(zone));
    const copy: ShippingZone = {
      ...rawCopy,
      id: `zone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: zone.name ? `${zone.name} (copia)` : 'Zona (copia)',
      deliveryTypes: Array.isArray(rawCopy.deliveryTypes)
        ? rawCopy.deliveryTypes.map((dt, dtIdx) => {
            const newDtId = `dt-${Date.now()}-${dtIdx}-${Math.random().toString(36).slice(2, 6)}`;
            return {
              ...dt,
              id: newDtId,
              deliverySchedules: Array.isArray(dt.deliverySchedules)
                ? dt.deliverySchedules.map((sp, spIdx) => ({
                    ...sp,
                    id: `sp-${newDtId}-${spIdx}-${Math.random().toString(36).slice(2, 6)}`,
                  }))
                : [],
            };
          })
        : [],
    };
    setZones((prev) => [...prev, copy]);
    markDirty();
  };

  const handleDeleteZone = (zoneId: string) => {
    if (!canEdit) return;
    setZones((prev) => prev.filter((z) => z.id !== zoneId));
    if (expandedZoneId === zoneId) setExpandedZoneId(null);
    if (mobileModalZoneId === zoneId) setMobileModalZoneId(null);
    markDirty();
  };

  const mobileEditingZone = mobileModalZoneId
    ? zones.find((z) => z.id === mobileModalZoneId) || null
    : null;

  return (
    <div className="w-full space-y-2.5">
      <SellerPageHeader
        title="Envíos y plazos"
        saveStatus={saveStatus}
        lastPublishedAt={lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={onPublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Zonas de envío */}
        <section className="lg:col-span-8 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Zonas de envío</h2>
            <span className="text-xs md:text-[0.71875rem] text-slate-500">
              {zones.filter((z) => z.isActive).length} de {zones.length} activas
            </span>
          </div>

          <div className="space-y-2 md:space-y-1.5">
            {zones.map((zone) => {
              const isExpandedDesktop = expandedZoneId === zone.id;
              const regionsCount = zone.regions.length;
              const optionsCount = zone.deliveryTypes.length;

              if (isExpandedDesktop) {
                return (
                  <div key={zone.id} className="hidden md:block">
                    <ZoneEditorContent
                      zone={zone}
                      canEdit={canEdit}
                      collapseSignal={collapseSignal}
                      onUpdateZone={(next) => handleUpdateZone(zone.id, next)}
                      onDuplicateZone={() => handleDuplicateZone(zone)}
                      onDeleteZone={() => handleDeleteZone(zone.id)}
                      onCollapse={() => setExpandedZoneId(null)}
                    />
                  </div>
                );
              }

              return (
                <div
                  key={zone.id}
                  onClick={() => openZoneEditor(zone.id)}
                  className="group rounded-2xl border border-slate-200/85 bg-white hover:border-slate-300 px-3 sm:px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2 cursor-pointer transition-all"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-sm md:text-[0.84375rem] font-bold truncate ${
                          zone.name.trim() ? 'text-slate-900' : 'italic text-slate-400'
                        }`}
                      >
                        {zone.name.trim() || 'Sin nombre'}
                      </span>
                      <IoPencilOutline className="w-3.5 h-3.5 text-slate-400 opacity-70 group-hover:opacity-100 shrink-0" />
                    </div>
                    <p className="mt-0.5 text-xs md:text-[0.71875rem] text-slate-500 truncate">
                      {regionsCount} {regionsCount === 1 ? 'zona' : 'zonas'} de cobertura ·{' '}
                      {optionsCount} {optionsCount === 1 ? 'opción' : 'opciones'} de envío
                      {zone.deliveryTypes.length > 0
                        ? ` (${zone.deliveryTypes
                            .slice(0, 3)
                            .map((d) => (d.customName || '').trim() || DELIVERY_TEMPLATE_LABELS[d.template])
                            .join(', ')}${zone.deliveryTypes.length > 3 ? '…' : ''})`
                        : ''}
                    </p>
                  </div>

                  <div
                    className="flex items-center gap-1 sm:gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDuplicateZone(zone)}
                        title="Duplicar zona"
                        aria-label="Duplicar zona"
                        className="h-11 w-11 md:h-8 md:w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      >
                        <IoCopyOutline className="w-4 h-4" />
                      </Button>
                    )}

                    <ZoneStatusDropdown
                      isActive={zone.isActive}
                      disabled={!canEdit}
                      onChange={(active) => handleUpdateZone(zone.id, { ...zone, isActive: active })}
                    />

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => openZoneEditor(zone.id)}
                      aria-label="Expandir zona"
                      className="h-11 w-11 md:h-8 md:w-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                    >
                      <IoChevronDownOutline className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              );
            })}

            {canEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={handleAddZone}
                className="w-full min-h-11 md:min-h-0 h-auto rounded-2xl border-slate-200/85 bg-white hover:bg-slate-50 px-3 py-2.5 md:py-2 text-sm md:text-[0.78125rem] font-semibold text-slate-800 shadow-none select-none active:scale-[0.98]"
              >
                <span className="w-4 h-4 rounded-full border border-slate-400 flex items-center justify-center">
                  <IoAddOutline className="w-3 h-3 text-slate-700" />
                </span>
                <span>Agregar zona de envío</span>
              </Button>
            )}
          </div>
        </section>

        {/* Pedidos mínimos */}
        <section className="lg:col-span-4 lg:sticky lg:top-24 space-y-2 min-w-0">
          <div>
            <h2 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Pedidos mínimos</h2>
            <p className="hidden md:block text-[0.71875rem] text-slate-500 mt-0.5">
              Define montos mínimos de compra según la modalidad elegida por el cliente.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/85 bg-white p-3 space-y-2.5">
            <Field className="gap-1">
              <FieldLabel className="text-xs font-bold text-slate-800">
                Pedido mínimo general
              </FieldLabel>
              <InputGroup className="h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none">
                <InputGroupAddon align="inline-start">
                  <InputGroupText className="text-xs font-semibold text-slate-500">
                    {settings.currency || 'PEN'}
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  type="number"
                  min={0}
                  step="1"
                  disabled={!canEdit}
                  value={minOrder.general ?? 0}
                  onChange={(e) => {
                    if (!canEdit) return;
                    onChangeMinOrder({
                      ...minOrder,
                      general: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                    });
                    markDirty();
                  }}
                  placeholder="0 = sin mínimo"
                  className="h-full pr-3 text-base md:text-[0.8125rem] text-slate-900 tabular-nums disabled:opacity-65"
                />
              </InputGroup>
              <FieldDescription className="text-xs md:text-[0.6875rem] text-slate-400">
                Aplica a toda compra (0 = desactivado)
              </FieldDescription>
            </Field>

            <Field className="gap-1">
              <FieldLabel className="text-xs font-bold text-slate-800">
                Pedido mínimo para envío
              </FieldLabel>
              <InputGroup className="h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none">
                <InputGroupAddon align="inline-start">
                  <InputGroupText className="text-xs font-semibold text-slate-500">
                    {settings.currency || 'PEN'}
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  type="number"
                  min={0}
                  step="1"
                  disabled={!canEdit}
                  value={minOrder.delivery ?? ''}
                  onChange={(e) => {
                    if (!canEdit) return;
                    onChangeMinOrder({
                      ...minOrder,
                      delivery: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                    });
                    markDirty();
                  }}
                  placeholder="Sin mínimo de envío"
                  className="h-full pr-3 text-base md:text-[0.8125rem] text-slate-900 tabular-nums disabled:opacity-65"
                />
              </InputGroup>
              <FieldDescription className="text-xs md:text-[0.6875rem] text-slate-400">
                Vacío = sin mínimo para envío
              </FieldDescription>
            </Field>

            <Field className="gap-1">
              <FieldLabel className="text-xs font-bold text-slate-800">
                Pedido mínimo para retiro
              </FieldLabel>
              <InputGroup className="h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none">
                <InputGroupAddon align="inline-start">
                  <InputGroupText className="text-xs font-semibold text-slate-500">
                    {settings.currency || 'PEN'}
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  type="number"
                  min={0}
                  step="1"
                  disabled={!canEdit}
                  value={minOrder.pickup ?? ''}
                  onChange={(e) => {
                    if (!canEdit) return;
                    onChangeMinOrder({
                      ...minOrder,
                      pickup: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                    });
                    markDirty();
                  }}
                  placeholder="Sin mínimo de retiro"
                  className="h-full pr-3 text-base md:text-[0.8125rem] text-slate-900 tabular-nums disabled:opacity-65"
                />
              </InputGroup>
              <FieldDescription className="text-xs md:text-[0.6875rem] text-slate-400">
                Vacío = sin mínimo para retiro
              </FieldDescription>
            </Field>
          </div>
        </section>
      </div>

      {/* Mobile Full-Height Zone Edit Sheet */}
      <Sheet
        open={Boolean(mobileEditingZone)}
        onOpenChange={(open) => {
          if (!open) setMobileModalZoneId(null);
        }}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="md:hidden h-dvh rounded-none border-0 p-0 flex flex-col bg-white"
        >
          <SheetTitle className="sr-only">Editar zona de envío</SheetTitle>
          <div className="flex items-center justify-end px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileModalZoneId(null)}
              aria-label="Cerrar editor de zona"
              className="w-11 h-11 rounded-xl text-slate-500 hover:text-slate-900"
            >
              <IoCloseOutline className="w-5 h-5" />
            </Button>
          </div>
          {mobileEditingZone && (
            <div className="flex-1 overflow-y-auto px-3 pb-[max(6.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]">
              <ZoneEditorContent
                zone={mobileEditingZone}
                canEdit={canEdit}
                collapseSignal={collapseSignal}
                onUpdateZone={(next) => handleUpdateZone(mobileEditingZone.id, next)}
                onDuplicateZone={() => handleDuplicateZone(mobileEditingZone)}
                onDeleteZone={() => handleDeleteZone(mobileEditingZone.id)}
                onCollapse={() => setMobileModalZoneId(null)}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};
