import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Mail,
  MapPin,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  createCustomerAddress,
  deleteCustomerAddress,
  fetchCustomerMe,
  fetchCustomerOrderDetail,
  listCustomerAddresses,
  listCustomerOrders,
  loginCustomerPassword,
  logoutCustomer,
  logoutCustomerAllDevices,
  refreshCustomerSession,
  registerCustomerPassword,
  updateCustomerAddress,
  updateCustomerMe,
  type CustomerAddressRecord,
  type CustomerOrderRecord,
  type PublicCatalogProduct,
  type PublicStoreOverview,
  type StorefrontCustomerProfile,
} from '../../services/storefrontCustomerService';
import {
  PERU_REGIONS,
  STOREFRONT_COUNTRIES,
  formatPhoneWithDial,
  formatStorefrontMoney,
  getCountryByDialOrName,
  joinFullName,
  splitFullName,
  stripDialFromPhone,
} from './storefrontHelpers';
import { StorefrontTermsModal } from './StorefrontTermsModal';

interface StorefrontAccountViewProps {
  store: PublicStoreOverview;
  products?: PublicCatalogProduct[];
  initialTab?: 'orders' | 'profile';
  onTabRouteChange?: (tab: 'orders' | 'profile') => void;
  onGoToShop: () => void;
  onGoToCheckout?: () => void;
}

