import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoAddOutline,
  IoCardOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoCubeOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoKeyOutline,
  IoNotificationsOutline,
  IoOpenOutline,
  IoPeopleOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoStorefrontOutline,
  IoTrashOutline,
  IoVolumeHighOutline,
} from '../../components/Icons';
import { StoreSettings } from '../../types';
import { notifyAction } from '../../components/ActionToast';
import { supabase } from '../../utils/supabase';
import { playNotificationSound } from '../../utils/notificationSound';
import {
  PUSH_STATE_CHANGED_EVENT,
  disableStorePushNotifications,
  enableStorePushNotifications,
  getBrowserNotificationPermission,
  getPushStatusSnapshot,
  isPushNotificationSupported,
  sendTestPushNotification,
  showOrderNotificationViaSW,
} from '../../services/pushNotificationService';
import {
  BusinessApiKeyItem,
  BusinessBillingCard,
  BusinessWorkspaceConfig,
  loadWorkspaceConfig,
  saveWorkspaceConfigSection,
} from '../../services/workspaceConfigService';

import { isPlainLeftClick, pathFromState } from '../../routing/dashboardRoutes';

export type BusinessConfigTabId =
  | 'cuenta'
  | 'miembros'
  | 'modulos'
  | 'maya'
  | 'notificaciones'
  | 'metodos_pago'
  | 'api_keys';

interface BusinessConfigViewProps {
  settings: StoreSettings;
  businessName: string;
  setBusinessName: (v: string) => void;
  country: string;
  setCountry: (v: string) => void;
  currency: string;
  setCurrency: (v: string) => void;
  email: string;
  isAccountDisabled: boolean;
  onOpenEmailModal: () => void;
  onToggleDisableModal: () => void;
  onSaveBusinessBasics: () => Promise<boolean> | void;
  onLogoutEverywhere?: () => Promise<void> | void;
  initialTab?: BusinessConfigTabId;
  activeTab?: BusinessConfigTabId;
  onTabChange?: (tab: BusinessConfigTabId) => void;
}

const COUNTRY_OPTIONS = ['Perú', 'México', 'Colombia', 'Chile', 'Ecuador', 'Argentina', 'España'];
const CURRENCY_OPTIONS = [
  'PEN - Sol Peruano',
  'USD - Dólar Estadounidense',
  'MXN - Peso Mexicano',
  'COP - Peso Colombiano',
  'CLP - Peso Chileno',
];

