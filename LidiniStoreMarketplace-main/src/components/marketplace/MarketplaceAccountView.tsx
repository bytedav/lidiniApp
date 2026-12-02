import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  HelpCircle,
  Link2,
  Lock,
  LogOut,
  Mail,
  Package,
  Pencil,
  Plus,
  Shield,
  Smartphone,
  Store as StoreIcon,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMarketplace } from '../../context/MarketplaceContext';
import type { MarketplaceProduct } from '../../types/marketplace';
import { MarketplaceImage, MarketplaceProductCard } from './MarketplaceCards';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const SHOE_SIZES = [
  '4', '4,5', '5', '5,5', '6', '6,5', '7', '7,5', '8', '8,5', '9', '9,5', '10', '10,5', '11', '11,5', '12', '12,5',
];
const TOP_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const BOTTOM_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const SKIN_OPTIONS = [
  'Con signos de envejecimiento',
  'Mixta',
  'Exigente',
  'Seca',
  'Madura',
  'Normal',
  'Grasa',
  'Problemática',
  'Áspera',
  'Sensible',
  'Muy seca',
  'Húmeda',
  'Con rojeces',
];
const UNDERTONE_OPTIONS = ['Frío', 'Neutro', 'Cálido', 'Oliva'];
const SKINTONE_OPTIONS = ['Muy claro', 'Claro', 'Medio', 'Bronceado', 'Oscuro', 'Profundo'];
const HAIR_OPTIONS = ['Liso', 'Ondulado', 'Rizado', 'Afro', 'Fino', 'Grueso', 'Teñido', 'Seco'];

