import React, { useState } from 'react';
import { McpOAuthConsentCard } from '../../components/McpOAuthConsentCard';

export interface AuthorizeClientSummary {
  clientId: string;
  name: string;
  logoUrl?: string | null;
  firstParty: boolean;
  redirectOrigin: string;
}

export interface ManageableStoreSummary {
  id: string;
  username: string;
  businessName: string;
}

interface ConsentViewProps {
  client: AuthorizeClientSummary;
  user: {
    id: string;
    email: string;
    fullName?: string | null;
    accountRole: string;
  };
  requestedScopes: string[];
  needsStore?: boolean;
  stores?: ManageableStoreSummary[];
  selectAccountOnly?: boolean;
  onDecisionSuccess: (redirectTo: string) => void;
  onSwitchAccount: () => Promise<void>;
}

const SCOPE_LABELS: Record<string, string> = {
  openid: 'Identificador único de tu cuenta en Lidini',
  profile: 'Nombre completo y perfil básico de tu cuenta',
  email: 'Dirección de correo electrónico verificada',
  offline_access: 'Mantener la conexión activa en segundo plano',
  'store:read': 'Leer catálogo, pedidos y configuración de tu tienda',
  'store:write': 'Crear y actualizar productos, inventario y pedidos',
  'mcp:read': 'Consultar métricas, pedidos y productos mediante MCP',
  'mcp:write': 'Ejecutar acciones de gestión en tu negocio vía MCP',
  'admin:super': 'Acceso de Super Administrador de plataforma',
};

