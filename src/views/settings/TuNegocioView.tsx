import React, { useEffect, useState } from 'react';
import {
  IoAddOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoGlobeOutline,
  IoHelpCircleOutline,
  IoLocationOutline,
  IoLogoFacebook,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoTwitter,
  IoSchoolOutline,
  IoTimeOutline,
  IoTrashOutline,
} from '../../components/Icons';
import {
  ConfiguracionSubTab,
  DaySchedule,
  DayScheduleMode,
  StoreSettings,
} from '../../types';
import { notifyAction } from '../../components/ActionToast';
import { SaveSyncStatus, SellerPageHeader } from './SellerPageHeader';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import { Button } from '../../components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Field, FieldLabel } from '../../components/ui/field';
import { Input } from '../../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '../../components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import { Textarea } from '../../components/ui/textarea';

const BUSINESS_HOURS_TIMEZONES = [
  { value: 'America/Lima', label: 'Perú (America/Lima)' },
  { value: 'America/Mexico_City', label: 'México (America/Mexico_City)' },
  { value: 'America/Bogota', label: 'Colombia (America/Bogota)' },
  { value: 'America/Santiago', label: 'Chile (America/Santiago)' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Argentina (Buenos Aires)' },
  { value: 'America/Guayaquil', label: 'Ecuador (America/Guayaquil)' },
  { value: 'America/Sao_Paulo', label: 'Brasil (America/Sao_Paulo)' },
  { value: 'America/La_Paz', label: 'Bolivia (America/La_Paz)' },
  { value: 'America/Asuncion', label: 'Paraguay (America/Asuncion)' },
  { value: 'America/Montevideo', label: 'Uruguay (America/Montevideo)' },
  { value: 'America/Caracas', label: 'Venezuela (America/Caracas)' },
  { value: 'America/Panama', label: 'Panamá (America/Panama)' },
  { value: 'America/Costa_Rica', label: 'Costa Rica (America/Costa_Rica)' },
  { value: 'America/Guatemala', label: 'Guatemala (America/Guatemala)' },
  { value: 'Europe/Madrid', label: 'España (Europe/Madrid)' },
  { value: 'America/New_York', label: 'EE.UU. Este (New York)' },
];

interface TuNegocioViewProps {
  businessName: string;
  setBusinessName: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  targetAudience: string;
  setTargetAudience: (v: string) => void;
  websiteUrl: string;
  setWebsiteUrl: (v: string) => void;
  instagramUser: string;
  setInstagramUser: (v: string) => void;
  tiktokUser: string;
  setTiktokUser: (v: string) => void;
  facebookPage: string;
  setFacebookPage: (v: string) => void;
  twitterUser: string;
  setTwitterUser: (v: string) => void;
  address: string;
  setAddress: (v: string) => void;
  hasBusinessHours: boolean;
  setHasBusinessHours: (v: boolean) => void;
  businessHoursTimezone: string;
  setBusinessHoursTimezone: (v: string) => void;
  businessHoursSchedule: DaySchedule[];
  setBusinessHoursSchedule: React.Dispatch<React.SetStateAction<DaySchedule[]>>;
  lastPublishedAt?: string;
  saveStatus: SaveSyncStatus;
  hasPendingChanges: boolean;
  onPublish: () => void | Promise<void>;
  settings: StoreSettings;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  markDirty: () => void;
  collapseSignal?: number;
}

const LEARNING_CARDS = [
  {
    id: 'identidad',
    title: 'Cómo describir tu tienda para que Maya venda mejor',
    duration: '1:45',
    summary:
      'Una descripción clara de tus productos, diferenciales y rango de precios permite a Maya responder dudas frecuentes con precisión desde el primer mensaje.',
  },
  {
    id: 'audiencia',
    title: 'Define a tu cliente ideal en "¿A quién le vendes?"',
    duration: '1:20',
    summary:
      'Indicar tu público objetivo (edad, ciudad, estilo o tipo de compra) ajusta automáticamente el tono de conversación y recomendaciones de Maya.',
  },
  {
    id: 'redes',
    title: 'Conecta tus redes sociales y sitio web',
    duration: '2:10',
    summary:
      'Cuando los clientes piden ver referencias, catálogos externos o perfiles verificados, Maya comparte tus enlaces oficiales sin inventar URLs.',
  },
];

export const TuNegocioView: React.FC<TuNegocioViewProps> = ({
  businessName,
  setBusinessName,
  description,
  setDescription,
  targetAudience,
  setTargetAudience,
  websiteUrl,
  setWebsiteUrl,
  instagramUser,
  setInstagramUser,
  tiktokUser,
  setTiktokUser,
  facebookPage,
  setFacebookPage,
  twitterUser,
  setTwitterUser,
  address,
  setAddress,
  hasBusinessHours,
  setHasBusinessHours,
  businessHoursTimezone,
  setBusinessHoursTimezone,
  businessHoursSchedule,
  setBusinessHoursSchedule,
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

  const [socialOpen, setSocialOpen] = useState<boolean>(
    Boolean(websiteUrl || instagramUser || tiktokUser || facebookPage || twitterUser)
  );
  const [hoursOpen, setHoursOpen] = useState(false);
  const [learningIndex, setLearningIndex] = useState(0);
  const [learningModalOpen, setLearningModalOpen] = useState(false);

  useEffect(() => {
    if (!collapseSignal) return;
    setSocialOpen(false);
    setHoursOpen(false);
  }, [collapseSignal]);

  const activeLesson = LEARNING_CARDS[learningIndex] || LEARNING_CARDS[0];

  const updateDaySchedule = (
    dayName: DaySchedule['day'],
    updater: (d: DaySchedule) => DaySchedule
  ) => {
    if (!canEdit) return;
    setBusinessHoursSchedule((prev) =>
      prev.map((item) => (item.day === dayName ? updater(item) : item))
    );
    markDirty();
  };

  const copyMondayToWeekdays = () => {
    if (!canEdit) return;
    const monday = businessHoursSchedule.find((d) => d.day === 'Lunes');
    if (!monday) return;
    const targetDays = new Set(['Martes', 'Miércoles', 'Jueves', 'Viernes']);
    setBusinessHoursSchedule((prev) =>
      prev.map((d) =>
        targetDays.has(d.day)
          ? {
              ...d,
              mode: monday.mode,
              ranges: monday.ranges.map((r, idx) => ({
                id: `r-${d.day.toLowerCase()}-${Date.now()}-${idx}`,
                open: r.open,
                close: r.close,
              })),
            }
          : d
      )
    );
    markDirty();
    notifyAction('Horario del lunes copiado de martes a viernes');
  };

  return (
    <div className="w-full space-y-2.5">
      <SellerPageHeader
        title="Mi negocio"
        saveStatus={saveStatus}
        lastPublishedAt={lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={onPublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* Perfil de la tienda */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        <div className="px-4 py-2.5 md:py-2 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base md:text-sm font-semibold text-slate-900">Perfil de la tienda</h2>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Ayuda sobre perfil de la tienda"
                  className="relative text-slate-400 hover:text-slate-600 before:absolute before:-inset-2 md:before:hidden"
                >
                  <IoHelpCircleOutline className="w-5 h-5 md:w-4 md:h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-xl p-3 md:p-2.5 text-sm md:text-xs text-slate-600">
                Maya utiliza esta información para presentarse, explicar qué vendes y dirigir clientes a tus canales oficiales.
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <div className="py-3 px-3.5 sm:px-4 space-y-3 md:space-y-2">
          {/* Nombre de la tienda */}
          <Field className="gap-1.5 md:gap-1">
            <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
              Nombre de la tienda
            </FieldLabel>
            <Input
              type="text"
              value={businessName}
              disabled={!canEdit}
              onChange={(e) => {
                if (!canEdit) return;
                setBusinessName(e.target.value);
                markDirty();
              }}
              placeholder="Ej: Mi Tienda Perú"
              className="h-11 md:h-9 rounded-xl border-slate-200/90 bg-slate-50/50 focus:bg-white px-3 py-2 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 disabled:opacity-65"
            />
          </Field>

          {/* Descripción */}
          <Field className="gap-1.5 md:gap-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">Descripción</FieldLabel>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Ayuda sobre descripción"
                      className="relative text-slate-400 hover:text-slate-600 before:absolute before:-inset-2 md:before:hidden"
                    >
                      <IoHelpCircleOutline className="w-5 h-5 md:w-4 md:h-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 max-w-[calc(100vw-1.5rem)] rounded-xl p-3 md:p-2.5 text-sm md:text-xs text-slate-600">
                    Describe tus productos principales, materiales, horarios o beneficios para que Maya responda con contexto real.
                  </PopoverContent>
                </Popover>
              </div>
              <span className="text-xs md:text-[0.71875rem] text-slate-400 tabular-nums">
                {description.length}/1500
              </span>
            </div>
            <Textarea
              value={description}
              disabled={!canEdit}
              onChange={(e) => {
                if (!canEdit) return;
                setDescription(e.target.value.slice(0, 1500));
                markDirty();
              }}
              maxLength={1500}
              rows={3}
              placeholder="Ej: Venta de zapatillas urbanas para hombres y mujeres con envíos a todo el Perú."
              className="rounded-xl border-slate-200/90 bg-slate-50/50 focus:bg-white px-3 py-2.5 md:py-2 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 resize-y min-h-[5.25rem] disabled:opacity-65"
            />
          </Field>

          {/* ¿A quién le vendes? */}
          <Field className="gap-1.5 md:gap-1">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">¿A quién le vendes?</FieldLabel>
              <span className="text-xs md:text-[0.71875rem] text-slate-400 tabular-nums">
                {targetAudience.length}/400
              </span>
            </div>
            <Textarea
              value={targetAudience}
              disabled={!canEdit}
              onChange={(e) => {
                if (!canEdit) return;
                setTargetAudience(e.target.value.slice(0, 400));
                markDirty();
              }}
              maxLength={400}
              rows={2}
              placeholder="Ej: Hombres y mujeres jóvenes en Lima y provincias."
              className="rounded-xl border-slate-200/90 bg-slate-50/50 focus:bg-white px-3 py-2.5 md:py-2 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 resize-y min-h-[4.25rem] disabled:opacity-65"
            />
          </Field>

          {/* Ubicación / Dirección */}
          <Field className="gap-1.5 md:gap-1">
            <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
              Ubicación
            </FieldLabel>
            <InputGroup className="min-h-11 md:min-h-9 h-auto rounded-xl border-slate-200/90 bg-slate-50/50 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
              <InputGroupAddon align="inline-start" className="text-slate-400">
                <IoLocationOutline className="w-5 h-5 md:w-4 md:h-4" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={address}
                disabled={!canEdit}
                onChange={(e) => {
                  if (!canEdit) return;
                  setAddress(e.target.value);
                  markDirty();
                }}
                placeholder="Ej: Av. Javier Prado Este 2450, San Borja, Lima"
                className="h-11 md:h-9 py-2 pr-3 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 disabled:opacity-65"
              />
            </InputGroup>
          </Field>

          {/* Redes sociales (Opcional) */}
          <Collapsible open={socialOpen} onOpenChange={setSocialOpen} className="pt-1.5 border-t border-slate-100">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="w-full min-h-11 md:min-h-0 h-auto justify-between px-0 py-2 md:py-1.5 text-sm md:text-[0.8125rem] font-semibold text-slate-700 hover:bg-transparent hover:text-slate-900"
              >
                <span>Redes sociales (Opcional)</span>
                {socialOpen ? (
                  <IoChevronUpOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-500" />
                ) : (
                  <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-500" />
                )}
              </Button>
            </CollapsibleTrigger>

            <CollapsibleContent>
              <div className="mt-0.5 divide-y divide-slate-100">
                {/* Sitio web */}
                <div className="py-2.5 md:py-2 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-3">
                  <FieldLabel className="sm:col-span-4 text-sm md:text-[0.8125rem] font-semibold text-slate-800">
                    Sitio web
                  </FieldLabel>
                  <div className="sm:col-span-8">
                    <InputGroup className="min-h-11 md:min-h-9 h-auto rounded-xl border-slate-200/90 bg-slate-50/60 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                      <InputGroupAddon align="inline-start" className="text-slate-400">
                        <IoGlobeOutline className="w-5 h-5 md:w-4 md:h-4" />
                      </InputGroupAddon>
                      <InputGroupInput
                        type="text"
                        value={websiteUrl}
                        disabled={!canEdit}
                        onChange={(e) => {
                          if (!canEdit) return;
                          setWebsiteUrl(e.target.value);
                          markDirty();
                        }}
                        placeholder="https://misitioweb.com"
                        className="h-11 md:h-9 py-2 pr-3 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 disabled:opacity-65"
                      />
                    </InputGroup>
                  </div>
                </div>

                {/* Instagram */}
                <div className="py-2.5 md:py-2 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-3">
                  <FieldLabel className="sm:col-span-4 text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                    Instagram
                  </FieldLabel>
                  <div className="sm:col-span-8">
                    <InputGroup className="min-h-11 md:min-h-9 h-auto rounded-xl border-slate-200/90 bg-slate-50/60 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                      <InputGroupAddon align="inline-start" className="text-slate-400">
                        <IoLogoInstagram className="w-5 h-5 md:w-4 md:h-4" />
                      </InputGroupAddon>
                      <InputGroupInput
                        type="text"
                        value={instagramUser}
                        disabled={!canEdit}
                        onChange={(e) => {
                          if (!canEdit) return;
                          setInstagramUser(e.target.value);
                          markDirty();
                        }}
                        placeholder="@minegocio"
                        className="h-11 md:h-9 py-2 pr-3 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 disabled:opacity-65"
                      />
                    </InputGroup>
                  </div>
                </div>

                {/* TikTok */}
                <div className="py-2.5 md:py-2 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-3">
                  <FieldLabel className="sm:col-span-4 text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                    TikTok
                  </FieldLabel>
                  <div className="sm:col-span-8">
                    <InputGroup className="min-h-11 md:min-h-9 h-auto rounded-xl border-slate-200/90 bg-slate-50/60 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                      <InputGroupAddon align="inline-start" className="text-slate-400">
                        <IoLogoTiktok className="w-5 h-5 md:w-4 md:h-4" />
                      </InputGroupAddon>
                      <InputGroupInput
                        type="text"
                        value={tiktokUser}
                        disabled={!canEdit}
                        onChange={(e) => {
                          if (!canEdit) return;
                          setTiktokUser(e.target.value);
                          markDirty();
                        }}
                        placeholder="@minegocio"
                        className="h-11 md:h-9 py-2 pr-3 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 disabled:opacity-65"
                      />
                    </InputGroup>
                  </div>
                </div>

                {/* Facebook */}
                <div className="py-2.5 md:py-2 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-3">
                  <FieldLabel className="sm:col-span-4 text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                    Facebook
                  </FieldLabel>
                  <div className="sm:col-span-8">
                    <InputGroup className="min-h-11 md:min-h-9 h-auto rounded-xl border-slate-200/90 bg-slate-50/60 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                      <InputGroupAddon align="inline-start" className="text-slate-400">
                        <IoLogoFacebook className="w-5 h-5 md:w-4 md:h-4" />
                      </InputGroupAddon>
                      <InputGroupInput
                        type="text"
                        value={facebookPage}
                        disabled={!canEdit}
                        onChange={(e) => {
                          if (!canEdit) return;
                          setFacebookPage(e.target.value);
                          markDirty();
                        }}
                        placeholder="https://facebook.com/minegocio"
                        className="h-11 md:h-9 py-2 pr-3 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 disabled:opacity-65"
                      />
                    </InputGroup>
                  </div>
                </div>

                {/* X (Twitter) */}
                <div className="pt-2.5 md:pt-2 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-3">
                  <FieldLabel className="sm:col-span-4 text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                    X (Twitter)
                  </FieldLabel>
                  <div className="sm:col-span-8">
                    <InputGroup className="min-h-11 md:min-h-9 h-auto rounded-xl border-slate-200/90 bg-slate-50/60 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-[#164e43]/15 shadow-none">
                      <InputGroupAddon align="inline-start" className="text-slate-400">
                        <IoLogoTwitter className="w-5 h-5 md:w-4 md:h-4" />
                      </InputGroupAddon>
                      <InputGroupInput
                        type="text"
                        value={twitterUser}
                        disabled={!canEdit}
                        onChange={(e) => {
                          if (!canEdit) return;
                          setTwitterUser(e.target.value);
                          markDirty();
                        }}
                        placeholder="@minegocio"
                        className="h-11 md:h-9 py-2 pr-3 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 disabled:opacity-65"
                      />
                    </InputGroup>
                  </div>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </section>

      {/* Horario de atención */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        <div className="px-4 py-2.5 md:py-2 border-b border-slate-100">
          <h2 className="text-base md:text-sm font-semibold text-slate-900">Horario de atención</h2>
        </div>

        <div className="p-3 sm:p-3.5 space-y-2.5">
          <div className="min-h-12 md:min-h-0 px-3 py-2.5 rounded-xl border border-slate-200/90 bg-white shadow-2xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <IoTimeOutline className="w-5 h-5 md:w-4.5 md:h-4.5 text-[#164e43] shrink-0" />
              <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                Mi tienda tiene horario de atención
              </p>
            </div>
            <Switch
              checked={hasBusinessHours}
              disabled={!canEdit}
              aria-label="Mi tienda tiene horario de atención"
              onCheckedChange={(checked) => {
                if (!canEdit) return;
                setHasBusinessHours(Boolean(checked));
                markDirty();
              }}
              className="data-[state=checked]:bg-[#164e43]"
            />
          </div>

          {!hasBusinessHours ? (
            <p className="hidden md:block text-xs text-slate-500 leading-relaxed px-1">
              Tu tienda se muestra abierta las 24 horas todos los días. Activa el interruptor para configurar horarios específicos por día.
            </p>
          ) : (
            <div className="space-y-2.5">
              <Field className="gap-1.5 md:gap-1">
                <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                  Zona horaria
                </FieldLabel>
                <Select
                  value={businessHoursTimezone}
                  disabled={!canEdit}
                  onValueChange={(val) => {
                    if (!canEdit) return;
                    setBusinessHoursTimezone(val);
                    markDirty();
                  }}
                >
                  <SelectTrigger className="h-11 md:h-9 rounded-xl border-slate-200/90 bg-slate-50/50 text-base md:text-[0.8125rem] font-normal text-slate-900 disabled:opacity-65">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BUSINESS_HOURS_TIMEZONES.map((tz) => (
                      <SelectItem key={tz.value} value={tz.value}>
                        {tz.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Collapsible open={hoursOpen} onOpenChange={setHoursOpen} className="rounded-xl border border-slate-200/85 bg-slate-50/40 overflow-hidden">
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="group w-full min-h-11 md:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-100/60 transition-colors cursor-pointer select-none"
                  >
                    <div className="min-w-0">
                      <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Horarios por día</p>
                      <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5 truncate">
                        {businessHoursSchedule.filter((d) => d.mode !== 'cerrado').length} de{' '}
                        {businessHoursSchedule.length} días activos en la semana
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#164e43] shrink-0">
                      <span>Configurar días</span>
                      <IoChevronDownOutline className="w-5 h-5 md:w-4 md:h-4 transition-transform group-data-[state=open]:rotate-180" />
                    </span>
                  </button>
                </CollapsibleTrigger>

                <CollapsibleContent className="px-3 pb-3 pt-2 border-t border-slate-200/70 bg-white space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="hidden md:block text-xs font-medium text-slate-500">
                      Ajusta cada día o replica el lunes a toda la semana laboral.
                    </p>
                    {canEdit && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={copyMondayToWeekdays}
                        className="min-h-11 md:min-h-0 h-auto px-2 md:px-0 py-0 text-xs font-semibold text-[#164e43] shrink-0"
                      >
                        Copiar lunes a Lun-Vie
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {businessHoursSchedule.map((dayRow) => (
                  <div
                    key={dayRow.day}
                    className="p-3 md:p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">
                        {dayRow.day}
                      </span>
                      <Select
                        value={dayRow.mode}
                        disabled={!canEdit}
                        onValueChange={(val) => {
                          const nextMode = val as DayScheduleMode;
                          updateDaySchedule(dayRow.day, (curr) => ({
                            ...curr,
                            mode: nextMode,
                            ranges:
                              nextMode === 'con-horarios' && curr.ranges.length === 0
                                ? [
                                    {
                                      id: `r-${dayRow.day.toLowerCase()}-${Date.now()}`,
                                      open: '09:00',
                                      close: '18:00',
                                    },
                                  ]
                                : curr.ranges,
                          }));
                        }}
                      >
                        <SelectTrigger className="w-auto min-w-[8.75rem] h-11 md:h-8 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] font-semibold text-slate-700 disabled:opacity-65">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="con-horarios">Con horarios</SelectItem>
                          <SelectItem value="abierto-24h">Abierto 24h</SelectItem>
                          <SelectItem value="cerrado">Cerrado</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {dayRow.mode === 'con-horarios' && (
                      <div className="space-y-2">
                        {dayRow.ranges.map((range) => (
                          <div key={range.id} className="flex items-center gap-2">
                            <Input
                              type="time"
                              value={range.open}
                              disabled={!canEdit}
                              onChange={(e) =>
                                updateDaySchedule(dayRow.day, (curr) => ({
                                  ...curr,
                                  ranges: curr.ranges.map((r) =>
                                    r.id === range.id ? { ...r, open: e.target.value } : r
                                  ),
                                }))
                              }
                              className="flex-1 min-w-0 h-11 md:h-8 px-2.5 py-1.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] text-slate-800 disabled:opacity-65"
                            />
                            <span className="text-xs text-slate-400">a</span>
                            <Input
                              type="time"
                              value={range.close}
                              disabled={!canEdit}
                              onChange={(e) =>
                                updateDaySchedule(dayRow.day, (curr) => ({
                                  ...curr,
                                  ranges: curr.ranges.map((r) =>
                                    r.id === range.id ? { ...r, close: e.target.value } : r
                                  ),
                                }))
                              }
                              className="flex-1 min-w-0 h-11 md:h-8 px-2.5 py-1.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] text-slate-800 disabled:opacity-65"
                            />
                            {canEdit && dayRow.ranges.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  updateDaySchedule(dayRow.day, (curr) => ({
                                    ...curr,
                                    ranges: curr.ranges.filter((r) => r.id !== range.id),
                                  }))
                                }
                                className="h-11 w-11 md:h-7 md:w-7 p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                                aria-label="Quitar franja horaria"
                              >
                                <IoTrashOutline className="w-5 h-5 md:w-4 md:h-4" />
                              </Button>
                            )}
                          </div>
                        ))}

                        {canEdit && (
                          <Button
                            type="button"
                            variant="link"
                            size="xs"
                            onClick={() =>
                              updateDaySchedule(dayRow.day, (curr) => ({
                                ...curr,
                                ranges: [
                                  ...curr.ranges,
                                  {
                                    id: `r-${dayRow.day.toLowerCase()}-${Date.now()}`,
                                    open: '14:00',
                                    close: '20:00',
                                  },
                                ],
                              }))
                            }
                            className="min-h-11 md:min-h-0 h-auto px-2 md:px-0 py-0 text-xs md:text-[0.78125rem] font-semibold text-[#164e43]"
                          >
                            <IoAddOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                            <span>Agregar franja</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </div>
          )}
        </div>
      </section>

      {/* Bottom Learning Section: APRENDE EN 3 MINUTOS */}
      <section className="pt-3 border-t border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs md:text-[0.65625rem] font-bold tracking-wider uppercase text-[#164e43]">
              <IoSchoolOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span>Aprende en 3 minutos</span>
            </div>
            <h3 className="mt-0.5 text-base sm:text-[1.0625rem] font-bold text-slate-900">
              Saca el máximo de tu vendedor
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() =>
                setLearningIndex((i) => (i - 1 + LEARNING_CARDS.length) % LEARNING_CARDS.length)
              }
              aria-label="Lección anterior"
              className="w-11 h-11 md:w-8 md:h-8 rounded-full border-slate-200 bg-white hover:bg-slate-50 text-slate-400 hover:text-slate-800"
            >
              <IoChevronBackOutline className="w-5 h-5 md:w-4 md:h-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setLearningIndex((i) => (i + 1) % LEARNING_CARDS.length)}
              aria-label="Siguiente lección"
              className="w-11 h-11 md:w-8 md:h-8 rounded-full border-slate-200 bg-white hover:bg-slate-50 text-slate-400 hover:text-slate-800"
            >
              <IoChevronForwardOutline className="w-5 h-5 md:w-4 md:h-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLearningModalOpen(true)}
              className="h-11 md:h-8 px-4 md:px-3 rounded-full border-slate-200 bg-white hover:bg-slate-50 text-sm md:text-[0.78125rem] font-semibold text-slate-800"
            >
              <span>Ver todo</span>
              <IoChevronForwardOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </Button>
          </div>
        </div>
      </section>

      {/* Modal de cápsulas rápidas (sin salir de la página) */}
      <Dialog open={learningModalOpen} onOpenChange={setLearningModalOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-[32rem] rounded-2xl p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3">
          <DialogHeader>
            <span className="inline-flex items-center gap-1.5 text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-[#164e43]">
              <IoSchoolOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
              Guía rápida de Maya
            </span>
            <DialogTitle>{activeLesson.title}</DialogTitle>
            <DialogDescription className="sr-only">
              Cápsulas rápidas sobre cómo configurar tu negocio para Maya
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#164e43]">
              <span>Cápsula #{learningIndex + 1}</span>
              <span>Duración: {activeLesson.duration} min</span>
            </div>
            <p className="text-sm md:text-[0.8125rem] text-slate-700 leading-relaxed">{activeLesson.summary}</p>
          </div>

          <div className="space-y-1.5">
            {LEARNING_CARDS.map((card, idx) => (
              <Button
                key={card.id}
                type="button"
                variant="outline"
                onClick={() => setLearningIndex(idx)}
                className={`w-full min-h-12 h-auto text-left px-3.5 py-2.5 rounded-xl text-sm md:text-[0.8125rem] justify-between font-normal ${
                  idx === learningIndex
                    ? 'border-[#164e43] bg-[#ecfdf5]/60 text-[#164e43] font-semibold hover:bg-[#ecfdf5]/80 hover:text-[#164e43]'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="truncate pr-2">{card.title}</span>
                <span className="text-xs md:text-[0.71875rem] opacity-75 shrink-0">{card.duration}</span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
