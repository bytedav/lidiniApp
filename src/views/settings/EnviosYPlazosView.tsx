import React, { useMemo, useRef, useState } from 'react';
import {
  CALLAO_DISTRICTS,
  LIMA_METROPOLITANA_DISTRICTS,
  LIMA_PROVINCIAS,
  PERU_OTHER_DEPARTMENTS,
  PROVINCIAS_DEPARTAMENTOS,
} from '../../data/peruRegions';
import { AnchoredPopover } from '../../components/AnchoredPopover';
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
  createDefaultShippingZones,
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
  onChange: (active: boolean) => void;
}

const ZoneStatusDropdown: React.FC<ZoneStatusDropdownProps> = ({ isActive, onChange }) => {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="relative">
      <button
        ref={anchorRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
          isActive
            ? 'bg-[#dcfce7] text-[#15803d] hover:bg-[#bbf7d0]/80'
            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${isActive ? 'bg-[#16a34a]' : 'bg-slate-400'}`}
        />
        <span>{isActive ? 'Activo' : 'Pausado'}</span>
        <IoChevronDownOutline className="w-3.5 h-3.5 opacity-80" />
      </button>

      <AnchoredPopover
        open={open}
        anchorRef={anchorRef}
        onClose={() => setOpen(false)}
        placement="bottom-end"
        zIndex={170}
        className="w-36 bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-[13px]"
      >
        <button
          type="button"
          onClick={() => {
            onChange(true);
            setOpen(false);
          }}
          className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-slate-50 cursor-pointer ${
            isActive ? 'font-semibold text-[#15803d]' : 'text-slate-700'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
          <span>Activo</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(false);
            setOpen(false);
          }}
          className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-slate-50 cursor-pointer ${
            !isActive ? 'font-semibold text-slate-900' : 'text-slate-700'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-slate-400" />
          <span>Pausado</span>
        </button>
      </AnchoredPopover>
    </div>
  );
};

interface DeliveryTypeCardProps {
  index: number;
  item: ShippingDeliveryType;
  /** true: el tipo de envío se muestra resumido y se despliega con "Editar". */
  startCollapsed?: boolean;
  onChange: (updated: ShippingDeliveryType) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const DeliveryTypeCard: React.FC<DeliveryTypeCardProps> = ({
  index,
  item,
  startCollapsed = false,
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

  const updateField = <K extends keyof ShippingDeliveryType>(key: K, value: ShippingDeliveryType[K]) => {
    onChange({ ...item, [key]: value });
  };

  const handleTemplateChange = (nextTpl: ShippingDeliveryTemplate) => {
    const templateDefaults = createDefaultDeliveryType(nextTpl);
    const keepPayment = Boolean(item.paymentAhead || item.paymentOnDelivery);
    onChange({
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

  const pickupAddressMissing = isPickup && (!item.pickupAddress || !item.pickupAddress.trim());

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
      {/* Delivery Type Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-6 h-6 rounded-full bg-[#164e43] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
            {index + 1}
          </span>
          <span className="text-[14px] font-bold text-slate-900 truncate">
            {bodyCollapsed
              ? (item.customName || '').trim() || DELIVERY_TEMPLATE_LABELS[item.template]
              : 'Tipo de envío'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const nextReady = !bodyCollapsed;
              updateField('isReady', nextReady);
              setBodyCollapsed(nextReady);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12.5px] font-semibold transition-colors cursor-pointer ${
              bodyCollapsed
                ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
            }`}
          >
            <IoCheckmarkOutline className="w-3.5 h-3.5" />
            <span>{bodyCollapsed ? 'Editar' : 'Listo'}</span>
          </button>

          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicar tipo de envío"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <IoCopyOutline className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onDelete}
            title="Eliminar tipo de envío"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <IoTrashOutline className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!bodyCollapsed && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* Template Dropdown */}
          <div className="space-y-2">
            <div className="relative">
              <select
                value={item.template}
                onChange={(e) => handleTemplateChange(e.target.value as ShippingDeliveryTemplate)}
                className="w-full appearance-none rounded-xl border border-[#164e43]/40 bg-white px-3.5 py-2.5 pr-9 text-[14px] font-medium text-slate-900 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 cursor-pointer"
              >
                <option value="motorizado">Motorizado</option>
                <option value="olva">Olva Courier</option>
                <option value="shalom">Shalom</option>
                <option value="recojo_tienda">Recojo en tienda</option>
                <option value="personalizado">Personalizado / Otro</option>
              </select>
              <IoChevronDownOutline className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {(item.template === 'personalizado' || item.template === 'olva' || item.template === 'shalom') && (
              <div>
                {item.template !== 'personalizado' && (
                  <label className="block text-[12px] font-semibold text-slate-600 mb-1">
                    Nombre visible para el cliente
                  </label>
                )}
                <input
                  type="text"
                  value={item.customName ?? ''}
                  onChange={(e) => updateField('customName', e.target.value)}
                  placeholder={
                    item.template === 'personalizado'
                      ? 'Ej: Courier local, Envío express, Flores Lima...'
                      : DEFAULT_COURIER_NAMES[item.template] || ''
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15"
                />
              </div>
            )}
          </div>

          {isPickup ? (
            <>
              {/* Punto de recojo */}
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPickupPointOpen((v) => !v)}
                  className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
                >
                  <span>Punto de recojo</span>
                  {pickupPointOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {pickupPointOpen && (
                  <div className="mt-3 space-y-4">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        Nombre del punto
                      </label>
                      <input
                        type="text"
                        value={item.pickupPointName || ''}
                        onChange={(e) => updateField('pickupPointName', e.target.value)}
                        placeholder="Ej. Almacén Gamarra"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15"
                      />
                      <p className="mt-1 text-[12px] text-slate-500">
                        Se usa cuando tienes más de un punto de recojo.
                      </p>
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        Dirección completa
                      </label>
                      <textarea
                        value={item.pickupAddress || ''}
                        onBlur={() => setPickupAddressTouched(true)}
                        onChange={(e) => updateField('pickupAddress', e.target.value)}
                        rows={3}
                        placeholder="Calle, número y referencia — tal como el vendedor se la enviará al cliente"
                        className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none transition-all resize-y ${
                          pickupAddressMissing
                            ? 'border-rose-600 focus:ring-2 focus:ring-rose-500/15'
                            : 'border-slate-200 focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15'
                        }`}
                      />
                      {(pickupAddressMissing || pickupAddressTouched) && pickupAddressMissing && (
                        <p className="mt-1 text-[12.5px] font-medium text-rose-700">
                          La dirección del punto de recojo es obligatoria.
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        Link de Google Maps (opcional)
                      </label>
                      <input
                        type="url"
                        value={item.pickupMapsUrl || ''}
                        onChange={(e) => updateField('pickupMapsUrl', e.target.value)}
                        placeholder="https://maps.app.goo.gl/..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Horario de atención */}
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPickupHoursOpen((v) => !v)}
                  className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
                >
                  <span>Horario de atención</span>
                  {pickupHoursOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {pickupHoursOpen && (
                  <div className="mt-2 space-y-2">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={copyMondayToOpenDays}
                        className="text-[12.5px] font-semibold text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer"
                      >
                        Copiar el horario del lunes a los días abiertos
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {pickupHours.map((dayRow) => (
                        <div key={dayRow.day} className="py-3 flex flex-col sm:flex-row sm:items-start gap-3">
                          <div className="flex items-center gap-3 w-28 shrink-0 pt-1">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={dayRow.isOpen}
                              onClick={() => {
                                const next = pickupHours.map((d) =>
                                  d.day === dayRow.day ? { ...d, isOpen: !d.isOpen } : d
                                );
                                onChange({
                                  ...item,
                                  pickupHours: next,
                                  deliveryDaysMode: derivePickupDaysMode(next),
                                  deliverySchedules: [],
                                });
                              }}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                dayRow.isOpen ? 'bg-[#164e43]' : 'bg-slate-200'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                                  dayRow.isOpen ? 'translate-x-6' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <div className="leading-tight">
                              <div className="text-[13.5px] font-semibold text-slate-900">
                                {dayRow.day}
                              </div>
                              <div className="text-[11.5px] text-slate-400">
                                {dayRow.isOpen ? 'Abierto' : 'Cerrado'}
                              </div>
                            </div>
                          </div>

                          {dayRow.isOpen ? (
                            <div className="flex-1 space-y-2">
                              {dayRow.slots.map((slot, sIdx) => (
                                <div key={slot.id} className="flex flex-wrap items-center gap-2">
                                  <select
                                    value={slot.open}
                                    onChange={(e) => {
                                      const next = pickupHours.map((d) =>
                                        d.day === dayRow.day
                                          ? {
                                              ...d,
                                              slots: d.slots.map((s) =>
                                                s.id === slot.id ? { ...s, open: e.target.value } : s
                                              ),
                                            }
                                          : d
                                      );
                                      updateField('pickupHours', next);
                                    }}
                                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                                  >
                                    {TIME_OPTIONS.map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                  <span className="text-slate-400 text-sm">-</span>
                                  <select
                                    value={slot.close}
                                    onChange={(e) => {
                                      const next = pickupHours.map((d) =>
                                        d.day === dayRow.day
                                          ? {
                                              ...d,
                                              slots: d.slots.map((s) =>
                                                s.id === slot.id ? { ...s, close: e.target.value } : s
                                              ),
                                            }
                                          : d
                                      );
                                      updateField('pickupHours', next);
                                    }}
                                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                                  >
                                    {TIME_OPTIONS.map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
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
                                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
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
                                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-slate-500 hover:text-[#164e43] cursor-pointer"
                              >
                                <IoAddOutline className="w-3.5 h-3.5" />
                                <span>Agregar horario</span>
                              </button>
                            </div>
                          ) : (
                            <div className="text-[12.5px] text-slate-400 pt-2">No atiende</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Plazo para recojo */}
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPickupLeadOpen((v) => !v)}
                  className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
                >
                  <span>Plazo para recojo</span>
                  {pickupLeadOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {pickupLeadOpen && (
                  <div className="mt-3 space-y-4">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        El pedido queda listo en
                      </label>
                      <div className="flex items-center gap-2">
                        <input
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
                          className="w-24 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                        />
                        <select
                          value={item.pickupReadyUnit || 'horas'}
                          onChange={(e) => {
                            const unit = e.target.value as 'minutos' | 'horas' | 'días';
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
                          className="w-36 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                        >
                          <option value="minutos">minutos</option>
                          <option value="horas">horas</option>
                          <option value="días">días</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        Hora de corte (opcional)
                      </label>
                      <select
                        value={item.pickupCutoffTime || 'Sin hora de corte'}
                        onChange={(e) => {
                          const cutoff = e.target.value;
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
                        className="w-full sm:w-52 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                      >
                        {CUTOFF_TIME_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[12px] text-slate-500">
                        Pedidos después de esta hora quedan listos al día siguiente.
                      </p>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <label className="text-[13px] font-semibold text-slate-800">
                          Promesa al cliente
                        </label>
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
                          className="px-3 py-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-semibold text-slate-700 cursor-pointer transition-colors"
                        >
                          Se genera automáticamente
                        </button>
                      </div>
                      <textarea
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
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 outline-none focus:border-[#164e43] resize-y"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Costo de envío */}
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCostOpen((v) => !v)}
                  className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
                >
                  <span>Costo de envío</span>
                  {costOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {costOpen && (
                  <div className="mt-3 space-y-3">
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
                          <button
                            key={mode}
                            type="button"
                            onClick={() => updateField('costMode', mode)}
                            className={`px-3.5 py-2 rounded-xl text-[13px] font-semibold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#164e43] text-white border-[#164e43]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}

                      {item.costMode === 'fijo' && (
                        <div className="inline-flex items-center gap-2 ml-0 sm:ml-1">
                          <span className="text-[13px] font-medium text-slate-500">S/</span>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.fixedCost || ''}
                            onChange={(e) => updateField('fixedCost', e.target.value)}
                            placeholder="10"
                            className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                          />
                        </div>
                      )}

                      {item.costMode === 'rango' && (
                        <div className="inline-flex flex-wrap items-center gap-2 ml-0 sm:ml-1">
                          <span className="text-[13px] text-slate-500">Mín S/</span>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.minCost || ''}
                            onChange={(e) => updateField('minCost', e.target.value)}
                            className="w-20 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                          />
                          <span className="text-[13px] text-slate-500">Máx S/</span>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.maxCost || ''}
                            onChange={(e) => updateField('maxCost', e.target.value)}
                            className="w-20 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                          />
                        </div>
                      )}
                    </div>

                    {item.costMode === 'gratis' && (
                      <p className="text-[12.5px] text-slate-500">El envío no tiene costo.</p>
                    )}

                    {(item.costMode === 'fijo' || item.costMode === 'rango') && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 relative min-w-0">
                          <span className="text-[13px] font-semibold text-slate-800 whitespace-nowrap">
                            Envío gratis desde
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowFreeFromHelp((v) => !v)}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                            aria-label="Ayuda sobre envío gratis desde"
                          >
                            <IoHelpCircleOutline className="w-4 h-4" />
                          </button>
                          {showFreeFromHelp && (
                            <div className="absolute left-0 top-7 z-30 w-64 rounded-xl border border-slate-200 bg-white p-2.5 text-[12px] text-slate-600 shadow-lg">
                              Si el pedido supera este monto total, Maya ofrecerá envío gratuito automáticamente.
                            </div>
                          )}
                          <span className="text-[13px] text-slate-500 ml-0.5 sm:ml-1">S/</span>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={item.freeShippingFrom || ''}
                            onChange={(e) => updateField('freeShippingFrom', e.target.value)}
                            placeholder="Ej. 150"
                            className="w-24 sm:w-28 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43]"
                          />
                        </div>
                        <span className="text-[12px] text-slate-400 shrink-0">Opcional</span>
                      </div>
                    )}

                    {item.costMode === 'transportista' && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2 text-[13px]">
                          <span className="font-semibold text-slate-800">Referencia</span>
                          <span className="text-[12px] text-slate-400">Opcional</span>
                        </div>
                        <input
                          type="text"
                          value={item.carrierReference || ''}
                          onChange={(e) => updateField('carrierReference', e.target.value)}
                          placeholder="Ej: tarifa de courier según destino"
                          className="w-full sm:w-80 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43]"
                        />
                        <p className="text-[12px] text-slate-500">
                          Tu vendedor dirá que se paga aparte, al transportista.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Plazos de entrega */}
              <div className="pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setScheduleOpen((v) => !v)}
                  className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
                >
                  <span>Plazos de entrega</span>
                  {scheduleOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {scheduleOpen && (
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[13px] text-slate-700">¿Qué días entregas pedidos?</span>
                      <select
                        value={item.deliveryDaysMode}
                        onChange={(e) =>
                          updateField('deliveryDaysMode', e.target.value as ShippingDeliveryDaysMode)
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                      >
                        <option value="Todos los días">Todos los días</option>
                        <option value="Lunes a Viernes">Lunes a Viernes</option>
                        <option value="Lunes a Sábado">Lunes a Sábado</option>
                        <option value="Personalizado">Personalizado</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-12 gap-2 sm:gap-3 text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400 pt-1">
                      <div className="col-span-6 sm:col-span-5">Horario</div>
                      <div className="col-span-6 sm:col-span-7">Promesa al cliente</div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {item.deliverySchedules.map((row) => (
                        <div
                          key={row.id}
                          className="py-2.5 flex items-center gap-1.5 sm:grid sm:grid-cols-12 sm:gap-2.5"
                        >
                          <div className="sm:col-span-5 flex items-center gap-1 sm:gap-2 shrink-0">
                            <select
                              value={row.from}
                              onChange={(e) =>
                                updateField(
                                  'deliverySchedules',
                                  item.deliverySchedules.map((r) =>
                                    r.id === row.id ? { ...r, from: e.target.value } : r
                                  )
                                )
                              }
                              className="rounded-xl border border-slate-200 bg-white px-1.5 sm:px-2.5 py-1.5 sm:py-2 text-[12px] sm:text-[13px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                            >
                              {TIME_OPTIONS.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                            <span className="text-[11.5px] sm:text-[12.5px] text-slate-400">a</span>
                            <select
                              value={row.to}
                              onChange={(e) =>
                                updateField(
                                  'deliverySchedules',
                                  item.deliverySchedules.map((r) =>
                                    r.id === row.id ? { ...r, to: e.target.value } : r
                                  )
                                )
                              }
                              className="rounded-xl border border-slate-200 bg-white px-1.5 sm:px-2.5 py-1.5 sm:py-2 text-[12px] sm:text-[13px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                            >
                              {TIME_OPTIONS.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex-1 min-w-0 sm:col-span-7 flex items-center gap-1 sm:gap-2">
                            <input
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
                              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[12.5px] sm:text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43]"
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
                              className="p-1.5 sm:p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {/* Resto de horarios */}
                      <div className="py-2.5 grid grid-cols-12 gap-2 sm:gap-2.5 items-center relative">
                        <div className="col-span-5 flex items-center gap-1 text-[12px] sm:text-[13px] italic text-slate-600 min-w-0">
                          <span className="leading-tight">Resto de horarios (opcional)</span>
                          <button
                            type="button"
                            onClick={() => setShowOtherScheduleHelp((v) => !v)}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                            aria-label="Ayuda sobre resto de horarios"
                          >
                            <IoHelpCircleOutline className="w-4 h-4" />
                          </button>
                          {showOtherScheduleHelp && (
                            <div className="absolute left-0 top-9 z-30 w-64 not-italic rounded-xl border border-slate-200 bg-white p-2.5 text-[12px] text-slate-600 shadow-lg">
                              Promesa general cuando el pedido llega fuera de los horarios detallados.
                            </div>
                          )}
                        </div>
                        <div className="col-span-7">
                          <input
                            type="text"
                            value={item.otherSchedulesNote || ''}
                            onChange={(e) => updateField('otherSchedulesNote', e.target.value)}
                            placeholder="Ej. 1-2 días hábiles"
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3.5 py-2 text-[12.5px] sm:text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43]"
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
                      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:text-[#164e43] cursor-pointer pt-1"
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
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPaymentOpen((v) => !v)}
              className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
            >
              <span>Forma de pago</span>
              {paymentOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {paymentOpen && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                    className={`text-left rounded-xl border p-3.5 flex items-start gap-3 transition-all cursor-pointer ${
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
                      <div className="text-[13px] font-bold text-slate-900">Según formas de pago</div>
                      <div className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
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
                    className={`text-left rounded-xl border p-3.5 flex items-start gap-3 transition-all cursor-pointer ${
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
                      <div className="text-[13px] font-bold text-slate-900">Pago adelantado</div>
                      <div className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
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
                    className={`text-left rounded-xl border p-3.5 flex items-start gap-3 transition-all cursor-pointer ${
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
                      <div className="text-[13px] font-bold text-slate-900">Contraentrega</div>
                      <div className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
                        Permite pagar cuando el cliente recibe su pedido
                      </div>
                    </div>
                  </button>
                </div>

                {item.paymentAhead && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.allowPartialPayments}
                        onClick={() => updateField('allowPartialPayments', !item.allowPartialPayments)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          item.allowPartialPayments ? 'bg-[#164e43]' : 'bg-slate-200'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                            item.allowPartialPayments ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <span className="text-[13px] font-medium text-slate-800">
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
                              className={`w-10 h-10 rounded-xl text-[13px] font-bold border transition-colors cursor-pointer flex items-center justify-center ${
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
                          <div className="text-[12px] font-medium text-slate-500">
                            Mínimo a adelantar
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] text-slate-400">
                              {item.partialPaymentUnit}
                            </span>
                            <input
                              type="number"
                              min={1}
                              value={item.partialPaymentMin || ''}
                              onChange={(e) => updateField('partialPaymentMin', e.target.value)}
                              placeholder="50"
                              className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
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
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRequiredOpen((v) => !v)}
              className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
            >
              <span>Datos obligatorios</span>
              {requiredOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {requiredOpen && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                  {REQUIRED_FIELDS_META.map((rf) => {
                    const checked = item.requiredFields.includes(rf.key);
                    return (
                      <button
                        key={rf.key}
                        type="button"
                        onClick={() => toggleRequiredField(rf.key)}
                        className="flex items-center gap-2.5 text-left text-[13px] text-slate-800 hover:text-slate-950 cursor-pointer py-0.5"
                      >
                        <span
                          className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#164e43] border-[#164e43] text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                        </span>
                        <span className="truncate">{rf.label}</span>
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  value={item.customGuideField || ''}
                  onChange={(e) => updateField('customGuideField', e.target.value)}
                  placeholder="Ej: Nombre del guía"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43]"
                />
              </div>
            )}
          </div>

          {/* Reglas adicionales de envío (opcional) */}
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRulesOpen((v) => !v)}
              className="w-full flex items-center justify-between py-1 text-[13.5px] font-bold text-slate-900 cursor-pointer"
            >
              <span>Reglas adicionales de envío (opcional)</span>
              {rulesOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {rulesOpen && (
              <div className="mt-2.5">
                <textarea
                  value={item.additionalRules || ''}
                  onChange={(e) => updateField('additionalRules', e.target.value)}
                  rows={2}
                  placeholder="Ej: Indicar al cliente que el motorizado espera máximo 10 minutos en puerta."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] resize-y"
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
  onUpdateZone: (next: ShippingZone) => void;
  onDuplicateZone: () => void;
  onDeleteZone: () => void;
  onCollapse: () => void;
}

const ZoneEditorContent: React.FC<ZoneEditorContentProps> = ({
  zone,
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
  const othersAnchorRef = useRef<HTMLButtonElement>(null);

  const nameMissing = !zone.name.trim();

  const toggleGroupRegions = (groupItems: string[]) => {
    const allPresent = groupItems.every((r) => zone.regions.includes(r));
    const nextRegions = allPresent
      ? zone.regions.filter((r) => !groupItems.includes(r))
      : Array.from(new Set([...zone.regions, ...groupItems]));
    onUpdateZone({ ...zone, regions: nextRegions });
  };

  const addCustomRegions = (raw: string) => {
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
    onUpdateZone({ ...zone, regions: zone.regions.filter((r) => r !== region) });
  };

  const isGroupSelected = (groupItems: string[]) =>
    groupItems.length > 0 && groupItems.every((item) => zone.regions.includes(item));

  const filteredDepartments = PERU_OTHER_DEPARTMENTS.filter((dept) =>
    dept.name.toLowerCase().includes(deptSearch.trim().toLowerCase())
  );

  const handleAddDeliveryTemplate = (tpl: ShippingDeliveryTemplate) => {
    const created = createDefaultDeliveryType(tpl);
    setFreshDeliveryIds((prev) => [...prev, created.id]);
    onUpdateZone({
      ...zone,
      deliveryTypes: [...zone.deliveryTypes, created],
    });
    setShowTemplateBar(false);
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Zone Header */}
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <input
            type="text"
            value={zone.name}
            onBlur={() => setNameTouched(true)}
            onChange={(e) => onUpdateZone({ ...zone, name: e.target.value })}
            placeholder="Sin nombre"
            className={`w-full rounded-xl border bg-white px-3.5 py-2 text-[15px] font-bold text-slate-900 placeholder:italic placeholder:font-semibold placeholder:text-slate-400 outline-none transition-all ${
              nameMissing && nameTouched
                ? 'border-rose-600 focus:ring-2 focus:ring-rose-500/15'
                : nameMissing
                  ? 'border-transparent hover:border-slate-200 focus:border-[#164e43]'
                  : 'border-transparent hover:border-slate-200 focus:border-[#164e43]'
            }`}
          />
          {nameMissing ? (
            <p className={`mt-1 px-1 text-[12.5px] ${nameTouched ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
              {nameTouched ? 'El nombre de la zona es obligatorio.' : 'Ponle un nombre para guardar esta zona'}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onDuplicateZone}
            title="Duplicar zona"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <IoCopyOutline className="w-4 h-4" />
          </button>

          <ZoneStatusDropdown
            isActive={zone.isActive}
            onChange={(active) => onUpdateZone({ ...zone, isActive: active })}
          />

          <button
            type="button"
            onClick={onCollapse}
            aria-label="Contraer zona"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <IoChevronUpOutline className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Zone Body */}
      <div className="p-4 sm:p-5 space-y-6">
        {/* Regiones cubiertas */}
        <div className="space-y-3">
          <div>
            <h3 className="text-[13.5px] font-bold text-slate-900">Regiones cubiertas</h3>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Estados, ciudades, barrios o áreas donde puedes entregar. Presiona Enter para agregar.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 focus-within:border-[#164e43] focus-within:ring-2 focus-within:ring-[#164e43]/15 transition-all">
            {zone.regions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2 max-h-60 overflow-y-auto pr-1">
                {zone.regions.map((region) => (
                  <span
                    key={region}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0] text-[12.5px] font-medium"
                  >
                    <span>{region}</span>
                    <button
                      type="button"
                      onClick={() => removeRegion(region)}
                      aria-label={`Quitar ${region}`}
                      className="text-[#164e43]/70 hover:text-[#164e43] cursor-pointer"
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <input
              type="text"
              value={regionInput}
              data-dirty-ignore
              onChange={(e) => setRegionInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addCustomRegions(regionInput);
                }
              }}
              placeholder="Ej: Miraflores"
              className="w-full text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none bg-transparent"
            />
          </div>

          {zone.regions.length === 0 && (
            <p className="text-[12px] text-slate-500">Aún no agregaste distritos.</p>
          )}

          {/* Quick Region Pills */}
          <div className="flex flex-wrap items-center gap-2">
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
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12.5px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#ecfdf5] text-[#164e43] border-[#6ee7b7]'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {selected ? (
                    <IoCheckmarkOutline className="w-3.5 h-3.5 text-[#164e43]" />
                  ) : (
                    <IoAddOutline className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span>{grp.label}</span>
                  <span className="text-[11px] opacity-70">({grp.count})</span>
                </button>
              );
            })}

            <button
              ref={othersAnchorRef}
              type="button"
              onClick={() => setOthersOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12.5px] font-medium transition-colors cursor-pointer ${
                othersOpen || PERU_OTHER_DEPARTMENTS.some((d) => isGroupSelected(d.subRegions))
                  ? 'bg-[#ecfdf5] text-[#164e43] border-[#6ee7b7]'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <IoAddOutline className="w-3.5 h-3.5" />
              <span>Otros</span>
              <IoChevronDownOutline className="w-3.5 h-3.5 opacity-75" />
            </button>

            <AnchoredPopover
              open={othersOpen}
              anchorRef={othersAnchorRef}
              onClose={() => setOthersOpen(false)}
              placement="bottom-start"
              zIndex={180}
              className="w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="p-2.5 border-b border-slate-100">
                <div className="relative">
                  <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={deptSearch}
                    data-dirty-ignore
                    onChange={(e) => setDeptSearch(e.target.value)}
                    placeholder="Buscar departamento"
                    autoFocus
                    className="w-full rounded-xl border-2 border-[#164e43] bg-white pl-9 pr-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 outline-none"
                  />
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto py-1">
                {filteredDepartments.map((dept) => {
                  const deptSelected = isGroupSelected(dept.subRegions);
                  return (
                    <button
                      key={dept.name}
                      type="button"
                      onClick={() => toggleGroupRegions(dept.subRegions)}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between text-[13px] transition-colors cursor-pointer ${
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
                      <span className="text-[12px] text-slate-400 tabular-nums">{dept.count}</span>
                    </button>
                  );
                })}
                {filteredDepartments.length === 0 && (
                  <div className="px-4 py-3 text-[12.5px] text-slate-400 text-center">
                    Sin coincidencias
                  </div>
                )}
              </div>
            </AnchoredPopover>
          </div>
        </div>

        {/* Tipos de entrega */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-slate-900">Tipos de entrega</h3>
            <button
              type="button"
              onClick={() => setShowTemplateBar((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold transition-colors cursor-pointer"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar</span>
            </button>
          </div>

          {showTemplateBar && (
            <div className="flex flex-wrap items-center gap-2 py-1">
              <span className="text-[12.5px] text-slate-400 mr-1">Plantillas:</span>
              {(
                [
                  ['motorizado', 'Motorizado'],
                  ['olva', 'Olva'],
                  ['shalom', 'Shalom'],
                  ['recojo_tienda', 'Recojo en tienda'],
                ] as Array<[ShippingDeliveryTemplate, string]>
              ).map(([tpl, label]) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => handleAddDeliveryTemplate(tpl)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#6ee7b7] hover:text-[#164e43] text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleAddDeliveryTemplate('personalizado')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-[#ecfdf5] hover:border-[#6ee7b7] hover:text-[#164e43] text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                <IoAddOutline className="w-3.5 h-3.5" />
                <span>Personalizado / Otro</span>
              </button>
            </div>
          )}

          {zone.deliveryTypes.length === 0 ? (
            <p className="text-[12.5px] text-slate-500">Aún no agregaste tipos de entrega.</p>
          ) : (
            <div className="space-y-4">
              {zone.deliveryTypes.map((dt, idx) => (
                <DeliveryTypeCard
                  key={dt.id}
                  index={idx}
                  item={dt}
                  startCollapsed={!freshDeliveryIds.includes(dt.id)}
                  onChange={(updatedDt) =>
                    onUpdateZone({
                      ...zone,
                      deliveryTypes: zone.deliveryTypes.map((d) =>
                        d.id === dt.id ? updatedDt : d
                      ),
                    })
                  }
                  onDuplicate={() => {
                    const cloned: ShippingDeliveryType = {
                      ...JSON.parse(JSON.stringify(dt)),
                      id: `dt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    };
                    setFreshDeliveryIds((prev) => [...prev, cloned.id]);
                    onUpdateZone({
                      ...zone,
                      deliveryTypes: [...zone.deliveryTypes, cloned],
                    });
                  }}
                  onDelete={() =>
                    onUpdateZone({
                      ...zone,
                      deliveryTypes: zone.deliveryTypes.filter((d) => d.id !== dt.id),
                    })
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Zone Footer */}
      <div className="px-4 sm:px-5 py-3 border-t border-slate-100 flex items-center justify-end gap-4 bg-white">
        <button
          type="button"
          onClick={() => onUpdateZone({ ...zone, isActive: !zone.isActive })}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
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
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
        >
          <IoTrashOutline className="w-4 h-4" />
        </button>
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
}) => {
  const [expandedZoneId, setExpandedZoneId] = useState<string | null>(null);
  const [mobileModalZoneId, setMobileModalZoneId] = useState<string | null>(null);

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
    setZones((prev) => prev.map((z) => (z.id === zoneId ? nextZone : z)));
    markDirty();
  };

  const handleDuplicateZone = (zone: ShippingZone) => {
    const copy: ShippingZone = {
      ...JSON.parse(JSON.stringify(zone)),
      id: `zone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: zone.name ? `${zone.name} (copia)` : 'Zona (copia)',
    };
    setZones((prev) => [...prev, copy]);
    markDirty();
  };

  const handleDeleteZone = (zoneId: string) => {
    setZones((prev) => prev.filter((z) => z.id !== zoneId));
    if (expandedZoneId === zoneId) setExpandedZoneId(null);
    if (mobileModalZoneId === zoneId) setMobileModalZoneId(null);
    markDirty();
  };

  const mobileEditingZone = mobileModalZoneId
    ? zones.find((z) => z.id === mobileModalZoneId) || null
    : null;

  return (
    <div className="max-w-5xl mx-auto px-2 sm:px-6 py-3 sm:py-5 space-y-6">
      <SellerPageHeader
        title="Envíos y plazos"
        subtitle="Define las zonas de entrega, tipos de envío y plazos que maneja tu vendedor IA."
        saveStatus={saveStatus}
        lastPublishedAt={lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={onPublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
        extraMenuItems={[
          {
            label: 'Restaurar zonas predeterminadas',
            onClick: () => {
              setZones(createDefaultShippingZones());
              setExpandedZoneId(null);
              markDirty();
              notifyAction('Zonas Lima y Provincias restauradas', 'info');
            },
          },
        ]}
      />

      {/* Zonas de envío */}
      <section className="space-y-3">
        <h2 className="text-[13.5px] font-bold text-slate-900">Zonas de envío</h2>

        <div className="space-y-3">
          {zones.map((zone) => {
            const isExpandedDesktop = expandedZoneId === zone.id;
            const regionsCount = zone.regions.length;
            const optionsCount = zone.deliveryTypes.length;

            if (isExpandedDesktop) {
              return (
                <div key={zone.id} className="hidden md:block">
                  <ZoneEditorContent
                    zone={zone}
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
                className="group rounded-2xl border border-slate-200/90 bg-white hover:border-slate-300 px-4 sm:px-5 py-4 flex items-center justify-between gap-3 cursor-pointer transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[15px] font-bold truncate ${
                        zone.name.trim() ? 'text-slate-900' : 'italic text-slate-400'
                      }`}
                    >
                      {zone.name.trim() || 'Sin nombre'}
                    </span>
                    <IoPencilOutline className="w-3.5 h-3.5 text-slate-400 opacity-70 group-hover:opacity-100 shrink-0" />
                  </div>
                  <p className="mt-1 text-[12.5px] text-slate-500">
                    {regionsCount} {regionsCount === 1 ? 'zona' : 'zonas'} de cobertura ·{' '}
                    {optionsCount} {optionsCount === 1 ? 'opción' : 'opciones'} de envío
                  </p>
                </div>

                <div
                  className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleDuplicateZone(zone)}
                    title="Duplicar zona"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <IoCopyOutline className="w-4 h-4" />
                  </button>

                  <ZoneStatusDropdown
                    isActive={zone.isActive}
                    onChange={(active) => handleUpdateZone(zone.id, { ...zone, isActive: active })}
                  />

                  <button
                    type="button"
                    onClick={() => openZoneEditor(zone.id)}
                    aria-label="Expandir zona"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <IoChevronDownOutline className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddZone}
            className="w-full rounded-2xl border border-slate-200/90 bg-white hover:bg-slate-50 px-4 py-3.5 flex items-center justify-center gap-2 text-[13.5px] font-semibold text-slate-800 transition-colors cursor-pointer shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <span className="w-4 h-4 rounded-full border border-slate-400 flex items-center justify-center">
              <IoAddOutline className="w-3 h-3 text-slate-700" />
            </span>
            <span>Agregar zona de envío</span>
          </button>
        </div>
      </section>

      {/* Pedidos mínimos */}
      <section className="space-y-3">
        <div>
          <h2 className="text-[13.5px] font-bold text-slate-900">Pedidos mínimos</h2>
          <p className="text-[12.5px] text-slate-500 mt-0.5">
            Define montos mínimos de compra según la modalidad elegida por el cliente.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div>
            <label className="block text-[12.5px] font-bold text-slate-800 mb-1.5">
              Pedido mínimo general ({settings.currency || 'PEN'})
            </label>
            <input
              type="number"
              min={0}
              step="1"
              value={minOrder.general ?? 0}
              onChange={(e) => {
                onChangeMinOrder({
                  ...minOrder,
                  general: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                });
                markDirty();
              }}
              placeholder="0 = sin mínimo"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 outline-none focus:border-[#164e43] tabular-nums"
            />
            <p className="text-[11.5px] text-slate-400 mt-1">Aplica a toda compra (0 = desactivado)</p>
          </div>

          <div>
            <label className="block text-[12.5px] font-bold text-slate-800 mb-1.5">
              Pedido mínimo para envío ({settings.currency || 'PEN'})
            </label>
            <input
              type="number"
              min={0}
              step="1"
              value={minOrder.delivery ?? ''}
              onChange={(e) => {
                onChangeMinOrder({
                  ...minOrder,
                  delivery: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                });
                markDirty();
              }}
              placeholder="Sin mínimo de envío"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 outline-none focus:border-[#164e43] tabular-nums"
            />
            <p className="text-[11.5px] text-slate-400 mt-1">Vacío = sin mínimo para envío</p>
          </div>

          <div>
            <label className="block text-[12.5px] font-bold text-slate-800 mb-1.5">
              Pedido mínimo para retiro ({settings.currency || 'PEN'})
            </label>
            <input
              type="number"
              min={0}
              step="1"
              value={minOrder.pickup ?? ''}
              onChange={(e) => {
                onChangeMinOrder({
                  ...minOrder,
                  pickup: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                });
                markDirty();
              }}
              placeholder="Sin mínimo de retiro"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 outline-none focus:border-[#164e43] tabular-nums"
            />
            <p className="text-[11.5px] text-slate-400 mt-1">Vacío = sin mínimo para retiro</p>
          </div>
        </div>
      </section>

      {/* Mobile Full-Height Zone Edit Modal (matching mobile screenshots) */}
      {mobileEditingZone && (
        <div className="md:hidden fixed inset-0 z-[170] bg-white flex flex-col">
          <div className="flex items-center justify-end px-4 pt-3 pb-1 shrink-0">
            <button
              type="button"
              onClick={() => setMobileModalZoneId(null)}
              aria-label="Cerrar editor de zona"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <IoCloseOutline className="w-6 h-6" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-3.5 pb-8">
            <ZoneEditorContent
              zone={mobileEditingZone}
              onUpdateZone={(next) => handleUpdateZone(mobileEditingZone.id, next)}
              onDuplicateZone={() => handleDuplicateZone(mobileEditingZone)}
              onDeleteZone={() => handleDeleteZone(mobileEditingZone.id)}
              onCollapse={() => setMobileModalZoneId(null)}
            />
          </div>
        </div>
      )}

    </div>
  );
};