export const BusinessConfigView: React.FC<BusinessConfigViewProps> = ({
  settings,
  businessName,
  setBusinessName,
  country,
  setCountry,
  currency,
  setCurrency,
  email,
  isAccountDisabled,
  onOpenEmailModal,
  onToggleDisableModal,
  onSaveBusinessBasics,
  onLogoutEverywhere,
  initialTab = 'cuenta',
  activeTab: controlledActiveTab,
  onTabChange,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState<BusinessConfigTabId>(
    controlledActiveTab ?? initialTab
  );
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (next: BusinessConfigTabId) => {
    setInternalActiveTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    setInternalActiveTab(controlledActiveTab ?? initialTab);
  }, [controlledActiveTab, initialTab]);

  const [wsBundle, setWsBundle] = useState(() =>
    loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber || settings.personalPhone,
      country: settings.country,
    })
  );

  const reloadBiz = () =>
    loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber || settings.personalPhone,
      country: settings.country,
    });

  useEffect(() => {
    setWsBundle(reloadBiz());
    const onWsChanged = (e: Event) => {
      const section = (e as CustomEvent)?.detail?.section;
      if (section === 'workspaceHydration' || section === 'serverHydration') {
        setWsBundle(reloadBiz());
      }
    };
    window.addEventListener('lidini:workspace-cfg-changed', onWsChanged);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', onWsChanged);
  }, [settings.username, settings.businessName, settings.email]);

  const biz: BusinessWorkspaceConfig = wsBundle.business;

  const updateBusiness = (next: Partial<BusinessWorkspaceConfig>) => {
    const merged: BusinessWorkspaceConfig = { ...biz, ...next };
    setWsBundle((prev) => ({ ...prev, business: merged }));
    saveWorkspaceConfigSection(settings.username, 'business', merged);
  };

  // Modals states
  const [deleteBusinessModalOpen, setDeleteBusinessModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [logoutEverywhereModalOpen, setLogoutEverywhereModalOpen] = useState(false);

  const [pushSupported] = useState<boolean>(() => isPushNotificationSupported());
  const [pushPermission, setPushPermission] = useState(() => getBrowserNotificationPermission());
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [pushTestBusy, setPushTestBusy] = useState<boolean>(false);

  useEffect(() => {
    const syncPush = async () => {
      const snap = await getPushStatusSnapshot(settings.id);
      setPushPermission(snap.permission);
      setPushSubscribed(snap.subscribed);
    };
    void syncPush();
    window.addEventListener(PUSH_STATE_CHANGED_EVENT, syncPush);
    return () => window.removeEventListener(PUSH_STATE_CHANGED_EVENT, syncPush);
  }, [settings.id]);

  // Members tab
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'Admin' | 'Usuario'>('Admin');
  const [roleHelpOpen, setRoleHelpOpen] = useState(false);

  // Modules tab
  const [moduleGuideModal, setModuleGuideModal] = useState<'mayoristas' | 'asesores' | null>(null);

  // Maya numbers tab
  const [addMayaModalOpen, setAddMayaModalOpen] = useState(false);
  const [newMayaLabel, setNewMayaLabel] = useState('');
  const [newMayaPhone, setNewMayaPhone] = useState('');
  const [newMayaPerms, setNewMayaPerms] = useState<'Completo' | 'Solo consultas'>('Completo');

  // Notifications tab
  const [newRecipientInput, setNewRecipientInput] = useState('');

  // Billing cards tab
  const [addCardModalOpen, setAddCardModalOpen] = useState(false);
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');

  // API keys tab
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScope, setNewKeyScope] = useState<BusinessApiKeyItem['scope']>('Lectura y escritura');
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [sessionPlaintextKeys, setSessionPlaintextKeys] = useState<Record<string, string>>({});
  const [apiDocsModalOpen, setApiDocsModalOpen] = useState(false);

  const tabs: Array<{ id: BusinessConfigTabId; label: string }> = [
    { id: 'cuenta', label: 'Cuenta' },
    { id: 'miembros', label: 'Gestión de miembros' },
    { id: 'modulos', label: 'Módulos' },
    { id: 'maya', label: 'Maya' },
    { id: 'notificaciones', label: 'Notificaciones' },
    { id: 'metodos_pago', label: 'Métodos de pago' },
    { id: 'api_keys', label: 'Claves API' },
  ];

  const handleToggleSound = () => {
    const next = !biz.notifications.soundEnabled;
    updateBusiness({
      notifications: { ...biz.notifications, soundEnabled: next },
    });
    try {
      localStorage.setItem('lidini_notif_sound', String(next));
      window.dispatchEvent(new CustomEvent('lidini:notif-sound-changed', { detail: { enabled: next } }));
    } catch {
      // ignore
    }
    if (next) {
      playNotificationSound('order', true);
    }
  };

  const handleInviteMember = () => {
    const clean = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      notifyAction('Ingresa un correo electrónico válido.', 'error');
      return;
    }
    if (
      biz.members.some((m) => m.email.toLowerCase() === clean) ||
      biz.pendingInvites.some((p) => p.email.toLowerCase() === clean)
    ) {
      notifyAction('Este correo ya pertenece al equipo o tiene una invitación pendiente.', 'info');
      return;
    }
    const nextInvites = [
      {
        id: `inv-${Date.now()}`,
        email: clean,
        role: inviteRole,
        sentAt: new Date().toLocaleDateString('es-PE'),
      },
      ...biz.pendingInvites,
    ];
    updateBusiness({ pendingInvites: nextInvites });
    setInviteEmail('');
    notifyAction(`Invitación enviada a ${clean}`, 'success');
  };

  const handleAddMayaNumber = () => {
    const cleanPhone = newMayaPhone.trim();
    if (!cleanPhone) {
      notifyAction('Ingresa el número de WhatsApp.', 'error');
      return;
    }
    updateBusiness({
      mayaNumbers: [
        ...biz.mayaNumbers,
        {
          id: `maya-${Date.now()}`,
          label: newMayaLabel.trim() || 'Administrador',
          phone: cleanPhone,
          permissions: newMayaPerms,
          active: true,
        },
      ],
    });
    setNewMayaLabel('');
    setNewMayaPhone('');
    setAddMayaModalOpen(false);
    notifyAction('Número autorizado para Maya guardado', 'success');
  };

  const handleAddCard = () => {
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 12 || !cardExpiry.trim() || !cardHolder.trim()) {
      notifyAction('Completa los datos de la tarjeta.', 'error');
      return;
    }
    const brand: BusinessBillingCard['brand'] = digits.startsWith('5')
      ? 'Mastercard'
      : digits.startsWith('3')
      ? 'Amex'
      : 'Visa';
    const nextCard: BusinessBillingCard = {
      id: `card-${Date.now()}`,
      brand,
      last4: digits.slice(-4),
      expiry: cardExpiry.trim(),
      holderName: cardHolder.trim(),
      isDefault: biz.billingCards.length === 0,
    };
    updateBusiness({ billingCards: [...biz.billingCards, nextCard] });
    setCardHolder('');
    setCardNumber('');
    setCardExpiry('');
    setAddCardModalOpen(false);
    notifyAction('Tarjeta guardada correctamente', 'success');
  };

  const handleCreateApiKey = () => {
    const name = newKeyName.trim() || 'Integración principal';
    const rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
    const full = `ldn_live_${rand}`;
    const maskedPreview = `${full.slice(0, 12)}...${full.slice(-4)}`;
    const newId = `key-${Date.now()}`;
    const item: BusinessApiKeyItem = {
      id: newId,
      name,
      prefix: full.slice(0, 12),
      secretPreview: maskedPreview,
      rawKey: full,
      scope: newKeyScope,
      createdAt: new Date().toLocaleDateString('es-PE'),
      lastUsedAt: 'Sin uso aún',
      active: true,
    };
    setSessionPlaintextKeys((prev) => ({ ...prev, [newId]: full }));
    updateBusiness({ apiKeys: [item, ...biz.apiKeys] });
    setRevealedKeyIds((prev) => ({ ...prev, [newId]: true }));
    setNewKeyName('');
    setCreateKeyModalOpen(false);
    notifyAction('Clave API creada. Guárdala ahora, no se volverá a mostrar completa.', 'success');
  };

  return (
    <div className="w-full max-w-[960px] mx-auto px-3.5 sm:px-6 pt-3 pb-14 space-y-5">
      <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-slate-900">
        Configuración de tu negocio
      </h1>

      {/* 7-Tab Horizontal Strip */}
      <div className="bg-slate-100/90 border border-slate-200/70 rounded-2xl p-1 flex items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const href = pathFromState({
            tab: 'configuracion',
            subtab: tab.id === 'api_keys' ? 'cuenta-api-keys' : 'cuenta',
            businessConfigTab: tab.id,
          });
          return (
            <a
              key={tab.id}
              href={href}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                setActiveTab(tab.id);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-[13px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </a>
          );
        })}
      </div>

      {/* TAB 1: Cuenta */}
      {activeTab === 'cuenta' && (
        <div className="space-y-5 animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4">
            <h2 className="text-[16px] font-bold text-slate-900">Mi negocio</h2>

            <div>
              <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                Nombre de tu negocio
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#164e43] outline-none text-[13.5px] text-slate-900"
              />
              <p className="text-[11.5px] text-slate-400 mt-1.5">
                Este nombre aparece en tus comprobantes de pedido y etiquetas de envío. El nombre que ven tus clientes en WhatsApp se gestiona con Meta.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">País</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#164e43] outline-none text-[13px] text-slate-800"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">Moneda</label>
                <select
                  value={
                    CURRENCY_OPTIONS.find((opt) =>
                      opt.startsWith(String(currency || 'PEN').toUpperCase())
                    ) || biz.currency
                  }
                  onChange={(e) => {
                    const selected = e.target.value;
                    const code = selected.split(' - ')[0].trim().toUpperCase();
                    if (code) setCurrency(code);
                    updateBusiness({ currency: selected });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#164e43] outline-none text-[13px] text-slate-800"
                >
                  {CURRENCY_OPTIONS.map((curr) => (
                    <option key={curr} value={curr}>
                      {curr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-1 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                  Correo electrónico de acceso
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={email}
                    readOnly
                    className="flex-1 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-[13px] text-slate-700 outline-none"
                  />
                  <button
                    type="button"
                    onClick={onOpenEmailModal}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-semibold text-slate-800 cursor-pointer"
                  >
                    Modificar
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onSaveBusinessBasics()}
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer transition-colors"
              >
                Guardar cambios
              </button>
            </div>
          </div>

          {/* Zona de peligro */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-bold text-slate-900">Zona de peligro</h3>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                {isAccountDisabled
                  ? 'Tu tienda web se encuentra pausada y no es visible para tus clientes.'
                  : 'Pausa temporalmente tu catálogo público o solicita la baja permanente.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onToggleDisableModal}
                className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
              >
                {isAccountDisabled ? 'Habilitar tienda web' : 'Pausar tienda web'}
              </button>
              <button
                type="button"
                onClick={() => setDeleteBusinessModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Eliminar negocio
              </button>
            </div>
          </div>

          {/* Sesiones de tu cuenta */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-3">
            <div>
              <h3 className="text-[15px] font-bold text-slate-900">Sesiones de tu cuenta</h3>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                Cierra las sesiones de tu cuenta en todos tus dispositivos y negocios.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLogoutEverywhereModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[12.5px] font-semibold cursor-pointer transition-colors"
            >
              Cerrar sesión en todos los dispositivos
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Gestión de miembros */}
      {activeTab === 'miembros' && (
        <div className="space-y-4 animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-3">
            <h2 className="text-[15px] font-bold text-slate-900">Invita a tu equipo</h2>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="email"
                value={inviteEmail}
                data-dirty-ignore
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="nuevousuario@email.com"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#164e43] outline-none text-[13px]"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'Admin' | 'Usuario')}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-800"
              >
                <option value="Admin">Admin</option>
                <option value="Usuario">Usuario</option>
              </select>
              <button
                type="button"
                onClick={handleInviteMember}
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
              >
                Invitar
              </button>
            </div>
            <p className="text-[12px] text-slate-400">
              Puedes invitar a {Math.max(0, 15 - biz.members.length - biz.pendingInvites.length)} personas más. Tu plan permite 15 en total.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[15.5px] font-bold text-slate-900">Usuarios</h2>
                <p className="text-[12px] text-slate-500 mt-0.5">
                  {biz.members.length} de 15 usuarios de tu plan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleHelpOpen(true)}
                className="text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                ¿Qué puede hacer cada rol?
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {biz.members.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#164e43] text-white font-bold flex items-center justify-center shrink-0">
                      {(m.name || 'A')[0].toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13.5px] font-bold text-slate-900 truncate">{m.name}</span>
                        {m.isOwner && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                            Tú
                          </span>
                        )}
                      </div>
                      {m.phone && <p className="text-[11.5px] text-slate-500">{m.phone}</p>}
                      <p className="text-[11.5px] text-slate-400 truncate">{m.email}</p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[12px] font-semibold">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-3">
            <h2 className="text-[15.5px] font-bold text-slate-900">Invitaciones pendientes</h2>
            {biz.pendingInvites.length === 0 ? (
              <p className="text-[12.5px] text-slate-500">
                Cuando invites a alguien, aparecerá aquí hasta que acepte o elimines la invitación.
              </p>
            ) : (
              <div className="space-y-2">
                {biz.pendingInvites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/70"
                  >
                    <div>
                      <p className="text-[13px] font-semibold text-slate-900">{inv.email}</p>
                      <p className="text-[11px] text-slate-500">
                        Rol: {inv.role} · Enviada el {inv.sentAt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateBusiness({
                          pendingInvites: biz.pendingInvites.filter((i) => i.id !== inv.id),
                        })
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Módulos */}
      {activeTab === 'modulos' && (
        <div className="space-y-4 animate-fade-in">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900">Módulos de tu comercio</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Activa las herramientas que necesitas para vender.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100">
            <div className="p-5 sm:p-6 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <IoCubeOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-[14.5px] font-bold text-slate-900">Mayoristas</h3>
                  <p className="text-[12.5px] text-slate-500">
                    Define precios por cantidad y pedidos mínimos.
                  </p>
                  <button
                    type="button"
                    onClick={() => setModuleGuideModal('mayoristas')}
                    className="text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Ver cómo funciona
                  </button>
                  <p className="text-[11.5px] text-slate-400 pt-1">
                    Al desactivar, tus productos conservan los precios ya configurados.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[12px] text-slate-500">
                  {biz.modules.mayoristas ? 'Activo' : 'Inactivo'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateBusiness({
                      modules: { ...biz.modules, mayoristas: !biz.modules.mayoristas },
                    });
                    notifyAction('Módulo Mayoristas actualizado', 'success');
                  }}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                    biz.modules.mayoristas ? 'bg-[#164e43]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      biz.modules.mayoristas ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <IoPeopleOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-[14.5px] font-bold text-slate-900">Asesores</h3>
                  <p className="text-[12.5px] text-slate-500">
                    Organiza equipos para atender tus conversaciones.
                  </p>
                  <button
                    type="button"
                    onClick={() => setModuleGuideModal('asesores')}
                    className="text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Ver cómo funciona
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[12px] text-slate-500">
                  {biz.modules.asesores ? 'Activo' : 'Inactivo'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateBusiness({
                      modules: { ...biz.modules, asesores: !biz.modules.asesores },
                    });
                    notifyAction('Módulo Asesores actualizado', 'success');
                  }}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                    biz.modules.asesores ? 'bg-[#164e43]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      biz.modules.asesores ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          <p className="text-[12px] text-slate-400 flex items-center gap-1.5">
            <IoStorefrontOutline className="w-3.5 h-3.5" />
            <span>Los cambios se aplican a todo tu comercio.</span>
          </p>
        </div>
      )}

      {/* TAB 4: Maya */}
      {activeTab === 'maya' && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-bold text-slate-900">Números con acceso a Maya</h2>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                Desde estos números de WhatsApp se puede configurar y administrar tu negocio a través de Maya.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddMayaModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer transition-colors"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Añadir número</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {biz.mayaNumbers.length === 0 ? (
              <p className="text-[13px] text-slate-500 py-4 text-center">
                No hay números autorizados todavía. Añade uno para administrar tu tienda desde WhatsApp.
              </p>
            ) : (
              biz.mayaNumbers.map((num) => (
                <div
                  key={num.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200/75"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                      <IoPhonePortraitOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-[13.5px] font-semibold text-slate-900 tabular-nums">{num.phone}</p>
                      <p className="text-[11.5px] text-slate-500">
                        {num.label} · Acceso {num.permissions.toLowerCase()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      updateBusiness({
                        mayaNumbers: biz.mayaNumbers.filter((n) => n.id !== num.id),
                      });
                      notifyAction('Número eliminado', 'info');
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <IoTrashOutline className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Notificaciones */}
      {activeTab === 'notificaciones' && (
        <div className="space-y-4 animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4">
            <h2 className="text-[16px] font-bold text-slate-900">Alertas de sonido y navegador</h2>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <IoVolumeHighOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[13.5px] font-semibold text-slate-900">
                    Sonido de nuevos pedidos y mensajes
                  </p>
                  <p className="text-[12px] text-slate-500">
                    Reproduce un aviso sonoro cuando ingrese un nuevo pedido o conversación.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => playNotificationSound('order', true)}
                  className="px-3 py-1 rounded-lg border border-slate-200 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Probar
                </button>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                    biz.notifications.soundEnabled ? 'bg-[#164e43]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      biz.notifications.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <IoNotificationsOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[13.5px] font-semibold text-slate-900">
                    Notificaciones push de nuevos pedidos
                  </p>
                  <p className="text-[12px] text-slate-500">
                    Recibe alertas en tiempo real en este dispositivo incluso con el navegador en segundo plano.
                  </p>
                  {pushPermission === 'denied' && (
                    <p className="text-[11.5px] font-medium text-amber-600 mt-1">
                      Permiso bloqueado en tu navegador. Habilítalo desde el candado de la barra de direcciones.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {pushSupported && pushPermission === 'granted' && pushSubscribed && (
                  <button
                    type="button"
                    disabled={pushTestBusy}
                    onClick={async () => {
                      if (!settings.id || pushTestBusy) return;
                      setPushTestBusy(true);
                      try {
                        const res = await sendTestPushNotification(settings.id, true);
                        if (res.sent > 0) {
                          notifyAction('Notificación push de prueba enviada', 'success');
                        } else {
                          await showOrderNotificationViaSW({
                            title: `Prueba de alertas · ${settings.businessName || 'Lidini'}`,
                            body: 'Las alertas push para nuevos pedidos están activas.',
                            tag: `lidini-push-test-${settings.id}`,
                            url: pathFromState({ tab: 'inicio', subtab: 'pedidos' }),
                          });
                          notifyAction('Aviso de prueba emitido mediante Service Worker', 'info');
                        }
                      } catch (err: any) {
                        notifyAction(err?.message || 'Error al probar notificaciones push', 'error');
                      } finally {
                        setPushTestBusy(false);
                      }
                    }}
                    className="px-3 py-1 rounded-lg border border-slate-200 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    {pushTestBusy ? 'Enviando...' : 'Probar'}
                  </button>
                )}
                {!pushSupported || pushPermission === 'unsupported' ? (
                  <span className="text-[12px] font-medium text-slate-400">No compatible</span>
                ) : (
                  <button
                    type="button"
                    disabled={pushBusy || pushPermission === 'denied'}
                    onClick={async () => {
                      if (!settings.id || pushBusy) return;
                      setPushBusy(true);
                      try {
                        if (pushPermission === 'granted' && pushSubscribed) {
                          await disableStorePushNotifications(settings.id);
                          setPushSubscribed(false);
                          notifyAction('Notificaciones push desactivadas', 'info');
                        } else {
                          const snap = await enableStorePushNotifications(settings.id);
                          setPushPermission(snap.permission);
                          setPushSubscribed(snap.subscribed);
                          if (snap.permission === 'granted' && snap.subscribed) {
                            notifyAction('Notificaciones push activadas para nuevos pedidos', 'success');
                          } else if (snap.permission === 'denied') {
                            notifyAction('Permiso bloqueado en el navegador', 'error');
                          }
                        }
                      } catch (err: any) {
                        notifyAction(err?.message || 'No se pudo actualizar la suscripción push', 'error');
                      } finally {
                        setPushBusy(false);
                      }
                    }}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer disabled:opacity-50 ${
                      pushPermission === 'granted' && pushSubscribed ? 'bg-[#164e43]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        pushPermission === 'granted' && pushSubscribed ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4">
            <h2 className="text-[16px] font-bold text-slate-900">Notificaciones por correo</h2>

            {[
              {
                key: 'emailNewOrder' as const,
                title: 'Nuevo pedido confirmado',
                desc: 'Recibe un correo inmediato cada vez que un cliente complete un pedido.',
              },
              {
                key: 'emailLowStock' as const,
                title: 'Alertas de stock bajo',
                desc: 'Te avisamos cuando un producto o variante quede con pocas unidades.',
              },
              {
                key: 'emailDailySummary' as const,
                title: 'Resumen diario de ventas',
                desc: 'Reporte automático al cierre del día con monto vendido y pedidos pendientes.',
              },
            ].map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-4 py-1">
                <div>
                  <p className="text-[13.5px] font-semibold text-slate-900">{row.title}</p>
                  <p className="text-[12px] text-slate-500">{row.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateBusiness({
                      notifications: {
                        ...biz.notifications,
                        [row.key]: !biz.notifications[row.key],
                      },
                    })
                  }
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    biz.notifications[row.key] ? 'bg-[#164e43]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      biz.notifications[row.key] ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ))}

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <label className="block text-[12.5px] font-semibold text-slate-800">
                Correos destinatarios
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={newRecipientInput}
                  onChange={(e) => setNewRecipientInput(e.target.value)}
                  placeholder="alertas@tudominio.com"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newRecipientInput.trim().toLowerCase();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
                      notifyAction('Correo inválido', 'error');
                      return;
                    }
                    if (!biz.notifications.recipientEmails.includes(clean)) {
                      updateBusiness({
                        notifications: {
                          ...biz.notifications,
                          recipientEmails: [...biz.notifications.recipientEmails, clean],
                        },
                      });
                    }
                    setNewRecipientInput('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Agregar
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {biz.notifications.recipientEmails.map((rec) => (
                  <span
                    key={rec}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] text-[12px] font-medium"
                  >
                    <span>{rec}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateBusiness({
                          notifications: {
                            ...biz.notifications,
                            recipientEmails: biz.notifications.recipientEmails.filter((r) => r !== rec),
                          },
                        })
                      }
                      className="hover:text-rose-600 cursor-pointer"
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Métodos de pago (facturación SaaS) */}
      {activeTab === 'metodos_pago' && (
        <div className="space-y-4 animate-fade-in">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900">Métodos de pago</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Administra las tarjetas con las que te cobramos el plan y las recargas de saldo.
            </p>
          </div>

          {biz.billingCards.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1.5">
              <IoCardOutline className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-[13.5px] font-bold text-slate-900">
                No tienes ninguna tarjeta guardada
              </p>
              <p className="text-[12.5px] text-slate-500">
                Agrega una para pagar tu plan y recargar saldo sin salir de aquí.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {biz.billingCards.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center">
                      <IoCardOutline className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[13.5px] font-bold text-slate-900">
                        {c.brand} •••• {c.last4}
                      </p>
                      <p className="text-[11.5px] text-slate-500">
                        {c.holderName} · Vence {c.expiry}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.isDefault && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                        Principal
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updateBusiness({
                          billingCards: biz.billingCards.filter((x) => x.id !== c.id),
                        })
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setAddCardModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer transition-colors"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar tarjeta</span>
            </button>
            <button
              type="button"
              onClick={() => notifyAction('Historial de facturas disponible en Planes y precios', 'info')}
              className="text-[13px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer px-2"
            >
              Ver historial de facturación
            </button>
          </div>
        </div>
      )}

      {/* TAB 7: Claves API */}
      {activeTab === 'api_keys' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => notifyAction('Lista de claves actualizada', 'info')}
              className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
              aria-label="Actualizar"
            >
              <IoRefreshOutline className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCreateKeyModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Crear API Key</span>
            </button>
          </div>

          {biz.apiKeys.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/85 p-10 text-center text-[13px] text-slate-500">
              Aún no tienes API Keys. Crea una para comenzar.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100">
              {biz.apiKeys.map((k) => {
                const revealed = Boolean(revealedKeyIds[k.id]);
                return (
                  <div key={k.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <IoKeyOutline className="w-4 h-4 text-[#164e43]" />
                        <span className="text-[14px] font-bold text-slate-900">{k.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[10.5px] font-semibold">
                          {k.scope}
                        </span>
                      </div>
                      <p className="text-[12px] font-mono text-slate-600 break-all">
                        {revealed
                          ? sessionPlaintextKeys[k.id] || k.secretPreview
                          : `${k.prefix}••••••••••••••••`}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Creada: {k.createdAt} · Último uso: {k.lastUsedAt}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedKeyIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                        }
                        className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title={revealed ? 'Ocultar' : 'Mostrar'}
                      >
                        {revealed ? <IoEyeOffOutline className="w-4 h-4" /> : <IoEyeOutline className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const toCopy = sessionPlaintextKeys[k.id] || k.secretPreview;
                          navigator.clipboard?.writeText(toCopy);
                          notifyAction(
                            sessionPlaintextKeys[k.id] ? 'API Key copiada' : 'Vista previa copiada',
                            'success'
                          );
                        }}
                        className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title="Copiar"
                      >
                        <IoCopyOutline className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateBusiness({ apiKeys: biz.apiKeys.filter((x) => x.id !== k.id) });
                          notifyAction('API Key revocada', 'info');
                        }}
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Revocar"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Documentación de la API */}
          <div className="rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] p-5 space-y-2">
            <h3 className="text-[14.5px] font-bold text-[#164e43]">Documentación de la API</h3>
            <p className="text-[12.5px] text-[#164e43]/90">
              Consulta la documentación completa para integrar la API de LIDINI.
            </p>
            <button
              type="button"
              onClick={() => setApiDocsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white border border-[#bbf7d0] text-[#164e43] text-[12px] font-semibold cursor-pointer hover:bg-emerald-50"
            >
              <span>Ver documentación</span>
              <IoOpenOutline className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {deleteBusinessModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <h3 className="text-[17px] font-bold text-slate-900">Eliminar negocio</h3>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Esta acción desactivará permanentemente tu catálogo público y suspenderá tus integraciones. Escribe <strong className="text-slate-900">ELIMINAR</strong> para confirmar.
              </p>
              <input
                type="text"
                value={deleteConfirmText}
                data-dirty-ignore
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="ELIMINAR"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 outline-none text-[13px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteBusinessModalOpen(false);
                    setDeleteConfirmText('');
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'}
                  onClick={() => {
                    setDeleteBusinessModalOpen(false);
                    setDeleteConfirmText('');
                    onToggleDisableModal();
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Continuar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {logoutEverywhereModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <h3 className="text-[17px] font-bold text-slate-900">
                Cerrar sesión en todos los dispositivos
              </h3>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Se revocarán todas las sesiones activas de tu cuenta en navegadores y móviles. Tendrás que volver a iniciar sesión.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogoutEverywhereModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setLogoutEverywhereModalOpen(false);
                    await supabase.auth.signOut({ scope: 'global' }).catch(() => {});
                    await onLogoutEverywhere?.();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Cerrar sesiones
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {roleHelpOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">¿Qué puede hacer cada rol?</h3>
                <button
                  type="button"
                  onClick={() => setRoleHelpOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3 text-[12.5px] text-slate-600">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <p className="font-bold text-slate-900">Admin</p>
                  <p className="mt-0.5">
                    Acceso completo a productos, pedidos, métricas, vendedor IA, miembros y facturación.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <p className="font-bold text-slate-900">Usuario</p>
                  <p className="mt-0.5">
                    Puede atender conversaciones en vivo, validar pagos y gestionar pedidos asignados sin cambiar ajustes sensibles.
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {moduleGuideModal &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">
                  {moduleGuideModal === 'mayoristas' ? 'Módulo Mayoristas' : 'Módulo Asesores'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModuleGuideModal(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                {moduleGuideModal === 'mayoristas'
                  ? 'Activa escalas de precio por volumen y pedidos mínimos para clientes B2B o distribuidores directamente en tu catálogo.'
                  : 'Permite asignar conversaciones entrantes a asesores específicos de tu equipo con alertas individuales.'}
              </p>
            </div>
          </div>,
          document.body
        )}

      {addMayaModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Añadir número para Maya</h3>
                <button
                  type="button"
                  onClick={() => setAddMayaModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  type="text"
                  value={newMayaLabel}
                  onChange={(e) => setNewMayaLabel(e.target.value)}
                  placeholder="Nombre o alias (Ej: Socio)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
                <input
                  type="text"
                  value={newMayaPhone}
                  onChange={(e) => setNewMayaPhone(e.target.value)}
                  placeholder="+51 999 888 777"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
                <select
                  value={newMayaPerms}
                  onChange={(e) => setNewMayaPerms(e.target.value as 'Completo' | 'Solo consultas')}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                >
                  <option value="Completo">Acceso completo</option>
                  <option value="Solo consultas">Solo consultas</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddMayaModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleAddMayaNumber}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Guardar número
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {addCardModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Agregar tarjeta</h3>
                <button
                  type="button"
                  onClick={() => setAddCardModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  type="text"
                  value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  placeholder="Nombre en la tarjeta"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
                <input
                  type="text"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  placeholder="4532 •••• •••• 1234"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
                <input
                  type="text"
                  value={cardExpiry}
                  onChange={(e) => setCardExpiry(e.target.value)}
                  placeholder="MM/AA"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddCardModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleAddCard}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Guardar tarjeta
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {createKeyModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Crear API Key</h3>
                <button
                  type="button"
                  onClick={() => setCreateKeyModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="Nombre (Ej: ERP o Sistema Contable)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
                <select
                  value={newKeyScope}
                  onChange={(e) => setNewKeyScope(e.target.value as BusinessApiKeyItem['scope'])}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-[13px]"
                >
                  <option value="Lectura y escritura">Lectura y escritura</option>
                  <option value="Solo lectura">Solo lectura</option>
                  <option value="Webhooks y pedidos">Webhooks y pedidos</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateKeyModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleCreateApiKey}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Crear clave
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {apiDocsModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">API REST &amp; Webhooks de LIDINI</h3>
                <button
                  type="button"
                  onClick={() => setApiDocsModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="bg-slate-900 text-emerald-300 rounded-xl p-4 text-[12px] font-mono overflow-x-auto space-y-1">
                <div>GET /api/v1/orders?store={settings.username || 'mi-tienda'}</div>
                <div>GET /api/v1/products</div>
                <div>Authorization: Bearer ldn_live_...</div>
              </div>
              <p className="text-[12.5px] text-slate-600">
                Usa tus claves API para consultar pedidos o actualizar inventario desde tu ERP.
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
