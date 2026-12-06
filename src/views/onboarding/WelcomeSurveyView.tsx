import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Shirt,
} from 'lucide-react';
import {
  fetchOnboardingProfile,
  saveOnboardingSurvey,
} from '../../services/storeService';
import { Alert, AlertDescription } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Spinner } from '../../components/ui/spinner';
import { OnboardingCleanStage } from './OnboardingCleanStage';
import { LidiniBrandHeader } from '../../components/AuthFramedStage';
import { buildWelcomeFormPath } from '../../routing/dashboardRoutes';

interface WelcomeSurveyViewProps {
  initialStep?: number;
  onCompleted: () => void;
}

const STEP1_OTHER_CHANNELS = [
  { id: 'mayorista_otra_zona', label: 'Tengo tienda mayorista en otra zona' },
  { id: 'minorista', label: 'Tengo tienda minorista' },
  { id: 'online', label: 'Vendo online' },
  { id: 'todavia_no', label: 'Todavía no vendo' },
] as const;

const STEP2_DAILY_ORDERS = [
  { id: 'todavia_no', label: 'Todavía no vendo' },
  { id: '1_2', label: '1 o 2 pedidos al día' },
  { id: '3_10', label: 'Entre 3 y 10 pedidos al día' },
  { id: '10_20', label: 'Entre 10 y 20 pedidos al día' },
  { id: '20_50', label: 'Entre 20 y 50 pedidos al día' },
  { id: 'mas_50', label: 'Más de 50 pedidos al día' },
] as const;

const STEP3_BUSINESS_MODELS = [
  {
    id: 'mayorista',
    label: 'Vendo por mayor',
    description: 'Mis clientes son negocios que compran en cantidad para revender.',
  },
  {
    id: 'marca_propia',
    label: 'Tengo una marca propia',
    description: 'Diseño o fabrico mis propios productos.',
  },
  {
    id: 'importo_revendo',
    label: 'Importo o revendo',
    description: 'Vendo productos de otras marcas o que importo yo mismo.',
  },
  {
    id: 'servicios',
    label: 'Ofrezco servicios',
    description: 'Vendo servicios en lugar de productos (ej: consultoría, clases, atención profesional).',
  },
] as const;

const STEP4_CATALOG_SIZES = [
  { id: 'hasta_10', label: 'Hasta 10' },
  { id: '10_20', label: 'Entre 10 y 20' },
  { id: '20_50', label: 'Entre 20 y 50' },
  { id: '50_200', label: 'Entre 50 y 200' },
  { id: 'mas_200', label: 'Más de 200' },
] as const;

const STEP5_AD_SPEND = [
  { id: 'no_invierto', label: 'No invierto en anuncios', sublabel: '' },
  { id: 'menos_1500', label: 'Menos de S/1,500 al mes', sublabel: 'menos de S/50 al día' },
  { id: '1500_3000', label: 'S/1,500 – S/3,000 al mes', sublabel: 'S/50 – S/100 al día' },
  { id: '3000_6000', label: 'S/3,000 – S/6,000 al mes', sublabel: 'S/100 – S/200 al día' },
  { id: 'mas_6000', label: 'Más de S/6,000 al mes', sublabel: '+ S/200 al día' },
] as const;

const STEP6_ACQUISITION_SOURCES = [
  { id: 'google', label: 'Buscando en Google' },
  { id: 'meta_ads', label: 'Vi un anuncio en Instagram o Facebook' },
  { id: 'redes_sociales', label: 'Los sigo en redes (Instagram, TikTok, YouTube)' },
  { id: 'amigo_conocido', label: 'Me lo recomendó un amigo o conocido' },
  { id: 'visita_tienda', label: 'Me visitaron en mi tienda' },
  { id: 'influencer_creador', label: 'Un influencer o creador que sigo' },
  { id: 'agencia_empresa', label: 'Me lo recomendó una empresa o agencia' },
  { id: 'otro', label: 'Otro' },
] as const;

const RadioCircle: React.FC<{ selected: boolean }> = ({ selected }) => (
  <span
    aria-hidden="true"
    className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center border transition-colors ${
      selected ? 'border-[#164e43] bg-[#164e43]' : 'border-slate-300 bg-white'
    }`}
  >
    {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
  </span>
);

const CheckCircleBox: React.FC<{ selected: boolean }> = ({ selected }) => (
  <span
    aria-hidden="true"
    className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center border transition-colors ${
      selected ? 'border-[#164e43] bg-[#164e43] text-white' : 'border-slate-300 bg-white'
    }`}
  >
    {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
  </span>
);

