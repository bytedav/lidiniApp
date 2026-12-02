import React, { useState } from 'react';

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
  profile: 'Nombre completo y rol de tu cuenta',
  email: 'Dirección de correo electrónico verificada',
  offline_access: 'Mantener la conexión activa en segundo plano (refresh token)',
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

  const handleDecision = async (action: 'approve' | 'deny') => {
    setError(null);
    if (action === 'approve' && needsStore && !selectedStoreId) {
      setError('Selecciona una tienda para autorizar el acceso.');
      return;
    }

    setSubmitting(true);
    try {
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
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

  return (
    <div className="space-y-5">
      {/* Cuenta activa */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wide font-semibold text-slate-500">
            Sesión actual
          </div>
          <div className="text-xs font-semibold text-slate-900 truncate">{user.email}</div>
        </div>
        <button
          type="button"
          disabled={switching}
          onClick={async () => {
            setSwitching(true);
            try {
              await onSwitchAccount();
            } finally {
              setSwitching(false);
            }
          }}
          className="text-xs font-semibold text-[#164e43] hover:underline shrink-0"
        >
          {switching ? 'Cambiando...' : 'Cambiar cuenta'}
        </button>
      </div>

      {/* Información del cliente OAuth */}
      <div className="rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5 bg-white">
        {client.logoUrl ? (
          <img
            src={client.logoUrl}
            alt={client.name}
            className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0"
          />
        ) : (
          <div className="w-12 h-12 rounded-xl bg-[#164e43] text-white font-bold text-lg flex items-center justify-center shrink-0">
            {client.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 truncate">{client.name}</div>
          <div className="text-xs text-slate-500 truncate">{client.redirectOrigin}</div>
          {!client.firstParty && (
            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
              Aplicación de terceros
            </span>
          )}
        </div>
      </div>

      {!selectAccountOnly && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">
            Esta aplicación solicita permiso para:
          </div>
          <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            {requestedScopes.map((scope) => (
              <li key={scope} className="flex items-start gap-2 text-xs text-slate-700">
                <span className="text-[#164e43] font-bold mt-0.5">✓</span>
                <span>{SCOPE_LABELS[scope] || `Permiso técnico: ${scope}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {needsStore && !selectAccountOnly && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Negocio que deseas conectar
          </label>
          {stores.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              No tienes ningún negocio activo para vincular a esta aplicación.
            </div>
          ) : (
            <select
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#164e43]"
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
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          disabled={submitting}
          onClick={() => handleDecision('deny')}
          className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 font-semibold py-2.5 text-sm transition"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={submitting || (needsStore && stores.length === 0)}
          onClick={() => handleDecision('approve')}
          className="rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition"
        >
          {submitting
            ? 'Autorizando...'
            : selectAccountOnly
              ? 'Continuar'
              : 'Permitir acceso'}
        </button>
      </div>
    </div>
  );
};