export const MarketplaceAccountView: React.FC = () => {
  const {
    route,
    navigate,
    catalog,
    profile,
    updateProfile,
    savedProductIds,
    followedStoreIds,
    recentlyViewedIds,
    resetAccount,
  } = useMarketplace();

  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [shoeOpen, setShoeOpen] = useState(false);
  const [topOpen, setTopOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [undertone, setUndertone] = useState('Neutro');
  const [skintone, setSkintone] = useState('Medio');
  const [recipientModalOpen, setRecipientModalOpen] = useState(false);
  const [recipientStep, setRecipientStep] = useState<1 | 2>(1);
  const [recipientRelation, setRecipientRelation] = useState('');
  const [recipientDraft, setRecipientDraft] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [connectAccountsOpen, setConnectAccountsOpen] = useState(true);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const monthInputRef = useRef<HTMLInputElement>(null);
  const yearInputRef = useRef<HTMLInputElement>(null);

  const recentProducts = useMemo(() => {
    const map = new Map<string, MarketplaceProduct>();
    for (const p of catalog.products) map.set(p.id, p);
    return recentlyViewedIds
      .map((id) => map.get(id))
      .filter((p): p is MarketplaceProduct => Boolean(p))
      .slice(0, 6);
  }, [catalog.products, recentlyViewedIds]);

  const firstSavedProduct = useMemo(() => {
    if (savedProductIds.length === 0) return null;
    return catalog.products.find((p) => p.id === savedProductIds[0]) || null;
  }, [catalog.products, savedProductIds]);

  const firstFollowedStore = useMemo(() => {
    if (followedStoreIds.length === 0) return null;
    return catalog.stores.find((s) => s.slug === followedStoreIds[0]) || null;
  }, [catalog.stores, followedStoreIds]);

  const avatarInitial = (
    profile.firstName?.trim()?.[0] ||
    profile.email?.trim()?.[0] ||
    'B'
  ).toUpperCase();

  const navItems = [
    { id: 'account', path: '/account', label: 'Cuenta', icon: User },
    { id: 'account_profile', path: '/account/profile', label: 'Perfil', icon: Pencil },
    {
      id: 'account_security',
      path: '/account/security',
      label: 'Inicio de sesión y seguridad',
      icon: Lock,
    },
    {
      id: 'account_connections',
      path: '/account/connections',
      label: 'Conexiones',
      icon: Link2,
    },
    {
      id: 'account_privacy',
      path: '/account/privacy',
      label: 'Datos y privacidad',
      icon: Shield,
    },
    {
      id: 'account_help',
      path: '/account/help',
      label: 'Ayuda',
      icon: HelpCircle,
    },
  ] as const;

  const resetRecipientFlow = () => {
    setRecipientStep(1);
    setRecipientRelation('');
    setRecipientDraft('');
    setBirthDay('');
    setBirthMonth('');
    setBirthYear('');
    setRecipientModalOpen(false);
  };

  const commitRecipientSave = (includeBirthday: boolean) => {
    const baseName = recipientDraft.trim();
    if (!baseName) return;
    const prefix = recipientRelation ? `${recipientRelation}: ${baseName}` : baseName;
    const hasFullBirthday =
      includeBirthday &&
      birthDay.trim().length > 0 &&
      birthMonth.trim().length > 0 &&
      birthYear.trim().length === 4;
    const entry = hasFullBirthday
      ? `${prefix} (${birthDay.padStart(2, '0')}/${birthMonth.padStart(2, '0')}/${birthYear})`
      : prefix;
    updateProfile({
      shoppingForOthers: [...profile.shoppingForOthers, entry],
    });
    toast.success(`${baseName} agregado a tu lista`);
    resetRecipientFlow();
  };

  const MobileSubpageHeader: React.FC<{ title: string }> = ({ title }) => (
    <div className="md:hidden relative flex items-center justify-center min-h-[42px]">
      <button
        type="button"
        aria-label="Volver a cuenta"
        onClick={() => navigate('/account')}
        className="absolute left-0 w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-900"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <h1 className="text-[17px] font-extrabold text-neutral-950 truncate px-12">
        {title}
      </h1>
    </div>
  );

  if (route.section === 'delete_account') {
    return (
      <div className="max-w-[540px] mx-auto px-4 pt-14 space-y-6 text-center">
        <div className="w-14 h-14 rounded-full bg-red-50 text-[#DC2626] mx-auto flex items-center justify-center">
          <Trash2 className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-[24px] font-extrabold text-neutral-950">
            Eliminar cuenta de comprador
          </h1>
          <p className="text-[14px] text-neutral-600 leading-relaxed">
            Esta acción borrará tus artículos guardados, colecciones locales, preferencias de talla y el historial de pedidos de este navegador.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/account/privacy')}
            className="flex-1 py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[14px] font-bold text-neutral-950"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={resetAccount}
            className="flex-1 py-3 rounded-full bg-[#DC2626] hover:bg-red-700 text-white text-[14px] font-bold"
          >
            Confirmar eliminación
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1060px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        {/* Left Account Secondary Nav */}
        <aside className="hidden md:block md:col-span-4 space-y-1">
          {navItems.map((item) => {
            const active = route.section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`w-full text-left px-4 py-2.5 rounded-xl text-[14.5px] transition-colors ${
                  active
                    ? 'font-bold text-neutral-950'
                    : 'font-medium text-neutral-500 hover:text-neutral-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </aside>

        {/* Right Account Content */}
        <div className="md:col-span-8 space-y-5">
          {route.section === 'account' && (
            <>
              {/* Clickable Email Pill Header */}
              <button
                type="button"
                onClick={() => navigate('/account/profile')}
                className="w-full rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] px-5 py-4 flex items-center justify-between gap-4 hover:border-neutral-300 transition-colors text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-11 h-11 rounded-full flex items-center justify-center text-[16px] font-bold text-white shrink-0"
                    style={{
                      background: 'linear-gradient(135deg, #34D399 0%, #1e5144 100%)',
                    }}
                  >
                    {avatarInitial}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-neutral-950 truncate">
                      {profile.email}
                    </p>
                    <p className="text-[12px] text-neutral-500 truncate">
                      {`${profile.firstName} ${profile.lastName}`.trim() || 'Administrar perfil'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
              </button>

              {/* Paga más rápido / Teléfono */}
              <div className="rounded-[24px] bg-[#F7F7F8] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-[#1e5144] shrink-0 shadow-2xs">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[14px] font-bold text-neutral-950">
                      Paga más rápido
                    </p>
                    <p className="text-[12px] text-neutral-500">
                      {profile.phone || 'Agrega un teléfono para pagos en un clic'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPhoneModalOpen(true)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-[13px] font-bold text-white shadow-xs shrink-0 transition-colors"
                >
                  Agregar teléfono
                </button>
              </div>

              {/* Guardado & Siguiendo Cards */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => navigate('/saved')}
                  className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-4 sm:p-5 flex items-center justify-between gap-2 hover:border-neutral-300 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    {firstSavedProduct ? (
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden bg-neutral-100 shrink-0">
                        <MarketplaceImage
                          src={firstSavedProduct.images[0]}
                          alt={firstSavedProduct.name}
                        />
                      </div>
                    ) : (
                      <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-emerald-50 text-[#1e5144] flex items-center justify-center shrink-0">
                        <Heart className="w-4 h-4 sm:w-5 sm:h-5 fill-[#1e5144]" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-[13.5px] sm:text-[14px] font-bold text-neutral-950 truncate">
                        Guardado
                      </p>
                      <p className="text-[11.5px] sm:text-[12px] text-neutral-500 truncate">
                        {savedProductIds.length} artículos
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/categories')}
                  className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-4 sm:p-5 flex items-center justify-between gap-2 hover:border-neutral-300 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    {firstFollowedStore?.logoUrl ? (
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden bg-neutral-100 shrink-0">
                        <MarketplaceImage
                          src={firstFollowedStore.logoUrl}
                          alt={firstFollowedStore.name}
                        />
                      </div>
                    ) : (
                      <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-neutral-100 text-neutral-900 flex items-center justify-center shrink-0">
                        <StoreIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-[13.5px] sm:text-[14px] font-bold text-neutral-950 truncate">
                        Siguiendo
                      </p>
                      <p className="text-[11.5px] sm:text-[12px] text-neutral-500 truncate">
                        {followedStoreIds.length} tiendas
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                </button>
              </div>

              {/* Visto recientemente */}
              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-4 sm:p-5 space-y-4">
                <button
                  type="button"
                  onClick={() => navigate('/marketplace')}
                  className="w-full flex items-center justify-between text-left"
                >
                  <span className="text-[15px] font-bold text-neutral-950">
                    Visto recientemente
                  </span>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </button>
                {recentProducts.length > 0 ? (
                  <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible">
                    {recentProducts.map((prod) => (
                      <div key={prod.id} className="w-[150px] shrink-0 sm:w-auto">
                        <MarketplaceProductCard product={prod} compact />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-neutral-500">
                    Los productos que explores aparecerán aquí para volver rápido.
                  </p>
                )}
              </div>

              {/* Mobile Settings Menu + Cerrar sesión */}
              <div className="md:hidden space-y-4">
                <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] divide-y divide-neutral-100 overflow-hidden">
                  {[
                    { label: 'Perfil', path: '/account/profile', icon: User },
                    { label: 'Pedidos', path: '/orders', icon: Package },
                    {
                      label: 'Inicio de sesión y seguridad',
                      path: '/account/security',
                      icon: Lock,
                    },
                    {
                      label: 'Conexiones',
                      path: '/account/connections',
                      icon: Link2,
                    },
                    {
                      label: 'Datos y privacidad',
                      path: '/account/privacy',
                      icon: Shield,
                    },
                    { label: 'Ayuda', path: '/account/help', icon: HelpCircle },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => navigate(item.path)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 transition-colors"
                      >
                        <span className="inline-flex items-center gap-3 text-[14.5px] font-semibold text-neutral-950">
                          <Icon className="w-4 h-4 text-neutral-600 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setLogoutModalOpen(true)}
                  className="w-full py-3.5 rounded-full border border-neutral-200 bg-white hover:bg-neutral-50 text-[14px] font-bold text-neutral-950 inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </>
          )}

          {route.section === 'account_profile' && (
            <div className="space-y-5">
              <MobileSubpageHeader title="Perfil" />
              {/* Centered Large Green Gradient Avatar with Top-Right Pencil Circle */}
              <div className="flex justify-center pb-2">
                <div className="relative">
                  <div
                    className="w-20 h-20 rounded-full flex items-center justify-center text-[28px] font-bold text-white shadow-md"
                    style={{
                      background: 'linear-gradient(135deg, #34D399 0%, #1e5144 100%)',
                    }}
                  >
                    {avatarInitial}
                  </div>
                  <button
                    type="button"
                    aria-label="Cambiar avatar"
                    onClick={() => toast('Avatar sincronizado con tu inicial')}
                    className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-white shadow-md border border-black/5 flex items-center justify-center text-neutral-800 hover:bg-neutral-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Grouped Profile Rows Card */}
              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] divide-y divide-neutral-100">
                <div className="px-5 py-3.5 flex items-center gap-4">
                  <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                    Nombre
                  </span>
                  <input
                    type="text"
                    value={profile.firstName}
                    onChange={(e) => updateProfile({ firstName: e.target.value })}
                    placeholder="Agregar nombre"
                    className="flex-1 bg-transparent text-[14px] text-neutral-950 placeholder:text-neutral-400 outline-none"
                  />
                </div>

                <div className="px-5 py-3.5 flex items-center gap-4">
                  <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                    Apellido
                  </span>
                  <input
                    type="text"
                    value={profile.lastName}
                    onChange={(e) => updateProfile({ lastName: e.target.value })}
                    placeholder="Agregar apellido"
                    className="flex-1 bg-transparent text-[14px] text-neutral-950 placeholder:text-neutral-400 outline-none"
                  />
                </div>

                <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                      Correo electrónico
                    </span>
                    <span className="text-[14px] text-neutral-900 truncate">
                      {profile.email}
                    </span>
                  </div>
                  <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                </div>

                <button
                  type="button"
                  onClick={() => setPhoneModalOpen(true)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-neutral-50/60 transition-colors"
                >
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                      Teléfono
                    </span>
                    <span className="text-[14px] font-semibold text-neutral-950">
                      {profile.phone || 'Agregar teléfono'}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                </button>

                <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                      Sexo
                    </span>
                    <select
                      value={profile.gender}
                      onChange={(e) => updateProfile({ gender: e.target.value })}
                      className="flex-1 bg-transparent text-[14px] text-neutral-950 outline-none"
                    >
                      <option value="">Seleccionar género</option>
                      <option value="Mujer">Mujer</option>
                      <option value="Hombre">Hombre</option>
                      <option value="No binario">No binario</option>
                    </select>
                  </div>
                </div>

                <div className="px-5 py-3.5 flex items-center gap-4">
                  <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                    Fecha de nacimiento
                  </span>
                  <input
                    type="date"
                    value={profile.birthDate}
                    onChange={(e) => updateProfile({ birthDate: e.target.value })}
                    className="flex-1 bg-transparent text-[14px] text-neutral-950 outline-none"
                  />
                </div>
              </div>

              {/* Expandable Sizing Card */}
              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] divide-y divide-neutral-100">
                <div>
                  <button
                    type="button"
                    onClick={() => setShoeOpen((v) => !v)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left"
                  >
                    <div className="flex items-center gap-4">
                      <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                        Número de zapato
                      </span>
                      <span className="text-[14px] text-neutral-400">
                        {profile.shoeSize || 'Agregar número de zapato'}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-500 transition-transform ${
                        shoeOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {shoeOpen && (
                    <div className="px-5 pb-4 flex flex-wrap gap-2">
                      {SHOE_SIZES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => updateProfile({ shoeSize: s })}
                          className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold border transition-colors ${
                            profile.shoeSize === s
                              ? 'bg-[#1e5144] text-white border-[#1e5144]'
                              : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setTopOpen((v) => !v)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left"
                  >
                    <div className="flex items-center gap-4">
                      <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                        Talla de prendas superiores
                      </span>
                      {!topOpen && (
                        <span className="text-[14px] text-neutral-400">
                          {profile.topSize || 'Agregar talla superior'}
                        </span>
                      )}
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-500 transition-transform ${
                        topOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {topOpen && (
                    <div className="px-5 pb-4 flex flex-wrap gap-2">
                      {TOP_SIZES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => updateProfile({ topSize: s })}
                          className={`px-4 py-1.5 rounded-full text-[13px] font-bold border transition-colors ${
                            profile.topSize === s
                              ? 'bg-[#1e5144] text-white border-[#1e5144]'
                              : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setBottomOpen((v) => !v)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left"
                  >
                    <div className="flex items-center gap-4">
                      <span className="w-36 text-[13.5px] font-medium text-neutral-500 shrink-0">
                        Talla de pantalón
                      </span>
                      <span className="text-[14px] text-neutral-400">
                        {profile.bottomSize || 'Agregar talla de pantalón'}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-500 transition-transform ${
                        bottomOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {bottomOpen && (
                    <div className="px-5 pb-4 flex flex-wrap gap-2">
                      {BOTTOM_SIZES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => updateProfile({ bottomSize: s })}
                          className={`px-4 py-1.5 rounded-full text-[13px] font-bold border transition-colors ${
                            profile.bottomSize === s
                              ? 'bg-[#1e5144] text-white border-[#1e5144]'
                              : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Skincare & Haircare Pill Triggers */}
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    updateProfile({ skincareEnabled: !profile.skincareEnabled })
                  }
                  className={`px-4 py-2.5 rounded-full text-[13.5px] font-semibold border transition-colors ${
                    profile.skincareEnabled
                      ? 'bg-[#1e5144] text-white border-[#1e5144]'
                      : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'
                  }`}
                >
                  + Cuidado de la piel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateProfile({ haircareEnabled: !profile.haircareEnabled })
                  }
                  className={`px-4 py-2.5 rounded-full text-[13.5px] font-semibold border transition-colors ${
                    profile.haircareEnabled
                      ? 'bg-[#1e5144] text-white border-[#1e5144]'
                      : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'
                  }`}
                >
                  + Cuidado del cabello
                </button>
              </div>

              {profile.skincareEnabled && (
                <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-5 space-y-5">
                  <div className="space-y-2.5">
                    <p className="text-[13px] font-bold text-neutral-500">
                      Tipo de piel
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {SKIN_OPTIONS.map((opt) => {
                        const active = profile.skinTypes.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              updateProfile({
                                skinTypes: active
                                  ? profile.skinTypes.filter((x) => x !== opt)
                                  : [...profile.skinTypes, opt],
                              })
                            }
                            className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                              active
                                ? 'bg-[#1e5144] text-white border-[#1e5144]'
                                : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-100 space-y-2.5">
                    <p className="text-[13px] font-bold text-neutral-500">
                      Subtono de piel
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {UNDERTONE_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setUndertone(opt)}
                          className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                            undertone === opt
                              ? 'bg-[#1e5144] text-white border-[#1e5144]'
                              : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-100 space-y-2.5">
                    <p className="text-[13px] font-bold text-neutral-500">
                      Tono de piel
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {SKINTONE_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSkintone(opt)}
                          className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                            skintone === opt
                              ? 'bg-[#1e5144] text-white border-[#1e5144]'
                              : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {profile.haircareEnabled && (
                <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-5 space-y-2.5">
                  <p className="text-[13px] font-bold text-neutral-500">
                    Tipo de cabello
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {HAIR_OPTIONS.map((opt) => {
                      const active = profile.hairTypes.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            updateProfile({
                              hairTypes: active
                                ? profile.hairTypes.filter((x) => x !== opt)
                                : [...profile.hairTypes, opt],
                            })
                          }
                          className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                            active
                              ? 'bg-[#1e5144] text-white border-[#1e5144]'
                              : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Otras personas para las que compras */}
              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-5 space-y-3">
                <p className="text-[14px] font-bold text-neutral-950">
                  Otras personas para las que compras
                </p>
                {profile.shoppingForOthers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {profile.shoppingForOthers.map((person) => (
                      <span
                        key={person}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#1e5144] text-[12.5px] font-semibold"
                      >
                        {person}
                        <button
                          type="button"
                          onClick={() =>
                            updateProfile({
                              shoppingForOthers: profile.shoppingForOthers.filter(
                                (p) => p !== person
                              ),
                            })
                          }
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setRecipientModalOpen(true)}
                  className="px-4 py-2 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[13px] font-bold text-neutral-900 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar a alguien</span>
                </button>
              </div>
            </div>
          )}

          {route.section === 'account_security' && (
            <div className="space-y-5">
              <MobileSubpageHeader title="Inicio de sesión y seguridad" />
              <h1 className="hidden md:block text-[22px] font-extrabold text-neutral-950">
                Inicio de sesión y seguridad
              </h1>
              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] divide-y divide-neutral-100">
                <div className="p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <Mail className="w-4 h-4 text-neutral-600 shrink-0" />
                    <div>
                      <p className="text-[14px] font-semibold text-neutral-950">
                        Enviarme un código por correo electrónico
                      </p>
                      <p className="text-[12px] text-neutral-500">{profile.email}</p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-[#1e5144] text-[11px] font-bold">
                    Activo
                  </span>
                </div>
                <div className="p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <Smartphone className="w-4 h-4 text-neutral-600 shrink-0" />
                    <div>
                      <p className="text-[14px] font-semibold text-neutral-950">
                        Número celular
                      </p>
                      <p className="text-[12px] text-neutral-500">
                        {profile.phone || 'Sin configurar'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhoneModalOpen(true)}
                    className="text-[13px] font-bold text-[#1e5144] hover:underline"
                  >
                    Configurar
                  </button>
                </div>
              </div>
            </div>
          )}

          {route.section === 'account_connections' && (
            <div className="space-y-5">
              <MobileSubpageHeader title="Conexiones" />
              <h1 className="hidden md:block text-[22px] font-extrabold text-neutral-950">
                Conexiones
              </h1>

              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setConnectAccountsOpen((v) => !v)}
                  className="w-full px-5 py-4 flex items-center justify-between text-left border-b border-neutral-100"
                >
                  <div>
                    <p className="text-[15px] font-bold text-neutral-950">Cuentas</p>
                    <p className="text-[12px] text-neutral-500">
                      Conecta tu bandeja de correo para rastrear pedidos automáticamente
                    </p>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-neutral-500 transition-transform ${
                      connectAccountsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {connectAccountsOpen && (
                  <div className="divide-y divide-neutral-100">
                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-neutral-100 flex items-center justify-center text-[15px] font-extrabold text-[#1e5144]">
                          G
                        </span>
                        <div>
                          <p className="text-[14px] font-bold text-neutral-950">
                            Conectar a Gmail
                          </p>
                          <p className="text-[12px] text-neutral-500">
                            Seguimiento automático desde Google Mail
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={
                          profile.gmailConnected ? 'Desconectar Gmail' : 'Conectar a Gmail'
                        }
                        onClick={() => {
                          updateProfile({ gmailConnected: !profile.gmailConnected });
                          toast.success(
                            profile.gmailConnected ? 'Gmail desconectado' : 'Gmail conectado'
                          );
                        }}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                          profile.gmailConnected
                            ? 'bg-[#1e5144] text-white'
                            : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                        }`}
                      >
                        {profile.gmailConnected ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-neutral-100 flex items-center justify-center text-[15px] font-extrabold text-[#1e5144]">
                          O
                        </span>
                        <div>
                          <p className="text-[14px] font-bold text-neutral-950">
                            Conectar a Outlook
                          </p>
                          <p className="text-[12px] text-neutral-500">
                            Sincronización de confirmaciones Microsoft
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={
                          profile.outlookConnected
                            ? 'Desconectar Outlook'
                            : 'Conectar a Outlook'
                        }
                        onClick={() => {
                          updateProfile({ outlookConnected: !profile.outlookConnected });
                          toast.success(
                            profile.outlookConnected
                              ? 'Outlook desconectado'
                              : 'Outlook conectado'
                          );
                        }}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                          profile.outlookConnected
                            ? 'bg-[#1e5144] text-white'
                            : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                        }`}
                      >
                        {profile.outlookConnected ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {route.section === 'account_privacy' && (
            <div className="space-y-5">
              <MobileSubpageHeader title="Datos y privacidad" />
              <h1 className="hidden md:block text-[22px] font-extrabold text-neutral-950">
                Datos y privacidad
              </h1>

              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-5 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-[15px] font-bold text-neutral-950">
                    Uso compartido de datos
                  </p>
                  <p className="text-[13px] text-neutral-600 leading-relaxed">
                    Controla cómo Lidini utiliza tu historial de navegación dentro del Marketplace para personalizar recomendaciones.
                  </p>
                </div>

                <label className="flex items-center justify-between gap-4 pt-1 cursor-pointer">
                  <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#1e5144]">
                    <span className="inline-flex items-center justify-center w-6 h-3.5 rounded-full bg-[#1e5144] text-white text-[9px] font-bold">
                      ✓×
                    </span>
                    <span>Tus opciones de privacidad</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={profile.privacyAdOptOut}
                    onChange={(e) =>
                      updateProfile({ privacyAdOptOut: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#1e5144]"
                  />
                </label>
              </div>

              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] divide-y divide-neutral-100">
                <button
                  type="button"
                  onClick={() => toast('Política de privacidad de Lidini Marketplace')}
                  className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-neutral-50/60 transition-colors"
                >
                  <span className="text-[14px] font-semibold text-neutral-950">
                    Política de privacidad
                  </span>
                  <ExternalLink className="w-4 h-4 text-neutral-400" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/delete-account')}
                  className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-red-50/40 transition-colors"
                >
                  <span className="text-[14px] font-semibold text-[#DC2626]">
                    Eliminar cuenta
                  </span>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </button>
              </div>
            </div>
          )}

          {route.section === 'account_help' && (
            <div className="space-y-5">
              <MobileSubpageHeader title="Ayuda" />
              <h1 className="hidden md:block text-[22px] font-extrabold text-neutral-950">
                Ayuda
              </h1>

              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    toast('Centro de ayuda Lidini disponible en soporte@lidini.com')
                  }
                  className="w-full px-5 py-4.5 flex items-center justify-between text-left hover:bg-neutral-50/70 transition-colors"
                >
                  <div>
                    <p className="text-[14.5px] font-bold text-neutral-950">
                      Visita nuestro Centro de ayuda
                    </p>
                    <p className="text-[12px] text-neutral-500 mt-0.5">
                      Preguntas frecuentes sobre pedidos, envíos y Lidini Pay
                    </p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-neutral-400 shrink-0" />
                </button>
              </div>

              <div className="rounded-[24px] border border-neutral-200/80 bg-white shadow-[0_4px_24px_rgba(0,0,0,0.03)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => navigate('/account/privacy')}
                  className="w-full px-5 py-4.5 flex items-center justify-between text-left hover:bg-neutral-50/70 transition-colors"
                >
                  <div>
                    <p className="text-[14.5px] font-bold text-neutral-950">
                      Lee nuestra Política de privacidad
                    </p>
                    <p className="text-[12px] text-neutral-500 mt-0.5">
                      Cómo protegemos tus datos y tus preferencias de compra
                    </p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-neutral-400 shrink-0" />
                </button>
              </div>

              <div className="pt-8 text-center">
                <span className="text-[20px] font-extrabold tracking-tight text-[#1e5144]">
                  lidini
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Cambios de número de celular en pausa Modal */}
      <Dialog open={phoneModalOpen} onOpenChange={setPhoneModalOpen}>
        <DialogContent className="sm:max-w-[380px] rounded-[28px] p-6 border-0 bg-white text-neutral-950 [&>button]:hidden shadow-[0_24px_60px_rgba(0,0,0,0.18)]">
          <div className="flex items-start justify-between gap-3 mb-2">
            <DialogTitle className="text-[19px] font-extrabold leading-snug">
              Cambios de número de celular en pausa
            </DialogTitle>
            <button
              type="button"
              onClick={() => setPhoneModalOpen(false)}
              className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[13.5px] text-neutral-500 leading-relaxed mb-5">
            Solo puedes cambiar tu número de celular una vez cada 24 horas. Inténtalo de nuevo mañana.
          </p>
          <button
            type="button"
            onClick={() => setPhoneModalOpen(false)}
            className="w-full py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-950 text-[14px] font-bold transition-colors"
          >
            Cancelar
          </button>
        </DialogContent>
      </Dialog>

      {/* Cerrar sesión Confirm Modal */}
      <Dialog open={logoutModalOpen} onOpenChange={setLogoutModalOpen}>
        <DialogContent className="w-full max-w-[calc(100%-1rem)] sm:max-w-[380px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[28px] p-6 border-0 bg-white text-neutral-950 [&>button]:hidden shadow-[0_24px_60px_rgba(0,0,0,0.2)]">
          <div className="flex items-start justify-between gap-3 mb-2">
            <DialogTitle className="text-[19px] font-extrabold leading-snug">
              ¿Cerrar sesión?
            </DialogTitle>
            <button
              type="button"
              onClick={() => setLogoutModalOpen(false)}
              className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[13.5px] text-neutral-500 leading-relaxed mb-5">
            Se restablecerá tu sesión local de comprador en este navegador.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setLogoutModalOpen(false)}
              className="w-full py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-950 text-[14px] font-bold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                setLogoutModalOpen(false);
                resetAccount();
              }}
              className="w-full py-3 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold transition-colors"
            >
              Cerrar sesión
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Agregar a alguien 2-Step Modal / Bottom Sheet */}
      <Dialog
        open={recipientModalOpen}
        onOpenChange={(open) => {
          if (!open) resetRecipientFlow();
          else setRecipientModalOpen(true);
        }}
      >
        <DialogContent className="w-full max-w-[calc(100%-1rem)] sm:max-w-[400px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[28px] p-6 border-0 bg-white text-neutral-950 [&>button]:hidden shadow-[0_24px_60px_rgba(0,0,0,0.2)]">
          {recipientStep === 1 ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!recipientDraft.trim()) return;
                setRecipientStep(2);
              }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <DialogTitle className="text-[19px] font-extrabold">
                  Agrega un apodo
                </DialogTitle>
                <button
                  type="button"
                  onClick={resetRecipientFlow}
                  className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['Pareja', 'Hijo/a', 'Amigo/a', 'Padre/Madre'] as const).map(
                  (rel) => {
                    const selected = recipientRelation === rel;
                    return (
                      <button
                        key={rel}
                        type="button"
                        onClick={() =>
                          setRecipientRelation(selected ? '' : rel)
                        }
                        className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                          selected
                            ? 'bg-[#1e5144] text-white border-[#1e5144]'
                            : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                        }`}
                      >
                        {rel}
                      </button>
                    );
                  }
                )}
              </div>

              <input
                type="text"
                autoFocus
                value={recipientDraft}
                onChange={(e) => setRecipientDraft(e.target.value)}
                placeholder="Apodo o nombre (ej. Sofía)"
                className="w-full px-4 py-3 rounded-2xl border border-neutral-200 text-[14px] outline-none focus:border-[#1e5144]"
              />

              <p className="text-[12.5px] text-neutral-500 leading-relaxed">
                Lidini recordará las tallas y otras preferencias cuando menciones su nombre.
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={resetRecipientFlow}
                  className="w-full py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-950 text-[14px] font-bold transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!recipientDraft.trim()}
                  className="w-full py-3 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold disabled:opacity-50 transition-colors"
                >
                  Guardar
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitRecipientSave(true);
              }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <DialogTitle className="text-[19px] font-extrabold leading-snug">
                  Agrega el cumpleaños de {recipientDraft.trim()}
                </DialogTitle>
                <button
                  type="button"
                  onClick={resetRecipientFlow}
                  className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  autoFocus
                  value={birthDay}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                    setBirthDay(digits);
                    if (digits.length === 2) monthInputRef.current?.focus();
                  }}
                  placeholder="DD"
                  aria-label="Día"
                  className="w-full py-3 rounded-2xl border border-neutral-200 text-center text-[15px] font-bold tabular-nums outline-none focus:border-[#1e5144]"
                />
                <input
                  ref={monthInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  value={birthMonth}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                    setBirthMonth(digits);
                    if (digits.length === 2) yearInputRef.current?.focus();
                  }}
                  placeholder="MM"
                  aria-label="Mes"
                  className="w-full py-3 rounded-2xl border border-neutral-200 text-center text-[15px] font-bold tabular-nums outline-none focus:border-[#1e5144]"
                />
                <input
                  ref={yearInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={birthYear}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setBirthYear(digits);
                  }}
                  placeholder="YYYY"
                  aria-label="Año"
                  className="w-full py-3 rounded-2xl border border-neutral-200 text-center text-[15px] font-bold tabular-nums outline-none focus:border-[#1e5144]"
                />
              </div>

              <p className="text-[12.5px] text-neutral-500 leading-relaxed">
                Opcional: te ayudaremos a encontrar regalos ideales cuando se acerque la fecha.
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => commitRecipientSave(false)}
                  className="w-full py-3 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-950 text-[14px] font-bold transition-colors"
                >
                  Omitir
                </button>
                <button
                  type="submit"
                  className="w-full py-3 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold transition-colors"
                >
                  Guardar
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