export const WelcomeSurveyView: React.FC<WelcomeSurveyViewProps> = ({
  initialStep = 1,
  onCompleted,
}) => {
  const clampStep = (n: number) => Math.min(6, Math.max(1, Number.isFinite(n) ? n : 1));
  const [step, setStep] = useState<number>(() => clampStep(initialStep));
  const [isOtherChannelsOpen, setIsOtherChannelsOpen] = useState(false);

  const [salesChannels, setSalesChannels] = useState<string[]>([]);
  const [dailyOrdersRange, setDailyOrdersRange] = useState('');
  const [businessModel, setBusinessModel] = useState('');
  const [catalogSizeRange, setCatalogSizeRange] = useState('');
  const [monthlyAdSpendRange, setMonthlyAdSpendRange] = useState('');
  const [acquisitionSource, setAcquisitionSource] = useState('');
  const [acquisitionOtherDetail, setAcquisitionOtherDetail] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showTransition, setShowTransition] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchOnboardingProfile()
      .then((res) => {
        if (cancelled || !res.success || !res.profile) return;
        const p = res.profile;
        if (p.salesChannels?.length) {
          setSalesChannels(p.salesChannels);
          if (
            p.salesChannels.some((ch) =>
              STEP1_OTHER_CHANNELS.some((otherOpt) => otherOpt.id === ch)
            )
          ) {
            setIsOtherChannelsOpen(true);
          }
        }
        if (p.dailyOrdersRange) setDailyOrdersRange(p.dailyOrdersRange);
        if (p.businessModel) setBusinessModel(p.businessModel);
        if (p.catalogSizeRange) setCatalogSizeRange(p.catalogSizeRange);
        if (p.monthlyAdSpendRange) setMonthlyAdSpendRange(p.monthlyAdSpendRange);
        if (p.acquisitionSource) setAcquisitionSource(p.acquisitionSource);
        if (p.acquisitionOtherDetail) setAcquisitionOtherDetail(p.acquisitionOtherDetail);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || showTransition) return;
    const target = buildWelcomeFormPath(step);
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.replaceState(null, '', target);
    }
    document.title = `Configuración (${step}/6) · Lidini`;
  }, [step, showTransition]);

  useEffect(() => {
    if (!showTransition) return;
    document.title = '¡Casi terminamos! · Lidini';
    const timer = window.setTimeout(() => {
      onCompleted();
    }, 1700);
    return () => window.clearTimeout(timer);
  }, [showTransition, onCompleted]);

  const toggleChannel = (id: string) => {
    setErrorMessage(null);
    setSalesChannels((prev) => {
      if (id === 'todavia_no') {
        return prev.includes('todavia_no') ? [] : ['todavia_no'];
      }
      const withoutNone = prev.filter((item) => item !== 'todavia_no');
      if (withoutNone.includes(id)) {
        return withoutNone.filter((item) => item !== id);
      }
      return [...withoutNone, id];
    });
  };

  const canContinue = (() => {
    if (step === 1) return salesChannels.length > 0;
    if (step === 2) return dailyOrdersRange.length > 0;
    if (step === 3) return businessModel.length > 0;
    if (step === 4) return catalogSizeRange.length > 0;
    if (step === 5) return monthlyAdSpendRange.length > 0;
    if (step === 6) {
      if (!acquisitionSource) return false;
      if (acquisitionSource === 'otro') return acquisitionOtherDetail.trim().length > 0;
      return true;
    }
    return false;
  })();

  const handleNext = async () => {
    if (!canContinue || isSubmitting) return;
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      if (step < 6) {
        const res = await saveOnboardingSurvey({
          salesChannels,
          dailyOrdersRange,
          businessModel,
          catalogSizeRange,
          monthlyAdSpendRange,
          completedSteps: step,
        });
        if (!res.success) {
          setErrorMessage(res.error || 'No se pudo guardar tu avance.');
          return;
        }
        setStep((prev) => clampStep(prev + 1));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const res = await saveOnboardingSurvey({
          salesChannels,
          dailyOrdersRange,
          businessModel,
          catalogSizeRange,
          monthlyAdSpendRange,
          acquisitionSource,
          acquisitionOtherDetail:
            acquisitionSource === 'otro' ? acquisitionOtherDetail.trim() : null,
          completedSteps: 6,
          markCompleted: true,
        });
        if (!res.success) {
          setErrorMessage(res.error || 'No se pudo finalizar el cuestionario.');
          return;
        }
        setShowTransition(true);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error al guardar tu progreso.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    if (step <= 1 || isSubmitting) return;
    setErrorMessage(null);
    setStep((prev) => clampStep(prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (showTransition) {
    return (
      <main className="min-h-dvh flex-1 bg-[#faf9f7] flex flex-col items-center justify-center px-4 text-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-[27.5rem] flex flex-col items-center space-y-3.5">
          <div className="relative w-32 h-28 flex items-center justify-center" aria-hidden="true">
            <svg viewBox="0 0 140 124" className="w-32 h-28 overflow-visible" fill="none">
              {/* Confetti accents */}
              <circle cx="18" cy="52" r="2.5" fill="#fbbf24" />
              <circle cx="122" cy="48" r="2.5" fill="#34d399" />
              <path d="M22 24 L26 28 M26 24 L22 28" stroke="#f472b6" strokeWidth="2" strokeLinecap="round" />
              <path d="M114 26 L118 30 M118 26 L114 30" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" />

              {/* Balloons */}
              <ellipse cx="44" cy="30" rx="12" ry="15" fill="#fb7185" />
              <ellipse cx="40" cy="25" rx="3" ry="5" fill="#fda4af" opacity="0.7" />
              <ellipse cx="70" cy="20" rx="13" ry="16" fill="#164e43" />
              <ellipse cx="66" cy="15" rx="3.2" ry="5.5" fill="#34d399" opacity="0.55" />
              <ellipse cx="96" cy="30" rx="12" ry="15" fill="#fbbf24" />
              <ellipse cx="92" cy="25" rx="3" ry="5" fill="#fde68a" opacity="0.8" />

              {/* Balloon strings */}
              <path d="M46 45 C50 58, 56 64, 62 72" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M70 36 L70 72" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M94 45 C90 58, 84 64, 78 72" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />

              {/* Cheerful Lidini character/store mascot */}
              <rect x="48" y="68" width="44" height="36" rx="12" fill="#22c55e" stroke="#164e43" strokeWidth="2.5" />
              <rect x="55" y="64" width="30" height="8" rx="4" fill="#164e43" />
              <circle cx="62" cy="83" r="3" fill="#0f172a" />
              <circle cx="78" cy="83" r="3" fill="#0f172a" />
              <circle cx="63" cy="82" r="1" fill="#ffffff" />
              <circle cx="79" cy="82" r="1" fill="#ffffff" />
              <path d="M64 91 C67 95, 73 95, 76 91" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
              {/* Waving arms */}
              <path d="M48 82 C40 76, 37 70, 41 66" stroke="#164e43" strokeWidth="3" strokeLinecap="round" />
              <path d="M92 82 C100 76, 103 70, 99 66" stroke="#164e43" strokeWidth="3" strokeLinecap="round" />
              {/* Feet */}
              <path d="M60 104 L58 112" stroke="#164e43" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M80 104 L82 112" stroke="#164e43" strokeWidth="3.2" strokeLinecap="round" />
            </svg>
          </div>

          <div className="-my-2">
            <LidiniBrandHeader />
          </div>

          <h1 className="text-2xl sm:text-[1.625rem] font-bold tracking-tight text-slate-900">
            ¡Casi terminamos!
          </h1>
          <p className="text-sm text-slate-500">
            Te estamos llevando al siguiente paso de tu configuración.
          </p>

          <div className="flex items-center gap-2 pt-2" aria-label="Cargando siguiente paso">
            <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.25s]" />
            <span className="w-2 h-2 rounded-full bg-slate-500 animate-bounce [animation-delay:-0.12s]" />
            <span className="w-2 h-2 rounded-full bg-[#164e43] animate-bounce" />
          </div>
        </div>
      </main>
    );
  }

  return (
    <OnboardingCleanStage>
      <div className="w-full max-w-[30.625rem] mx-auto">
        <div className="text-center mb-3.5">
          <p className="text-xs md:text-[0.6875rem] font-semibold tracking-[0.09em] text-slate-400 uppercase">
            ETAPA {step} DE 6
          </p>

          {step === 1 && (
            <>
              <h1 className="text-[1.4375rem] sm:text-[1.5625rem] font-bold tracking-tight text-slate-900 mt-1.5 text-balance">
                ¿Dónde vendes hoy?
              </h1>
              <p className="hidden md:block text-sm md:text-[0.84375rem] text-slate-500 mt-1">Puedes marcar varias.</p>
            </>
          )}

          {step === 2 && (
            <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900 mt-1.5 leading-snug text-balance">
              ¿Cuántos pedidos confirmados recibes en un día promedio por tu canal digital?
            </h1>
          )}

          {step === 3 && (
            <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900 mt-1.5 text-balance">
              ¿Cómo describes mejor tu negocio?
            </h1>
          )}

          {step === 4 && (
            <>
              <h1 className="text-[1.375rem] sm:text-[1.4375rem] font-bold tracking-tight text-slate-900 mt-1.5 leading-snug text-balance">
                ¿Cuántos productos tienes, contando cada variante o presentación?
              </h1>
              <p className="text-sm md:text-[0.8125rem] text-slate-500 mt-1.5">
                Un producto en 5 colores y 3 tamaños cuenta como 15.
              </p>
            </>
          )}

          {step === 5 && (
            <>
              <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900 mt-1.5 text-balance">
                ¿Cuánto inviertes en anuncios al mes?
              </h1>
              <p className="hidden md:block text-sm md:text-[0.8125rem] text-slate-500 mt-1">
                Nos dice con qué volumen de conversaciones vas a trabajar.
              </p>
            </>
          )}

          {step === 6 && (
            <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900 mt-1.5 text-balance">
              ¿Cómo llegaste a Lidini?
            </h1>
          )}
        </div>

        {errorMessage && (
          <Alert
            variant="destructive"
            className="mb-3 p-3 bg-rose-50 border-rose-200 text-rose-700 rounded-xl"
          >
            <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] font-medium text-rose-700">
              {errorMessage}
            </AlertDescription>
          </Alert>
        )}

        {step === 1 && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => toggleChannel('gamarra_ropa')}
                className={`relative rounded-xl border bg-white p-3.5 text-left flex flex-col justify-between min-h-[6rem] transition-all cursor-pointer select-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                  salesChannels.includes('gamarra_ropa')
                    ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between w-full">
                  <span className="w-8 h-8 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                    <Shirt className="w-4 h-4" />
                  </span>
                  <CheckCircleBox selected={salesChannels.includes('gamarra_ropa')} />
                </div>
                <span className="text-sm md:text-[0.8125rem] font-semibold text-slate-900 leading-snug mt-2">
                  Tengo una tienda de ropa en Gamarra
                </span>
              </button>

              <button
                type="button"
                aria-expanded={isOtherChannelsOpen}
                onClick={() => setIsOtherChannelsOpen((prev) => !prev)}
                className="relative rounded-xl border border-slate-200 hover:border-slate-300 bg-white p-3.5 text-left flex flex-col justify-between min-h-[6rem] transition-all cursor-pointer select-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25"
              >
                <div className="flex items-start justify-between w-full">
                  <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <MoreHorizontal className="w-4 h-4" />
                  </span>
                  <span className="text-slate-400">
                    {isOtherChannelsOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </div>
                <span className="text-sm md:text-[0.8125rem] font-semibold text-slate-900 leading-snug mt-2">
                  Otro
                </span>
              </button>
            </div>

            {isOtherChannelsOpen && (
              <div className="space-y-2 md:space-y-1.5 pt-0.5">
                {STEP1_OTHER_CHANNELS.map((opt) => {
                  const selected = salesChannels.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleChannel(opt.id)}
                      className={`w-full min-h-12 md:min-h-10 rounded-xl border px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-left transition-all cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                        selected
                          ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-sm md:text-[0.8125rem] font-medium text-slate-900">{opt.label}</span>
                      <CheckCircleBox selected={selected} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-2 md:space-y-1.5">
            {STEP2_DAILY_ORDERS.map((opt) => {
              const selected = dailyOrdersRange === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDailyOrdersRange(opt.id);
                    setErrorMessage(null);
                  }}
                  className={`w-full min-h-12 md:min-h-10 rounded-xl border px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-left transition-all cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-sm md:text-[0.8125rem] font-medium text-slate-900">{opt.label}</span>
                  <RadioCircle selected={selected} />
                </button>
              );
            })}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2 md:space-y-1.5">
            {STEP3_BUSINESS_MODELS.map((opt) => {
              const selected = businessModel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setBusinessModel(opt.id);
                    setErrorMessage(null);
                  }}
                  className={`w-full min-h-13 md:min-h-11 rounded-xl border px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-left transition-all cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">{opt.label}</div>
                    <div className="hidden md:block text-xs text-slate-500 mt-0.5 leading-snug">
                      {opt.description}
                    </div>
                  </div>
                  <RadioCircle selected={selected} />
                </button>
              );
            })}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-2 md:space-y-1.5">
            {STEP4_CATALOG_SIZES.map((opt) => {
              const selected = catalogSizeRange === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setCatalogSizeRange(opt.id);
                    setErrorMessage(null);
                  }}
                  className={`w-full min-h-12 md:min-h-10 rounded-xl border px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-left transition-all cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-sm md:text-[0.8125rem] font-medium text-slate-900">{opt.label}</span>
                  <RadioCircle selected={selected} />
                </button>
              );
            })}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-2 md:space-y-1.5">
            {STEP5_AD_SPEND.map((opt) => {
              const selected = monthlyAdSpendRange === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMonthlyAdSpendRange(opt.id);
                    setErrorMessage(null);
                  }}
                  className={`w-full min-h-12 md:min-h-10 rounded-xl border px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-left transition-all cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm md:text-[0.8125rem] font-semibold text-slate-900 tabular-nums">
                      {opt.label}
                    </div>
                    {opt.sublabel && (
                      <div className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5 tabular-nums">
                        {opt.sublabel}
                      </div>
                    )}
                  </div>
                  <RadioCircle selected={selected} />
                </button>
              );
            })}
          </div>
        )}

        {step === 6 && (
          <div className="space-y-2 md:space-y-1.5">
            {STEP6_ACQUISITION_SOURCES.map((opt) => {
              const selected = acquisitionSource === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAcquisitionSource(opt.id);
                    setErrorMessage(null);
                  }}
                  className={`w-full min-h-12 md:min-h-10 rounded-xl border px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-left transition-all cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164e43]/25 ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/35 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-sm md:text-[0.8125rem] font-medium text-slate-900">{opt.label}</span>
                  <RadioCircle selected={selected} />
                </button>
              );
            })}

            {acquisitionSource === 'otro' && (
              <div className="pt-1.5 space-y-1.5">
                <label
                  htmlFor="acquisition-other-detail"
                  className="block text-sm md:text-[0.78125rem] font-semibold text-slate-800"
                >
                  ¿Cuál?
                </label>
                <Input
                  id="acquisition-other-detail"
                  type="text"
                  autoFocus
                  value={acquisitionOtherDetail}
                  onChange={(e) => {
                    setAcquisitionOtherDetail(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Escribe aquí.."
                  className="h-11 md:h-10 px-3.5 rounded-xl border-slate-200 bg-white focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none"
                />
              </div>
            )}
          </div>
        )}

        <div className="mt-4 space-y-2">
          <Button
            type="button"
            disabled={!canContinue || isSubmitting}
            onClick={() => void handleNext()}
            className={`w-full h-11 md:h-10 rounded-xl text-sm font-semibold shadow-none transition-colors ${
              canContinue
                ? 'bg-[#164e43] hover:bg-[#123e35] text-white'
                : 'bg-slate-200 text-slate-500 hover:bg-slate-200 cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <>
                <Spinner className="w-4 h-4" />
                <span>Guardando...</span>
              </>
            ) : step === 6 ? (
              'Finalizar'
            ) : (
              'Continuar'
            )}
          </Button>

          {step > 1 && (
            <div className="text-center">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleBack}
                className="min-h-11 md:min-h-8 inline-flex items-center text-sm md:text-[0.78125rem] font-semibold text-slate-700 hover:text-slate-900 py-1 px-4 cursor-pointer select-none disabled:opacity-50"
              >
                Volver
              </button>
            </div>
          )}
        </div>
      </div>
    </OnboardingCleanStage>
  );
};