const STAGE_LABELS: Record<string, { label: string; tone: string }> = {
  en_validacion: { label: 'En validación', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  en_preparacion: { label: 'En preparación', tone: 'bg-sky-50 text-sky-800 border-sky-200' },
  listo_envio: { label: 'Listo para envío', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  enviado: { label: 'Enviado', tone: 'bg-blue-50 text-blue-800 border-blue-200' },
  entregado: { label: 'Entregado', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  cancelado: { label: 'Cancelado', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  rechazado: { label: 'Rechazado', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function CountryFlagBadge({ code }: { code: string }) {
  if (code === 'PE') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex w-6 h-4 rounded-[2px] overflow-hidden border border-slate-200 shrink-0"
      >
        <span className="w-1/3 h-full bg-[#D91023]" />
        <span className="w-1/3 h-full bg-white" />
        <span className="w-1/3 h-full bg-[#D91023]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center px-1.5 h-4 rounded-[2px] bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 shrink-0"
    >
      {code}
    </span>
  );
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const StorefrontAccountView: React.FC<StorefrontAccountViewProps> = ({
  store,
  products = [],
  initialTab = 'orders',
  onTabRouteChange,
  onGoToShop,
}) => {
  const slug = store.username;
  const [activeTab, setActiveTab] = useState<'orders' | 'profile'>(initialTab);
  const [bootingAuth, setBootingAuth] = useState(true);
  const [customer, setCustomer] = useState<StorefrontCustomerProfile | null>(null);

  // Auth form state when not logged in
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFirstName, setAuthFirstName] = useState('');
  const [authLastName, setAuthLastName] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Orders & Addresses state
  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<CustomerOrderRecord | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddressRecord[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);

  // Edit Profile Modal
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [profileFirstName, setProfileFirstName] = useState('');
  const [profileLastName, setProfileLastName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Add/Edit Address Modal
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrCountry, setAddrCountry] = useState('Perú');
  const [addrFirstName, setAddrFirstName] = useState('');
  const [addrLastName, setAddrLastName] = useState('');
  const [addrCompany, setAddrCompany] = useState('');
  const [addrLine, setAddrLine] = useState('');
  const [addrRef, setAddrRef] = useState('');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrRegion, setAddrRegion] = useState('Amazonas');
  const [addrPostalCode, setAddrPostalCode] = useState('');
  const [addrPhoneCountry, setAddrPhoneCountry] = useState('PE');
  const [addrPhoneLocal, setAddrPhoneLocal] = useState('');
  const [addrIsDefault, setAddrIsDefault] = useState(false);
  const [addrSaving, setAddrSaving] = useState(false);
  const [addrError, setAddrError] = useState<string | null>(null);

  // Misc UI states
  const [marketingSaving, setMarketingSaving] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSelectTab = (tab: 'orders' | 'profile') => {
    setActiveTab(tab);
    setSelectedOrder(null);
    onTabRouteChange?.(tab);
  };

  const loadAccountData = useCallback(async () => {
    setOrdersLoading(true);
    setAddressesLoading(true);
    const [meRes, ordersRes, addrRes] = await Promise.all([
      fetchCustomerMe(slug),
      listCustomerOrders(slug, 30, 0),
      listCustomerAddresses(slug),
    ]);
    if (meRes.success && meRes.customer) {
      setCustomer(meRes.customer);
    }
    if (ordersRes.success) {
      setOrders(ordersRes.orders);
    }
    if (addrRes.success) {
      setAddresses(addrRes.addresses);
    }
    setOrdersLoading(false);
    setAddressesLoading(false);
  }, [slug]);

  useEffect(() => {
    let active = true;
    (async () => {
      setBootingAuth(true);
      const restored = await refreshCustomerSession(slug);
      if (!active) return;
      setCustomer(restored);
      setBootingAuth(false);
      if (restored) {
        await loadAccountData();
      }
    })();
    return () => {
      active = false;
    };
  }, [slug, loadAccountData]);

  const featuredThumbnail = useMemo(() => {
    const featured = products.find((p) => p.isFeatured && p.images?.[0]);
    if (featured?.images?.[0]) return featured.images[0];
    const firstWithImage = products.find((p) => p.images?.[0]);
    if (firstWithImage?.images?.[0]) return firstWithImage.images[0];
    return store.logoUrl || null;
  }, [products, store.logoUrl]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      if (authMode === 'login') {
        const res = await loginCustomerPassword(slug, {
          identifier: authIdentifier.trim(),
          password: authPassword,
        });
        if (!res.success || !res.customer) {
          setAuthError(res.error || 'Credenciales incorrectas.');
          return;
        }
        setCustomer(res.customer);
        await loadAccountData();
      } else {
        const fullName = joinFullName(authFirstName, authLastName);
        const res = await registerCustomerPassword(slug, {
          identifier: authIdentifier.trim(),
          password: authPassword,
          fullName: fullName || undefined,
        });
        if (!res.success || !res.customer) {
          setAuthError(res.error || 'No se pudo crear tu cuenta.');
          return;
        }
        setCustomer(res.customer);
        await loadAccountData();
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openEditProfileModal = () => {
    if (!customer) return;
    const { firstName, lastName } = splitFullName(customer.fullName);
    setProfileFirstName(firstName);
    setProfileLastName(lastName);
    setProfileEmail(customer.email || '');
    setProfilePhone(customer.phone || '');
    setProfileError(null);
    setEditProfileOpen(true);
  };

  const profileDirty = useMemo(() => {
    if (!customer) return false;
    const orig = splitFullName(customer.fullName);
    return (
      profileFirstName.trim() !== orig.firstName ||
      profileLastName.trim() !== orig.lastName ||
      profileEmail.trim().toLowerCase() !== (customer.email || '').toLowerCase() ||
      profilePhone.trim() !== (customer.phone || '')
    );
  }, [customer, profileFirstName, profileLastName, profileEmail, profilePhone]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer || !profileDirty) return;
    setProfileSaving(true);
    setProfileError(null);
    const fullName = joinFullName(profileFirstName, profileLastName);
    const res = await updateCustomerMe(slug, {
      ...(fullName ? { fullName } : {}),
      ...(profileEmail.trim() ? { email: profileEmail.trim() } : {}),
      phone: profilePhone.trim(),
    });
    setProfileSaving(false);
    if (!res.success || !res.customer) {
      setProfileError(res.error || 'No se pudo actualizar tu perfil.');
      return;
    }
    setCustomer(res.customer);
    setEditProfileOpen(false);
  };

  const openAddressModal = (existing?: CustomerAddressRecord) => {
    setAddrError(null);
    if (existing) {
      setEditingAddressId(existing.id);
      setAddrCountry(existing.country || store.country || 'Perú');
      const { firstName, lastName } = splitFullName(existing.recipientName);
      setAddrFirstName(firstName);
      setAddrLastName(lastName);
      setAddrCompany(existing.label && existing.label !== 'Casa' ? existing.label : '');
      setAddrLine(existing.addressLine || '');
      setAddrRef(existing.reference || '');
      setAddrDistrict(existing.district || '');
      setAddrCity(existing.province || '');
      setAddrRegion(existing.department || (existing.country === 'Perú' ? 'Lima' : ''));
      setAddrPostalCode(existing.postalCode || '');
      const countryOpt = getCountryByDialOrName(existing.country);
      setAddrPhoneCountry(countryOpt.code);
      setAddrPhoneLocal(stripDialFromPhone(existing.phone, countryOpt.dial));
      setAddrIsDefault(Boolean(existing.isDefault));
    } else {
      setEditingAddressId(null);
      const defaultCountry = store.country || 'Perú';
      const countryOpt = getCountryByDialOrName(defaultCountry);
      const { firstName, lastName } = splitFullName(customer?.fullName);
      setAddrCountry(defaultCountry);
      setAddrFirstName(firstName);
      setAddrLastName(lastName);
      setAddrCompany('');
      setAddrLine('');
      setAddrRef('');
      setAddrDistrict('');
      setAddrCity('');
      setAddrRegion(defaultCountry === 'Perú' ? 'Amazonas' : '');
      setAddrPostalCode('');
      setAddrPhoneCountry(countryOpt.code);
      setAddrPhoneLocal(stripDialFromPhone(customer?.phone, countryOpt.dial));
      setAddrIsDefault(addresses.length === 0);
    }
    setAddressModalOpen(true);
  };

  const selectedPhoneCountryObj = useMemo(
    () =>
      STOREFRONT_COUNTRIES.find((c) => c.code === addrPhoneCountry) || STOREFRONT_COUNTRIES[0],
    [addrPhoneCountry]
  );

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrLine.trim() || addrLine.trim().length < 3) {
      setAddrError('Ingresa una dirección válida.');
      return;
    }
    setAddrSaving(true);
    setAddrError(null);
    const payload = {
      label: addrCompany.trim() || 'Casa',
      recipientName: joinFullName(addrFirstName, addrLastName),
      phone: formatPhoneWithDial(addrPhoneLocal, selectedPhoneCountryObj.dial),
      country: addrCountry.trim() || 'Perú',
      department: addrRegion.trim(),
      province: addrCity.trim(),
      district: addrDistrict.trim(),
      addressLine: addrLine.trim(),
      reference: addrRef.trim(),
      postalCode: addrPostalCode.trim(),
      isDefault: addrIsDefault,
    };

    const res = editingAddressId
      ? await updateCustomerAddress(slug, editingAddressId, payload)
      : await createCustomerAddress(slug, payload);

    setAddrSaving(false);
    if (!res.success) {
      setAddrError(res.error || 'No se pudo guardar la dirección.');
      return;
    }
    setAddressModalOpen(false);
    const listRes = await listCustomerAddresses(slug);
    if (listRes.success) setAddresses(listRes.addresses);
  };

  const handleDeleteAddress = async (addressId: string) => {
    const res = await deleteCustomerAddress(slug, addressId);
    if (res.success) {
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
    }
  };

  const handleToggleMarketing = async () => {
    if (!customer || marketingSaving) return;
    const nextVal = !customer.marketingEmailOptIn;
    setCustomer({ ...customer, marketingEmailOptIn: nextVal });
    setMarketingSaving(true);
    const res = await updateCustomerMe(slug, { marketingEmailOptIn: nextVal });
    setMarketingSaving(false);
    if (res.success && res.customer) {
      setCustomer(res.customer);
    } else {
      setCustomer((prev) => (prev ? { ...prev, marketingEmailOptIn: !nextVal } : prev));
    }
  };

  const handleLogout = async () => {
    await logoutCustomer(slug);
    setCustomer(null);
    setOrders([]);
    setAddresses([]);
    setSelectedOrder(null);
  };

  const handleLogoutAll = async () => {
    await logoutCustomerAllDevices(slug);
    setCustomer(null);
    setOrders([]);
    setAddresses([]);
    setSelectedOrder(null);
    setSessionNotice('Se cerró sesión en todos tus dispositivos.');
  };

  const handleOpenOrderDetail = async (order: CustomerOrderRecord) => {
    setSelectedOrder(order);
    const detail = await fetchCustomerOrderDetail(slug, order.id);
    if (detail.success && detail.order) {
      setSelectedOrder(detail.order);
    }
  };

  const initials = useMemo(() => {
    const src = (customer?.fullName || customer?.email || store.businessName || 'C').trim();
    return src.charAt(0).toUpperCase();
  }, [customer, store.businessName]);

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-[1140px] mx-auto px-5 sm:px-8 pt-5 pb-4 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onGoToShop}
          className="text-left text-[19px] sm:text-[21px] font-bold tracking-tight text-slate-900 hover:opacity-80 transition-opacity"
        >
          {store.businessName}
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onGoToShop}
            title="Volver a la tienda"
            className="hidden sm:inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-900 transition-colors px-2.5 py-1.5 rounded-lg"
          >
            <ShoppingBag className="w-4 h-4" />
            Ir a la tienda
          </button>

          <button
            type="button"
            onClick={() => customer && handleSelectTab('profile')}
            aria-label="Perfil de cuenta"
            className="w-9 h-9 rounded-full border-[1.5px] border-[#6366f1]/75 bg-slate-50 flex items-center justify-center text-slate-400 hover:border-[#005bd3] transition-colors overflow-hidden"
          >
            {customer?.avatarUrl ? (
              <img
                src={customer.avatarUrl}
                alt={customer.fullName || 'Avatar'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : customer?.fullName ? (
              <span className="text-xs font-semibold text-slate-700">{initials}</span>
            ) : (
              <User className="w-5 h-5 text-slate-400" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1140px] mx-auto px-5 sm:px-8 pb-12">
        {bootingAuth ? (
          <div className="py-16 flex justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-slate-200 border-t-[#005bd3] animate-spin" />
          </div>
        ) : !customer ? (
          <div className="max-w-md mx-auto mt-6 sm:mt-10 rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,23,42,0.06)] bg-white p-6 sm:p-8">
            <h1 className="text-xl font-bold text-slate-900">
              {authMode === 'login' ? 'Inicia sesión en tu cuenta' : 'Crea tu cuenta de comprador'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {authMode === 'login'
                ? `Consulta tus pedidos y direcciones guardadas en ${store.businessName}.`
                : `Guarda tus direcciones y sigue tus compras en ${store.businessName}.`}
            </p>

            {sessionNotice && (
              <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                {sessionNotice}
              </div>
            )}

            {authError && (
              <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
              {authMode === 'register' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Nombre</label>
                    <input
                      type="text"
                      value={authFirstName}
                      onChange={(e) => setAuthFirstName(e.target.value)}
                      placeholder="Nombre"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Apellido</label>
                    <input
                      type="text"
                      value={authLastName}
                      onChange={(e) => setAuthLastName(e.target.value)}
                      placeholder="Apellido"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/15"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Correo electrónico o WhatsApp
                </label>
                <input
                  type="text"
                  required
                  value={authIdentifier}
                  onChange={(e) => setAuthIdentifier(e.target.value)}
                  placeholder="ejemplo@correo.com o +51999888777"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Contraseña</label>
                <input
                  type="password"
                  required
                  minLength={authMode === 'register' ? 8 : 1}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={authMode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/15"
                />
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {authSubmitting
                  ? 'Procesando...'
                  : authMode === 'login'
                    ? 'Iniciar sesión'
                    : 'Crear cuenta'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-100 text-center text-sm text-slate-500">
              {authMode === 'login' ? (
                <>
                  ¿Primera vez aquí?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthError(null);
                    }}
                    className="text-[#005bd3] font-semibold hover:underline"
                  >
                    Crear cuenta
                  </button>
                </>
              ) : (
                <>
                  ¿Ya tienes cuenta?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError(null);
                    }}
                    className="text-[#005bd3] font-semibold hover:underline"
                  >
                    Iniciar sesión
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-2 md:mt-5 flex flex-col md:flex-row md:items-start gap-6 md:gap-12">
            {/* Mobile Tabs */}
            <nav className="flex items-center gap-6 md:hidden pb-1" aria-label="Secciones de cuenta">
              <button
                type="button"
                onClick={() => handleSelectTab('orders')}
                className={`min-h-11 text-[16px] transition-colors ${
                  activeTab === 'orders'
                    ? 'font-bold text-slate-900'
                    : 'font-normal text-slate-500 hover:text-slate-800'
                }`}
              >
                Pedidos
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                className={`min-h-11 text-[16px] transition-colors ${
                  activeTab === 'profile'
                    ? 'font-bold text-slate-900'
                    : 'font-normal text-slate-500 hover:text-slate-800'
                }`}
              >
                Perfil
              </button>
            </nav>

            {/* Desktop Sidebar */}
            <aside className="hidden md:flex flex-col gap-3 w-44 shrink-0 pt-1" aria-label="Menú de cuenta">
              <button
                type="button"
                onClick={() => handleSelectTab('orders')}
                className={`text-left text-[15px] py-1 transition-colors ${
                  activeTab === 'orders'
                    ? 'font-bold text-slate-900'
                    : 'font-normal text-slate-500 hover:text-slate-900'
                }`}
              >
                Pedidos
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                className={`text-left text-[15px] py-1 transition-colors ${
                  activeTab === 'profile'
                    ? 'font-bold text-slate-900'
                    : 'font-normal text-slate-500 hover:text-slate-900'
                }`}
              >
                Perfil
              </button>
            </aside>

            {/* Active Panel */}
            <section className="flex-1 min-w-0 max-w-[680px]">
              {activeTab === 'orders' && (
                <>
                  {selectedOrder ? (
                    <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.05)] bg-white p-5 sm:p-6">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(null)}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#005bd3] hover:underline mb-4"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Volver a mis pedidos
                      </button>

                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                        <div>
                          <h2 className="text-lg font-bold text-slate-900">
                            Pedido #{selectedOrder.orderNumber || selectedOrder.id.slice(0, 8)}
                          </h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Realizado el {formatShortDate(selectedOrder.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                            (STAGE_LABELS[selectedOrder.workflowStage] || STAGE_LABELS.en_validacion).tone
                          }`}
                        >
                          {(STAGE_LABELS[selectedOrder.workflowStage] || STAGE_LABELS.en_validacion).label}
                        </span>
                      </div>

                      {/* Items */}
                      <div className="mt-4 divide-y divide-slate-100">
                        {selectedOrder.items.map((item) => (
                          <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <Package className="w-5 h-5 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                                <p className="text-xs text-slate-500">Cantidad: {item.quantity}</p>
                              </div>
                            </div>
                            <span className="text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                              {formatStorefrontMoney(
                                item.price * item.quantity,
                                selectedOrder.currency,
                                store.hideDecimals
                              )}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Totals & Shipping */}
                      <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-sm">
                        {selectedOrder.discountAmount > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <span>
                              Descuento {selectedOrder.promotionName ? `(${selectedOrder.promotionName})` : ''}
                            </span>
                            <span className="tabular-nums font-medium">
                              -{formatStorefrontMoney(selectedOrder.discountAmount, selectedOrder.currency, store.hideDecimals)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between text-slate-600">
                          <span>Envío ({selectedOrder.deliveryMethod || 'Estándar'})</span>
                          <span className="tabular-nums font-medium">
                            {selectedOrder.shippingCost <= 0
                              ? 'GRATIS'
                              : formatStorefrontMoney(selectedOrder.shippingCost, selectedOrder.currency, store.hideDecimals)}
                          </span>
                        </div>
                        <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
                          <span>Total</span>
                          <span className="tabular-nums">
                            {formatStorefrontMoney(selectedOrder.amount, selectedOrder.currency, store.hideDecimals)}
                          </span>
                        </div>
                      </div>

                      {(selectedOrder.shippingAddress || selectedOrder.trackingCode || selectedOrder.onlinePayments?.some((p) => p.checkoutUrl && p.status !== 'paid')) && (
                        <div className="mt-5 pt-4 border-t border-slate-100 space-y-3 text-sm">
                          {selectedOrder.shippingAddress && (
                            <div>
                              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                                Dirección de entrega
                              </p>
                              <p className="text-slate-800 mt-0.5">
                                {[
                                  selectedOrder.shippingAddress,
                                  selectedOrder.shippingDistrict,
                                  selectedOrder.shippingCity,
                                  selectedOrder.shippingRegion,
                                ]
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            </div>
                          )}

                          {selectedOrder.trackingCode && (
                            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                              <div>
                                <p className="text-xs text-slate-500">Código de seguimiento</p>
                                <p className="font-semibold text-slate-900">{selectedOrder.trackingCode}</p>
                              </div>
                              {selectedOrder.trackingUrl && (
                                <a
                                  href={selectedOrder.trackingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#005bd3] hover:underline"
                                >
                                  Rastrear <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          )}

                          {selectedOrder.onlinePayments?.find((p) => p.checkoutUrl && p.status !== 'paid') && (
                            <a
                              href={selectedOrder.onlinePayments.find((p) => p.checkoutUrl && p.status !== 'paid')!.checkoutUrl!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full h-11 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                            >
                              Completar pago en línea <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  ) : ordersLoading ? (
                    <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.05)] bg-white p-8 flex justify-center">
                      <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-[#005bd3] animate-spin" />
                    </div>
                  ) : orders.length === 0 ? (
                    /* Empty State matching image_1e2cf563.png */
                    <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_12px_rgba(15,23,42,0.05)] bg-white p-6 sm:p-8">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h1 className="text-[16px] sm:text-[17px] font-semibold text-slate-900">
                            Te damos la bienvenida
                          </h1>
                          <p className="text-[15px] text-slate-500 mt-0.5">
                            ¿Todo listo para comprar?
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onGoToShop}
                          className="shrink-0 px-5 py-2.5 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-[14px] font-semibold transition-colors"
                        >
                          Comprar ahora
                        </button>
                      </div>

                      <div className="mt-8 mb-3 flex items-center justify-center">
                        {featuredThumbnail ? (
                          <img
                            src={featuredThumbnail}
                            alt={store.businessName}
                            referrerPolicy="no-referrer"
                            className="h-28 w-auto max-w-[180px] object-contain"
                          />
                        ) : (
                          <div className="w-24 h-24 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400">
                            <ShoppingBag className="w-10 h-10" />
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orders.map((order) => {
                        const stageInfo =
                          STAGE_LABELS[order.workflowStage] || STAGE_LABELS.en_validacion;
                        const pendingOnlineUrl = order.onlinePayments?.find(
                          (op) => op.checkoutUrl && op.status !== 'paid'
                        )?.checkoutUrl;

                        return (
                          <div
                            key={order.id}
                            className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] bg-white p-5 transition-shadow hover:shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2.5 flex-wrap">
                                  <span className="text-[15px] font-bold text-slate-900">
                                    Pedido #{order.orderNumber || order.id.slice(0, 8)}
                                  </span>
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${stageInfo.tone}`}
                                  >
                                    {stageInfo.label}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-1">
                                  {formatShortDate(order.createdAt)} ·{' '}
                                  {order.deliveryMethod || 'Entrega estándar'}
                                </p>
                              </div>

                              <div className="text-right">
                                <p className="text-[15px] font-bold text-slate-900 tabular-nums">
                                  {formatStorefrontMoney(order.amount, order.currency, store.hideDecimals)}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => void handleOpenOrderDetail(order)}
                                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#005bd3] hover:underline mt-1"
                                >
                                  Ver detalle <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {order.items.length > 0 && (
                              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {order.items.slice(0, 3).map((item) => (
                                    <div
                                      key={item.id}
                                      className="relative w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center"
                                    >
                                      {item.imageUrl ? (
                                        <img
                                          src={item.imageUrl}
                                          alt={item.name}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-contain"
                                        />
                                      ) : (
                                        <Package className="w-4 h-4 text-slate-400" />
                                      )}
                                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-slate-800 text-white text-[10px] font-bold flex items-center justify-center">
                                        {item.quantity}
                                      </span>
                                    </div>
                                  ))}
                                  <span className="text-xs text-slate-600 truncate">
                                    {order.items.length === 1
                                      ? order.items[0].name
                                      : `${order.items[0].name} y ${order.items.length - 1} más`}
                                  </span>
                                </div>

                                {pendingOnlineUrl && (
                                  <a
                                    href={pendingOnlineUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3.5 py-2 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-xs font-semibold transition-colors"
                                  >
                                    Pagar ahora
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'profile' && (
                <div className="space-y-6">
                  {/* Contacto Section */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-[16px] font-semibold text-slate-900">Contacto</h2>
                      <button
                        type="button"
                        onClick={openEditProfileModal}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200/90 bg-white text-[13px] font-semibold text-[#005bd3] hover:bg-slate-50 shadow-2xs transition-colors"
                      >
                        Editar
                      </button>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] bg-white divide-y divide-slate-100">
                      {customer.fullName && (
                        <div className="px-5 py-3.5 flex items-center justify-between gap-4 text-[14px]">
                          <span className="text-slate-500">Nombre</span>
                          <span className="font-medium text-slate-900 text-right">
                            {customer.fullName}
                          </span>
                        </div>
                      )}
                      <div className="px-5 py-3.5 flex items-center justify-between gap-4 text-[14px]">
                        <span className="text-slate-500">Correo electrónico</span>
                        <span className="font-medium text-slate-900 text-right break-all">
                          {customer.email || '—'}
                        </span>
                      </div>
                      {customer.phone && (
                        <div className="px-5 py-3.5 flex items-center justify-between gap-4 text-[14px]">
                          <span className="text-slate-500">Teléfono</span>
                          <span className="font-medium text-slate-900 text-right">
                            {customer.phone}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Direcciones Section */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-[16px] font-semibold text-slate-900">Direcciones</h2>
                      <button
                        type="button"
                        onClick={() => openAddressModal()}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200/90 bg-white text-[13px] font-semibold text-[#005bd3] hover:bg-slate-50 shadow-2xs transition-colors"
                      >
                        Agregar
                      </button>
                    </div>

                    {addressesLoading ? (
                      <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] bg-white p-5 flex justify-center">
                        <div className="w-5 h-5 rounded-full border-2 border-slate-200 border-t-[#005bd3] animate-spin" />
                      </div>
                    ) : addresses.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] bg-white px-5 py-4 flex items-center gap-3.5">
                        <span className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                          <MapPin className="w-5 h-5" />
                        </span>
                        <span className="text-[14px] text-slate-500">
                          No se agregaron direcciones.
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {addresses.map((addr) => (
                          <div
                            key={addr.id}
                            className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] bg-white p-4 flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-1 text-[13.5px] text-slate-600">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900 truncate">
                                  {addr.recipientName || customer.fullName || 'Dirección'}
                                </span>
                                {addr.isDefault && (
                                  <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#f0f7ff] text-[#005bd3] border border-[#005bd3]/25">
                                    Predeterminada
                                  </span>
                                )}
                              </div>
                              {addr.label && addr.label !== 'Casa' && (
                                <p className="text-xs text-slate-500">{addr.label}</p>
                              )}
                              <p className="text-slate-800">{addr.addressLine}</p>
                              {addr.reference && <p className="text-xs">{addr.reference}</p>}
                              <p className="text-xs">
                                {[addr.district, addr.province, addr.department]
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                              <p className="text-xs">
                                {addr.country}
                                {addr.postalCode ? ` · ${addr.postalCode}` : ''}
                              </p>
                              {addr.phone && <p className="text-xs pt-0.5">{addr.phone}</p>}
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => openAddressModal(addr)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#005bd3] hover:bg-slate-50"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAddress(addr.id)}
                                aria-label="Eliminar dirección"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Eliminar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Preferencias de marketing */}
                  <div>
                    <h2 className="text-[16px] font-semibold text-slate-900 mb-3">
                      Preferencias de marketing
                    </h2>

                    <div className="rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] bg-white px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <Mail className="w-4 h-4 text-slate-600 shrink-0" />
                        <span className="text-[14px] font-medium text-slate-900">
                          Correo electrónico
                        </span>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(customer.marketingEmailOptIn)}
                        aria-label="Recibir correos de marketing"
                        disabled={marketingSaving}
                        onClick={() => void handleToggleMarketing()}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                          customer.marketingEmailOptIn
                            ? 'bg-[#005bd3] border-[#005bd3]'
                            : 'bg-slate-100 border-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                            customer.marketingEmailOptIn
                              ? 'translate-x-5.5 bg-white'
                              : 'translate-x-1 bg-[#475569]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Session Buttons */}
                  <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200/90 bg-white text-[14px] font-semibold text-[#005bd3] hover:bg-slate-50 shadow-2xs transition-colors"
                    >
                      Cerrar sesión
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLogoutAll()}
                      className="w-full sm:w-auto text-center sm:text-left py-2 text-[14px] font-medium text-[#005bd3] hover:underline"
                    >
                      Cerrar sesión en todos los dispositivos
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="w-full max-w-[1140px] mx-auto px-5 sm:px-8 pb-6 pt-4 flex justify-center md:justify-start">
        <button
          type="button"
          onClick={() => setTermsOpen(true)}
          className="text-[13px] text-[#005bd3] underline underline-offset-2 hover:opacity-80"
        >
          Términos y políticas
        </button>
      </footer>

      {/* Modal: Editar perfil (matching image_9bfd73e4.png) */}
      {editProfileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sf-edit-profile-title"
          onClick={() => setEditProfileOpen(false)}
        >
          <div
            className="w-full max-w-[540px] rounded-[20px] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 id="sf-edit-profile-title" className="text-[20px] font-bold text-slate-900">
                Editar perfil
              </h2>
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {profileError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {profileError}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <input
                    type="text"
                    value={profileFirstName}
                    onChange={(e) => setProfileFirstName(e.target.value)}
                    placeholder="Nombre"
                    autoFocus
                    className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                  />
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={profileLastName}
                    onChange={(e) => setProfileLastName(e.target.value)}
                    placeholder="Apellido"
                    className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                  />
                </div>
              </div>

              <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5 focus-within:border-[#005bd3] focus-within:ring-2 focus-within:ring-[#005bd3]/20">
                <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  className="w-full bg-transparent text-[15px] text-slate-900 focus:outline-none"
                />
              </div>

              <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5 focus-within:border-[#005bd3] focus-within:ring-2 focus-within:ring-[#005bd3]/20">
                <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                  Teléfono (opcional)
                </label>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="+51999888777"
                  className="w-full bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-5">
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  className="text-[14px] font-medium text-[#005bd3] underline underline-offset-2"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!profileDirty || profileSaving}
                  className={`px-5 py-2.5 rounded-xl text-[14px] font-semibold transition-colors ${
                    profileDirty && !profileSaving
                      ? 'bg-[#005bd3] hover:bg-[#004ab0] text-white'
                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {profileSaving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Agregar / Editar dirección (matching image_27a3112e.png & image_c3c1745a.png) */}
      {addressModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sf-address-modal-title"
          onClick={() => setAddressModalOpen(false)}
        >
          <div
            className="w-full max-w-[600px] rounded-[20px] bg-white shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
              <h2 id="sf-address-modal-title" className="text-[20px] font-bold text-slate-900">
                {editingAddressId ? 'Editar dirección' : 'Agregar dirección'}
              </h2>
              <button
                type="button"
                onClick={() => setAddressModalOpen(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAddress} className="overflow-y-auto px-6 pb-6 space-y-3">
              {addrError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {addrError}
                </div>
              )}

              {/* País o región */}
              <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5 focus-within:border-[#005bd3]">
                <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                  País o región
                </label>
                <div className="relative flex items-center">
                  <select
                    value={addrCountry}
                    onChange={(e) => {
                      const nextCountry = e.target.value;
                      setAddrCountry(nextCountry);
                      const c = getCountryByDialOrName(nextCountry);
                      setAddrPhoneCountry(c.code);
                      if (nextCountry === 'Perú' && !addrRegion) {
                        setAddrRegion('Amazonas');
                      }
                    }}
                    className="w-full appearance-none bg-transparent text-[15px] text-slate-900 pr-6 focus:outline-none"
                  >
                    {STOREFRONT_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-0" />
                </div>
              </div>

              {/* Nombre | Apellido */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={addrFirstName}
                  onChange={(e) => setAddrFirstName(e.target.value)}
                  placeholder="Nombre"
                  autoFocus
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                />
                <input
                  type="text"
                  value={addrLastName}
                  onChange={(e) => setAddrLastName(e.target.value)}
                  placeholder="Apellido"
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                />
              </div>

              {/* Empresa */}
              <input
                type="text"
                value={addrCompany}
                onChange={(e) => setAddrCompany(e.target.value)}
                placeholder="Empresa"
                className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
              />

              {/* Dirección */}
              <input
                type="text"
                required
                value={addrLine}
                onChange={(e) => setAddrLine(e.target.value)}
                placeholder="Dirección"
                className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
              />

              {/* Apartamento, casa, etc. | Distrito */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={addrRef}
                  onChange={(e) => setAddrRef(e.target.value)}
                  placeholder="Apartamento, casa, etc."
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                />
                <input
                  type="text"
                  value={addrDistrict}
                  onChange={(e) => setAddrDistrict(e.target.value)}
                  placeholder="Distrito"
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                />
              </div>

              {/* Ciudad | Región | Código postal */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  placeholder="Ciudad"
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                />

                {addrCountry === 'Perú' ? (
                  <div className="relative rounded-xl border border-slate-300 px-3.5 pt-2 pb-1.5 focus-within:border-[#005bd3]">
                    <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                      Región
                    </label>
                    <div className="relative flex items-center">
                      <select
                        value={addrRegion}
                        onChange={(e) => setAddrRegion(e.target.value)}
                        className="w-full appearance-none bg-transparent text-[14.5px] text-slate-900 pr-5 focus:outline-none"
                      >
                        {PERU_REGIONS.map((reg) => (
                          <option key={reg} value={reg}>
                            {reg}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-0" />
                    </div>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={addrRegion}
                    onChange={(e) => setAddrRegion(e.target.value)}
                    placeholder="Región / Estado"
                    className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                  />
                )}

                <input
                  type="text"
                  value={addrPostalCode}
                  onChange={(e) => setAddrPostalCode(e.target.value)}
                  placeholder="Código postal"
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005bd3] focus:ring-2 focus:ring-[#005bd3]/20"
                />
              </div>

              {/* Teléfono with dial prefix & country flag selector */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-300 px-3.5 py-2 focus-within:border-[#005bd3] focus-within:ring-2 focus-within:ring-[#005bd3]/20">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-slate-500 leading-none mb-0.5">
                    Teléfono
                  </label>
                  <div className="flex items-center gap-1.5 text-[15px] text-slate-900">
                    <span className="font-medium text-slate-700 shrink-0">
                      {selectedPhoneCountryObj.dial}
                    </span>
                    <input
                      type="tel"
                      value={addrPhoneLocal}
                      onChange={(e) => setAddrPhoneLocal(e.target.value)}
                      placeholder="999 888 777"
                      className="w-full bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="relative pl-3 border-l border-slate-200 flex items-center gap-1 shrink-0">
                  <CountryFlagBadge code={selectedPhoneCountryObj.code} />
                  <select
                    aria-label="Código de país"
                    value={addrPhoneCountry}
                    onChange={(e) => setAddrPhoneCountry(e.target.value)}
                    className="appearance-none bg-transparent pr-4 pl-1 py-1 text-xs font-medium text-slate-600 focus:outline-none cursor-pointer"
                  >
                    {STOREFRONT_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-0" />
                </div>
              </div>

              {/* Predeterminada */}
              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={addrIsDefault}
                  onClick={() => setAddrIsDefault((v) => !v)}
                  className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                    addrIsDefault
                      ? 'bg-[#005bd3] border-[#005bd3] text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {addrIsDefault && <Check className="w-3.5 h-3.5" />}
                </button>
                <span className="text-[14px] text-slate-800">
                  Esta es mi dirección predeterminada.
                </span>
              </label>

              {/* Footer Actions */}
              <div className="pt-3 flex items-center justify-end gap-5">
                <button
                  type="button"
                  onClick={() => setAddressModalOpen(false)}
                  className="text-[14px] font-medium text-[#005bd3] underline underline-offset-2"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={addrSaving || addrLine.trim().length < 3}
                  className={`px-5 py-2.5 rounded-xl text-[14px] font-semibold transition-colors ${
                    addrLine.trim().length >= 3 && !addrSaving
                      ? 'bg-[#005bd3] hover:bg-[#004ab0] text-white'
                      : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {addrSaving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StorefrontTermsModal open={termsOpen} onClose={() => setTermsOpen(false)} store={store} />
    </div>
  );
};
