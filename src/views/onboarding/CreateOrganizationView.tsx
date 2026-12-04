import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  GraduationCap,
  Home,
  Package,
  PawPrint,
  Pencil,
  Pill,
  Shirt,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Warehouse,
} from 'lucide-react';
import { createOrganizationStore } from '../../services/storeService';
import { StoreCreationQuota, StoreSettings } from '../../types';
import { Alert, AlertDescription } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import { Field, FieldLabel } from '../../components/ui/field';
import { Input } from '../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { ONBOARDING_COUNTRY_CODES, OnboardingCleanStage } from './OnboardingCleanStage';

interface CreateOrganizationViewProps {
  accountEmail: string;
  isCreatingAdditionalBusiness?: boolean;
  canGoBackToBusinesses?: boolean;
  hasOwnedBusiness?: boolean;
  storeCreationQuota?: StoreCreationQuota | null;
  onSuccess: (newStore: StoreSettings) => void;
  onBackToBusinesses?: () => void;
}

const COUNTRY_OPTIONS = [
  'Argentina',
  'Brasil',
  'Chile',
  'Colombia',
  'México',
  'Perú',
  'Uruguay',
  'Bolivia',
  'Ecuador',
  'Paraguay',
  'Venezuela',
  'Panamá',
  'Costa Rica',
  'Guatemala',
] as const;

const CURRENCY_OPTIONS = [
  { code: 'PEN', label: 'PEN (Sol Peruano)' },
  { code: 'USD', label: 'USD (Dólar Estadounidense)' },
  { code: 'ARS', label: 'ARS (Peso Argentino)' },
  { code: 'BOB', label: 'BOB (Boliviano)' },
  { code: 'BRL', label: 'BRL (Real Brasileño)' },
  { code: 'CLP', label: 'CLP (Peso Chileno)' },
  { code: 'COP', label: 'COP (Peso Colombiano)' },
  { code: 'CRC', label: 'CRC (Colón Costarricense)' },
  { code: 'GTQ', label: 'GTQ (Quetzal Guatemalteco)' },
  { code: 'MXN', label: 'MXN (Peso Mexicano)' },
  { code: 'PAB', label: 'PAB (Balboa Panameño)' },
  { code: 'PYG', label: 'PYG (Guaraní Paraguayo)' },
  { code: 'UYU', label: 'UYU (Peso Uruguayo)' },
  { code: 'VES', label: 'VES (Bolívar Venezolano)' },
] as const;

const COUNTRY_DEFAULT_CURRENCY: Record<string, string> = Object.fromEntries(
  ONBOARDING_COUNTRY_CODES.map((c) => [c.country, c.currency])
);

const INDUSTRY_OPTIONS = [
  'Moda y Accesorios',
  'Belleza y Cuidado Personal',
  'Suplementos y Bienestar',
  'Hogar y Decoración',
  'Tecnología y Electrónica',
  'Mascotas',
  'Tienda de productos variados',
  'Mayorista',
  'Cursos y productos digitales',
  'Restaurantes, inmobiliarias, consultorías y servicios',
  'Otro',
] as const;

function getIndustryIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('moda') || lower.includes('ropa') || lower.includes('calzado')) return Shirt;
  if (lower.includes('belleza') || lower.includes('cuidado')) return Sparkles;
  if (lower.includes('suplemento') || lower.includes('salud') || lower.includes('bienestar')) return Pill;
  if (lower.includes('hogar') || lower.includes('decoraci')) return Home;
  if (lower.includes('tecnolog') || lower.includes('electr')) return Smartphone;
  if (lower.includes('mascota')) return PawPrint;
  if (lower.includes('variados') || lower.includes('regalo')) return Package;
  if (lower.includes('mayorista')) return Warehouse;
  if (lower.includes('curso') || lower.includes('digital')) return GraduationCap;
  if (
    lower.includes('restaurante') ||
    lower.includes('servicio') ||
    lower.includes('consultor') ||
    lower.includes('inmobiliaria')
  ) {
    return Briefcase;
  }
  if (lower === 'otro') return Pencil;
  return Tag;
}