export const ConsentView: React.FC<ConsentViewProps> = ({
  client,
  user,
  requestedScopes,
  needsStore = false,
  stores = [],
  selectAccountOnly = false,
  onDecisionSuccess,
  onSwitchAccount,
}) => {
  const [selectedStoreId, setSelectedStoreId] = useState<string>(stores[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayName =
    (user.fullName || '').trim() || user.email.split('@')[0] || 'Tu cuenta';
  const initials = displayName.slice(0, 2).toUpperCase();

  const handleDecision = async (action: 'approve' | 'deny') => {
    setError(null);
    if (action === 'approve' && needsStore && !selectedStoreId) {
      setError('Selecciona una tienda para autorizar el acceso.');
      return;
    }

    setSubmitting(true);
    try {
      const params =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      const res = await fetch('/api/idp/authorize/decision', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          client_id: params.get('client_id') || client.clientId,
          redirect_uri: params.get('redirect_uri') || '',
          code_challenge: params.get('code_challenge') || '',
          code_challenge_method: 'S256',
          state: params.get('state') || undefined,
          nonce: params.get('nonce') || undefined,
          scope: params.get('scope') || requestedScopes.join(' '),
          resource: params.get('resource') || undefined,
          acr_values: params.get('acr_values') || undefined,
          storeId: needsStore ? selectedStoreId : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.redirectTo) {
        setError(data?.error || 'No se pudo completar la autorización.');
        return;
      }
      onDecisionSuccess(String(data.redirectTo));
    } catch {
      setError('Error de conexión al autorizar la aplicación.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchClick = async () => {
    if (switching || submitting) return;
    setSwitching(true);
    try {
      await onSwitchAccount();
    } finally {
      setSwitching(false);
    }
  };

  if (selectAccountOnly) {
    return (
      <div>
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
          >
            {error}
          </div>
        )}

        <div className="border-t border-transparent">
          {/* Cuenta activa — clic directo para continuar, igual que la imagen de referencia */}
          <button
            type="button"
            disabled={submitting || switching}
            onClick={() => handleDecision('approve')}
            className="w-full text-left flex items-center gap-3.5 py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] disabled:opacity-60 border-b border-[#dadce0] transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[#1f1f1f] truncate">
                {displayName}
              </div>
              <div className="text-[12px] text-[#444746] truncate">{user.email}</div>
            </div>
            {submitting && (
              <span className="text-[12px] text-[#0b57d0] font-medium shrink-0">
                Conectando...
              </span>
            )}
          </button>

          {/* Usar otra cuenta */}
          <button
            type="button"
            disabled={submitting || switching}
            onClick={handleSwitchClick}
            className="w-full text-left flex items-center gap-3.5 py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#f8f9fa] disabled:opacity-60 border-b border-[#dadce0] transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 flex items-center justify-center text-[#444746] shrink-0">
              <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6" aria-hidden="true">
                <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.6" />
                <circle cx="12" cy="9.25" r="3" stroke="currentColor" strokeWidth="1.6" />
                <path
                  d="M6.75 18.25c1.1-2.2 3-3.25 5.25-3.25s4.15 1.05 5.25 3.25"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <span className="text-[14px] font-medium text-[#1f1f1f]">
              {switching ? 'Cambiando de cuenta...' : 'Usar otra cuenta'}
            </span>
          </button>
        </div>

        <p className="mt-8 text-[12px] leading-[1.6] text-[#444746]">
          Antes de usar {client.name}, revisa su{' '}
          <a
            href={client.redirectOrigin}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#0b57d0] font-medium hover:underline"
          >
            Política de Privacidad
          </a>{' '}
          y{' '}
          <a
            href={client.redirectOrigin}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#0b57d0] font-medium hover:underline"
          >
            Condiciones del Servicio
          </a>
          .
        </p>
      </div>
    );
  }

  const redirectUriParam =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('redirect_uri') || '').trim()
      : '';

  const isMcpConsent =
    !selectAccountOnly &&
    (needsStore ||
      requestedScopes.some((scope) => scope.startsWith('mcp:') || scope.startsWith('store:')));

  if (isMcpConsent) {
    return (
      <McpOAuthConsentCard
        clientName={client.name}
        clientLogoUrl={client.logoUrl}
        redirectTarget={redirectUriParam || client.redirectOrigin}
        requestedScopes={requestedScopes}
        authenticated
        userEmail={user.email}
        stores={stores}
        selectedStoreId={selectedStoreId}
        onSelectStoreId={setSelectedStoreId}
        submitting={submitting}
        switchingAccount={switching}
        error={error}
        onApprove={() => handleDecision('approve')}
        onDeny={() => handleDecision('deny')}
        onSwitchAccount={handleSwitchClick}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Cuenta seleccionada con opción de cambiar */}
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#dadce0]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[#164e43] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[#1f1f1f] truncate">{displayName}</div>
            <div className="text-[12px] text-[#444746] truncate">{user.email}</div>
          </div>
        </div>
        <button
          type="button"
          disabled={switching || submitting}
          onClick={handleSwitchClick}
          className="text-[13px] font-medium text-[#0b57d0] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          {switching ? 'Cambiando...' : 'Cambiar cuenta'}
        </button>
      </div>

      {/* Permisos solicitados */}
      <div className="space-y-2.5">
        <p className="text-[14px] text-[#1f1f1f]">
          <strong>{client.name}</strong> quiere acceder a tu cuenta de Lidini:
        </p>
        <ul className="divide-y divide-[#dadce0]">
          {requestedScopes.map((scope) => (
            <li key={scope} className="py-2.5 flex items-start gap-3 text-[13px] text-[#444746]">
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="w-4 h-4 text-[#0b57d0] shrink-0 mt-0.5"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.2 7.25a1 1 0 0 1-1.42 0l-3.6-3.625a1 1 0 1 1 1.42-1.408l2.89 2.91 6.49-6.535a1 1 0 0 1 1.414-.006Z"
                  clipRule="evenodd"
                />
              </svg>
              <span>{SCOPE_LABELS[scope] || `Permiso técnico: ${scope}`}</span>
            </li>
          ))}
        </ul>
      </div>

      {needsStore && (
        <div>
          <label className="block text-[12px] font-medium text-[#444746] mb-1.5">
            Negocio que deseas conectar
          </label>
          {stores.length === 0 ? (
            <div className="rounded-[8px] bg-[#fef7e0] px-3.5 py-2.5 text-[13px] text-[#8a5300]">
              No tienes ningún negocio activo para vincular a esta aplicación.
            </div>
          ) : (
            <select
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="w-full h-12 rounded-[4px] border border-[#747775] bg-white px-3.5 text-[14px] text-[#1f1f1f] focus:border-[#0b57d0] focus:ring-1 focus:ring-[#0b57d0] focus:outline-none"
            >
              {stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.businessName || st.username} (@{st.username})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[8px] bg-[#fce8e6] px-3.5 py-2.5 text-[13px] text-[#b3261e]"
        >
          {error}
        </div>
      )}

      <p className="text-[12px] leading-[1.6] text-[#444746]">
        Antes de usar {client.name}, revisa su{' '}
        <a
          href={client.redirectOrigin}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#0b57d0] font-medium hover:underline"
        >
          Política de Privacidad
        </a>{' '}
        y{' '}
        <a
          href={client.redirectOrigin}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#0b57d0] font-medium hover:underline"
        >
          Condiciones del Servicio
        </a>
        .
      </p>

      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          disabled={submitting}
          onClick={() => handleDecision('deny')}
          className="h-10 px-5 rounded-full text-[#0b57d0] hover:bg-[#0b57d0]/[0.06] disabled:opacity-50 text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={submitting || (needsStore && stores.length === 0)}
          onClick={() => handleDecision('approve')}
          className="h-10 px-6 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] disabled:opacity-50 text-white text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitting ? 'Autorizando...' : 'Continuar'}
        </button>
      </div>
    </div>
  );
};