const PixelBeachProvisioningGame: React.FC<{
  progress: number;
}> = ({ progress }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [score, setScore] = useState(0);
  const [speedMultiplier, setSpeedMultiplier] = useState(3.0);

  const gameStateRef = useRef({
    runnerY: 0,
    runnerVy: 0,
    isJumping: false,
    scrollX: 0,
    frameTick: 0,
    distance: 0,
    score: 0,
    speed: 3.0,
    obstacles: [
      { x: 340, w: 14, h: 24 },
      { x: 560, w: 16, h: 20 },
    ],
  });

  const triggerJump = () => {
    const state = gameStateRef.current;
    if (!state.isJumping && state.runnerY <= 1) {
      state.runnerVy = 6.9;
      state.isJumping = true;
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.key === ' ') {
        e.preventDefault();
        triggerJump();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTime = performance.now();

    const drawPixelRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      color: string
    ) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };

    const drawPalmTree = (baseX: number, groundY: number) => {
      const trunkColors = ['#6b3e26', '#7d492d'];
      for (let seg = 0; seg < 7; seg++) {
        const offset = Math.round(Math.sin(seg * 0.4) * 2);
        drawPixelRect(
          baseX + offset,
          groundY - 12 * (seg + 1),
          8,
          12,
          trunkColors[seg % 2]
        );
      }
      const topX = baseX + 2;
      const topY = groundY - 84;
      drawPixelRect(topX - 24, topY - 4, 24, 6, '#15803d');
      drawPixelRect(topX - 30, topY + 2, 16, 6, '#166534');
      drawPixelRect(topX + 6, topY - 4, 24, 6, '#15803d');
      drawPixelRect(topX + 18, topY + 2, 16, 6, '#166534');
      drawPixelRect(topX - 12, topY - 10, 28, 6, '#22c55e');
      drawPixelRect(topX - 2, topY + 2, 5, 5, '#78350f');
      drawPixelRect(topX + 4, topY + 3, 5, 5, '#78350f');
    };

    const renderScene = (dtFactor: number) => {
      const W = canvas.width;
      const H = canvas.height;
      const state = gameStateRef.current;

      if (!prefersReducedMotion) {
        state.frameTick += dtFactor;
        state.scrollX += state.speed * dtFactor;
        state.distance += state.speed * dtFactor;

        if (state.isJumping || state.runnerY > 0) {
          state.runnerY += state.runnerVy * dtFactor;
          state.runnerVy -= 0.42 * dtFactor;
          if (state.runnerY <= 0) {
            state.runnerY = 0;
            state.runnerVy = 0;
            state.isJumping = false;
          }
        }

        const nextObstacles = state.obstacles.map((ob) => ({
          ...ob,
          x: ob.x - state.speed * dtFactor,
        }));

        for (let i = 0; i < nextObstacles.length; i++) {
          const ob = nextObstacles[i];
          if (ob.x + ob.w < -10) {
            const furthestX = Math.max(...nextObstacles.map((o) => o.x), W - 40);
            ob.x = furthestX + 165 + Math.round(Math.random() * 90);
            ob.h = Math.random() > 0.45 ? 24 : 18;
            state.score += 10;
            state.speed = Math.min(6.0, 3.0 + state.score * 0.015);
            setScore(state.score);
            setSpeedMultiplier(Number(state.speed.toFixed(1)));
          }

          const runnerX = 68;
          const runnerW = 16;
          const runnerH = 22;
          const hitX = runnerX + runnerW - 3 > ob.x && runnerX + 3 < ob.x + ob.w;
          const hitY = state.runnerY < ob.h - 3 && state.runnerY + runnerH > 0;
          if (hitX && hitY) {
            ob.x -= 40;
            state.speed = 3.0;
            setSpeedMultiplier(3.0);
          }
        }
        state.obstacles = nextObstacles;

        if (Math.floor(state.distance) % 12 === 0 && state.distance > 0) {
          const tickScore = Math.floor(state.distance / 18);
          if (tickScore > state.score) {
            state.score = tickScore;
            setScore(tickScore);
          }
        }
      }

      // 1. Sky
      drawPixelRect(0, 0, W, 38, '#a5d8e6');
      drawPixelRect(0, 26, W, 14, '#c7e9f2');

      // Sailboat on horizon
      const boatX = ((W - state.scrollX * 0.12) % (W + 80) + (W + 80)) % (W + 80) - 40;
      drawPixelRect(boatX, 31, 24, 5, '#f59e0b');
      drawPixelRect(boatX + 8, 17, 3, 14, '#78350f');
      drawPixelRect(boatX + 11, 18, 9, 10, '#ffffff');

      // 2. Ocean & rolling pixel waves
      drawPixelRect(0, 38, W, 28, '#2b95b5');
      drawPixelRect(0, 44, W, 12, '#3ba9c9');
      const waveOffset = Math.floor(state.scrollX * 0.45) % 48;
      for (let wx = -48; wx < W + 48; wx += 48) {
        drawPixelRect(wx - waveOffset, 60, 28, 5, '#e0f7fa');
        drawPixelRect(wx - waveOffset + 10, 64, 34, 4, '#b2ebf2');
      }

      // 3. Golden Beach Sand
      drawPixelRect(0, 68, W, H - 84, '#f3bf78');
      drawPixelRect(0, 68, W, 8, '#eab064');

      // Beach tile grid
      const sandShift = Math.floor(state.scrollX * 0.65) % 40;
      ctx.fillStyle = 'rgba(217, 152, 74, 0.22)';
      for (let sx = -40; sx < W + 40; sx += 40) {
        ctx.fillRect(sx - sandShift, 76, 1, H - 92);
      }

      // 4. Palm trees
      const palmCycle = 190;
      const palmShift = Math.floor(state.scrollX * 0.72) % palmCycle;
      for (let px = -palmCycle; px < W + palmCycle; px += palmCycle) {
        drawPalmTree(px - palmShift + 22, 118);
      }

      // 5. Cobblestone boardwalk path
      const groundTop = H - 18;
      drawPixelRect(0, groundTop, W, 18, '#64748b');
      drawPixelRect(0, groundTop, W, 3, '#cbd5e1');
      const stoneShift = Math.floor(state.scrollX) % 24;
      for (let gx = -24; gx < W + 24; gx += 24) {
        drawPixelRect(gx - stoneShift, groundTop + 5, 18, 5, '#94a3b8');
        drawPixelRect(gx - stoneShift + 8, groundTop + 12, 14, 4, '#475569');
      }

      // 6. Obstacles
      for (const ob of state.obstacles) {
        const oy = groundTop - ob.h;
        drawPixelRect(ob.x, oy, ob.w, ob.h, '#475569');
        drawPixelRect(ob.x + 2, oy + 2, ob.w - 4, 4, '#cbd5e1');
        drawPixelRect(ob.x + 2, oy + 9, ob.w - 4, 3, '#94a3b8');
      }

      // 7. Pixel Runner (Lidini explorer mascot)
      const rx = 68;
      const ry = groundTop - 22 - Math.round(state.runnerY);
      const legSwing = state.isJumping ? 2 : Math.floor(state.frameTick / 7) % 2 === 0 ? 0 : 1;

      drawPixelRect(rx + 2, ry - 4, 12, 4, '#164e43');
      drawPixelRect(rx + 5, ry - 8, 6, 4, '#164e43');
      drawPixelRect(rx + 4, ry, 8, 7, '#fde68a');
      drawPixelRect(rx + 9, ry + 2, 2, 2, '#0f172a');
      drawPixelRect(rx + 3, ry + 7, 10, 8, '#1e5144');
      if (legSwing === 0) {
        drawPixelRect(rx + 4, ry + 15, 3, 7, '#0f172a');
        drawPixelRect(rx + 9, ry + 15, 3, 5, '#0f172a');
      } else {
        drawPixelRect(rx + 4, ry + 15, 3, 5, '#0f172a');
        drawPixelRect(rx + 9, ry + 15, 3, 7, '#0f172a');
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(48, Math.max(8, now - lastTime));
      lastTime = now;
      renderScene(dt / 16.667);
      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    renderScene(1);
    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      onPointerDown={triggerJump}
      role="region"
      aria-label="Juego interactivo mientras se prepara tu negocio"
      className="w-full max-w-[33.75rem] mx-auto bg-white rounded-2xl border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.05)] p-3 sm:p-3.5 select-none cursor-pointer"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-xs md:text-[0.71875rem] font-semibold text-slate-700 tabular-nums">
          Puntos: {score}
        </span>
        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-xs md:text-[0.71875rem] font-semibold text-slate-700 tabular-nums">
          Velocidad: {speedMultiplier.toFixed(1)}x
        </span>
      </div>

      <div className="w-full overflow-hidden rounded-xl border border-slate-200/80 bg-[#a5d8e6]">
        <canvas
          ref={canvasRef}
          width={500}
          height={160}
          className="w-full h-auto block [image-rendering:pixelated]"
        />
      </div>

      <p className="text-xs md:text-[0.71875rem] text-slate-500 text-center mt-2">
        Haz clic en cualquier parte de la pantalla o presiona ESPACIO para saltar.
      </p>

      <div className="sr-only" aria-live="polite">
        Progreso de configuración: {Math.round(progress)}%
      </div>
    </div>
  );
};

export const CreateOrganizationView: React.FC<CreateOrganizationViewProps> = ({
  accountEmail,
  isCreatingAdditionalBusiness = false,
  canGoBackToBusinesses = false,
  hasOwnedBusiness = false,
  storeCreationQuota = null,
  onSuccess,
  onBackToBusinesses,
}) => {
  const [businessName, setBusinessName] = useState('');
  const [country, setCountry] = useState('Perú');
  const [currency, setCurrency] = useState('PEN');
  const [currencyCustomized, setCurrencyCustomized] = useState(false);
  const [category, setCategory] = useState('');
  const [customIndustry, setCustomIndustry] = useState('');
  const [whatsappOnboardingOptIn, setWhatsappOnboardingOptIn] = useState(true);

  const [phase, setPhase] = useState<'form' | 'provisioning'>('form');
  const [provisionProgress, setProvisionProgress] = useState(14);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState<boolean>(
    Boolean(storeCreationQuota ? !storeCreationQuota.canCreateStore : hasOwnedBusiness)
  );
  const submittingRef = useRef(false);
  const customIndustryInputRef = useRef<HTMLInputElement | null>(null);

  const handleCountryChange = (nextCountry: string) => {
    setCountry(nextCountry);
    if (!currencyCustomized) {
      const matchedCurrency = COUNTRY_DEFAULT_CURRENCY[nextCountry];
      if (matchedCurrency) setCurrency(matchedCurrency);
    }
  };

  const isNameValid = businessName.trim().length >= 2;
  const isOtherIndustry = category === 'Otro';
  const isCustomIndustryValid = customIndustry.trim().length >= 2;
  const resolvedCategory = isOtherIndustry ? customIndustry.trim() : category.trim();
  const canContinue =
    isNameValid && Boolean(resolvedCategory) && (!isOtherIndustry || isCustomIndustryValid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canContinue || submittingRef.current) return;

    setErrorMessage(null);
    submittingRef.current = true;
    setPhase('provisioning');
    setProvisionProgress(18);
    document.title = 'Preparando tu vendedor IA · Lidini';

    const progressTimer = window.setInterval(() => {
      setProvisionProgress((prev) => (prev >= 88 ? prev : Math.min(88, prev + 8)));
    }, 260);

    try {
      const [res] = await Promise.all([
        createOrganizationStore({
          businessName: businessName.trim(),
          country: country.trim() || 'Perú',
          currency: currency.trim() || 'PEN',
          category: resolvedCategory,
          whatsappOnboardingOptIn,
          email: accountEmail,
          createAdditional: Boolean(
            isCreatingAdditionalBusiness ||
              hasOwnedBusiness ||
              (storeCreationQuota && storeCreationQuota.ownedStoreCount > 0)
          ),
        }),
        new Promise<void>((resolve) => window.setTimeout(resolve, 2400)),
      ]);

      window.clearInterval(progressTimer);

      if (res.success && res.store) {
        setProvisionProgress(100);
        window.setTimeout(() => {
          onSuccess(res.store!);
        }, 250);
        return;
      }

      setPhase('form');
      setProvisionProgress(14);
      document.title = 'Sobre tu negocio · Lidini';
      if (res.code === 'FREE_PLAN_STORE_LIMIT') {
        setLimitReached(true);
      }
      setErrorMessage(res.error || 'No se pudo crear tu negocio. Inténtalo de nuevo.');
    } catch (err: any) {
      window.clearInterval(progressTimer);
      setPhase('form');
      setProvisionProgress(14);
      setErrorMessage(err?.message || 'Error al configurar tu negocio.');
    } finally {
      submittingRef.current = false;
    }
  };

  if (phase === 'provisioning') {
    return (
      <OnboardingCleanStage hideHeader>
        <div className="w-full max-w-[37.5rem] mx-auto flex flex-col items-center space-y-3.5">
          <div className="flex flex-col items-center gap-2.5 text-center">
            <div className="inline-flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#164e43] text-white flex items-center justify-center shadow-sm">
                <Store className="w-5 h-5" />
              </div>
              <span className="text-[1.75rem] font-bold tracking-tight text-slate-900">
                lidini
              </span>
            </div>

            <h1 className="text-base sm:text-[1.0625rem] font-bold text-slate-900 mt-1">
              Tu vendedor IA trabaja las 24 horas del día...
            </h1>

            <div className="w-48 h-1 rounded-full bg-slate-200 overflow-hidden mt-1">
              <div
                className="h-full bg-[#164e43] rounded-full transition-all duration-300 ease-out"
                style={{ width: `${provisionProgress}%` }}
              />
            </div>
          </div>

          <PixelBeachProvisioningGame progress={provisionProgress} />
        </div>
      </OnboardingCleanStage>
    );
  }

  const isBlockedByQuota = limitReached || (storeCreationQuota ? !storeCreationQuota.canCreateStore : hasOwnedBusiness);
  if (isBlockedByQuota) {
    const maxAllowed = storeCreationQuota?.maxStores ?? 1;
    return (
      <OnboardingCleanStage>
        <div className="w-full max-w-[26.25rem] mx-auto space-y-3.5 text-center">
          <div>
            <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900">
              Límite de negocios alcanzado
            </h1>
            <p className="text-sm md:text-[0.8125rem] text-slate-500 mt-1">
              {maxAllowed === 1
                ? 'Tu plan gratuito permite crear 1 negocio propio. Actualiza a un plan superior para crear más.'
                : `Has alcanzado el límite de ${maxAllowed} negocios de tu plan actual.`}
            </p>
          </div>

          <Alert className="p-3 bg-slate-50 border-slate-200 text-slate-700 rounded-xl text-left">
            <AlertDescription className="col-span-full text-sm md:text-[0.8125rem] leading-relaxed text-slate-700">
              {errorMessage ||
                'Puedes ingresar a tu negocio propio o a los equipos donde fuiste invitado desde tu selector de cuentas.'}
            </AlertDescription>
          </Alert>

          {onBackToBusinesses && (
            <Button
              type="button"
              onClick={onBackToBusinesses}
              className="w-full h-11 md:h-10 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold shadow-none"
            >
              Volver a mis negocios
            </Button>
          )}
        </div>
      </OnboardingCleanStage>
    );
  }

  return (
    <OnboardingCleanStage>
      <div className="w-full max-w-[26.25rem] mx-auto">
        <div className="text-center mb-4">
          <h1 className="text-[1.375rem] sm:text-2xl font-bold tracking-tight text-slate-900">
            Primero, sobre tu negocio
          </h1>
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

        <form onSubmit={handleSubmit} className="space-y-3">
          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="org-business-name"
              className="text-sm md:text-[0.78125rem] font-semibold text-slate-800"
            >
              Nombre de tu empresa
            </FieldLabel>
            <div className="relative">
              <Input
                id="org-business-name"
                type="text"
                autoFocus
                value={businessName}
                onChange={(e) => {
                  setBusinessName(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Ej: Moda Urbana"
                className={`h-11 md:h-10 rounded-full bg-white px-4 pr-10 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none transition-colors ${
                  isNameValid
                    ? 'border-[#22c55e] focus-visible:border-[#22c55e] focus-visible:ring-[#22c55e]/20'
                    : 'border-slate-200 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15'
                }`}
                required
              />
              {isNameValid && (
                <Check
                  aria-hidden="true"
                  className="w-4 h-4 text-[#22c55e] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
              )}
            </div>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Field className="gap-1.5">
              <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                País
              </FieldLabel>
              <Select value={country} onValueChange={handleCountryChange}>
                <SelectTrigger className="h-11 md:h-10 w-full rounded-full border-slate-200 bg-white px-4 text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15">
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {COUNTRY_OPTIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field className="gap-1.5">
              <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                Moneda
              </FieldLabel>
              <Select
                value={currency}
                onValueChange={(val) => {
                  setCurrency(val);
                  setCurrencyCustomized(true);
                }}
              >
                <SelectTrigger className="h-11 md:h-10 w-full rounded-full border-slate-200 bg-white px-4 text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15">
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {CURRENCY_OPTIONS.map((curr) => (
                    <SelectItem key={curr.code} value={curr.code}>
                      {curr.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field className="gap-1.5">
            <FieldLabel className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
              Industria
            </FieldLabel>
            <Select
              value={category}
              onValueChange={(val) => {
                setCategory(val);
                if (errorMessage) setErrorMessage(null);
                if (val === 'Otro') {
                  window.setTimeout(() => {
                    customIndustryInputRef.current?.focus();
                  }, 30);
                }
              }}
            >
              <SelectTrigger className="h-11 md:h-10 w-full rounded-full border-slate-200 bg-white px-4 text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15">
                <SelectValue placeholder="Seleccionar" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {INDUSTRY_OPTIONS.map((item) => {
                  const Icon = getIndustryIcon(item);
                  return (
                    <SelectItem key={item} value={item}>
                      <span className="inline-flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>{item}</span>
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            {isOtherIndustry && (
              <div className="pt-1.5 space-y-1.5">
                <FieldLabel
                  htmlFor="org-custom-industry"
                  className="text-sm md:text-xs font-medium text-slate-600"
                >
                  ¿Cuál es tu industria o rubro?
                </FieldLabel>
                <div className="relative">
                  <Input
                    ref={customIndustryInputRef}
                    id="org-custom-industry"
                    type="text"
                    maxLength={120}
                    value={customIndustry}
                    onChange={(e) => {
                      setCustomIndustry(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Ej: Ferretería, Pastelería, Autopartes..."
                    className={`h-11 md:h-10 rounded-full bg-white px-4 pr-10 text-base md:text-sm text-slate-900 placeholder:text-slate-400 shadow-none transition-colors ${
                      isCustomIndustryValid
                        ? 'border-[#22c55e] focus-visible:border-[#22c55e] focus-visible:ring-[#22c55e]/20'
                        : 'border-slate-200 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15'
                    }`}
                    required
                  />
                  {isCustomIndustryValid && (
                    <Check
                      aria-hidden="true"
                      className="w-4 h-4 text-[#22c55e] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                  )}
                </div>
              </div>
            )}
          </Field>

          <label
            htmlFor="org-whatsapp-optin"
            className="flex items-start gap-2.5 pt-1 cursor-pointer select-none"
          >
            <Checkbox
              id="org-whatsapp-optin"
              checked={whatsappOnboardingOptIn}
              onCheckedChange={(checked) => setWhatsappOnboardingOptIn(Boolean(checked))}
              className="mt-0.5 border-slate-300 data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
            />
            <span className="text-sm md:text-[0.78125rem] leading-snug text-slate-800">
              Quiero recibir por WhatsApp ayuda para configurar mi cuenta y la invitación a la
              comunidad de Lidini.
            </span>
          </label>

          <div className="pt-1 space-y-2.5">
            <Button
              type="submit"
              disabled={!canContinue}
              className={`w-full h-11 md:h-10 rounded-full text-sm font-semibold shadow-none transition-colors ${
                canContinue
                  ? 'bg-[#164e43] hover:bg-[#123e35] text-white'
                  : 'bg-slate-200 text-slate-500 hover:bg-slate-200 cursor-not-allowed'
              }`}
            >
              Continuar
            </Button>

            {(canGoBackToBusinesses || isCreatingAdditionalBusiness) && onBackToBusinesses && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={onBackToBusinesses}
                  className="min-h-11 md:min-h-8 inline-flex items-center text-sm md:text-[0.78125rem] font-semibold text-slate-700 hover:text-slate-900 py-1 px-4 cursor-pointer select-none"
                >
                  Volver a mis negocios
                </button>
              </div>
            )}
          </div>
        </form>
      </div>
    </OnboardingCleanStage>
  );
};
