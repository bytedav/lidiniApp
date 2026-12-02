import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Spinner } from '../components/ui/spinner';
import {
  IoAlertCircleOutline,
  IoCheckmarkCircle,
  IoLockClosedOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  IoStorefrontOutline,
} from '../components/Icons';
import { fetchWithAuthRetry } from '../services/storeService';
import {
  buildLoginWithNextUrl,
  MCP_OAUTH_AUTHORIZE_PATH,
  savePendingMcpOAuthNext,
} from '../routing/dashboardRoutes';

interface McpClientSummary {
  clientId: string;
  clientName: string;
  redirectOrigin: string;
  scope: string;
}

interface McpStoreOption {
  id: string;
  username: string;
  businessName: string;
  category: string;
  logoUrl: string | null;
  currency: string;
  accessRole: 'Propietario' | 'Admin' | 'Superadmin';
}

export const McpOAuthAuthorizeView: React.FC<{
  onNavigateToLogin?: (nextFullUrl: string) => void;
}> = ({ onNavigateToLogin }) => {
  const params = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        clientId: '',
        redirectUri: '',
        responseType: 'code',
        codeChallenge: '',
        codeChallengeMethod: 'S256',
        state: '',
        scope: 'mcp:read mcp:write',
        resource: '',
        fullSearch: '',
      };
    }
    const qs = new URLSearchParams(window.location.search);
    return {
      clientId: (qs.get('client_id') || '').trim(),
      redirectUri: (qs.get('redirect_uri') || '').trim(),
      responseType: (qs.get('response_type') || 'code').trim(),
      codeChallenge: (qs.get('code_challenge') || '').trim(),
      codeChallengeMethod: (qs.get('code_challenge_method') || 'S256').trim(),
      state: (qs.get('state') || '').trim(),
      scope: (qs.get('scope') || 'mcp:read mcp:write').trim(),
      resource: (qs.get('resource') || '').trim(),
      fullSearch: window.location.search || '',
    };
  }, []);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [clientInfo, setClientInfo] = useState<McpClientSummary | null>(null);
  const [stores, setStores] = useState<McpStoreOption[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadContext() {
      setLoading(true);
      setErrorMsg(null);

      if (params.responseType !== 'code') {
        setErrorMsg('response_type inválido. Solo se admite response_type=code con PKCE (S256).');
        setLoading(false);
        return;
      }
      if (!params.clientId || !params.redirectUri || !params.codeChallenge) {
        setErrorMsg('Faltan parámetros obligatorios (client_id, redirect_uri o code_challenge).');
        setLoading(false);
        return;
      }

      try {
        const qs = new URLSearchParams({
          client_id: params.clientId,
          redirect_uri: params.redirectUri,
          response_type: 'code',
          code_challenge: params.codeChallenge,
          code_challenge_method: params.codeChallengeMethod || 'S256',
          ...(params.state ? { state: params.state } : {}),
          ...(params.scope ? { scope: params.scope } : {}),
          ...(params.resource ? { resource: params.resource } : {}),
        });

        const res = await fetchWithAuthRetry(`/api/mcp/oauth/authorize/context?${qs.toString()}`);
        const json = await res.json().catch(() => ({}));
        if (!active) return;

        if (!res.ok || !json?.success || !json?.client) {
          setErrorMsg(json?.error || 'No se pudo validar la solicitud del conector MCP.');
          setLoading(false);
          return;
        }

        setClientInfo(json.client);
        setAuthenticated(Boolean(json.authenticated));
        setUserEmail(String(json.user?.email || ''));
        const storeList: McpStoreOption[] = Array.isArray(json.stores) ? json.stores : [];
        setStores(storeList);
        if (storeList.length > 0) {
          setSelectedStoreId((prev) =>
            prev && storeList.some((s) => s.id === prev) ? prev : storeList[0].id
          );
        }
      } catch {
        if (!active) return;
        setErrorMsg('Error de conexión validando la solicitud OAuth MCP.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadContext();
    return () => {
      active = false;
    };
  }, [params]);

  const safeRedirectTo = (targetUrl: string) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      if (
        clientInfo?.redirectOrigin &&
        parsed.origin.toLowerCase() !== clientInfo.redirectOrigin.toLowerCase()
      ) {
        return;
      }
      window.location.assign(parsed.toString());
    } catch {
      // ignore invalid url
    }
  };

  const handleDecision = async (action: 'approve' | 'deny') => {
    if (!clientInfo || submitting) return;
    if (action === 'approve' && !selectedStoreId) {
      setErrorMsg('Selecciona una tienda para conectar.');
      return;
    }

    if (action === 'deny' && !authenticated) {
      try {
        const url = new URL(params.redirectUri);
        url.searchParams.set('error', 'access_denied');
        if (params.state) url.searchParams.set('state', params.state);
        safeRedirectTo(url.toString());
      } catch {}
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetchWithAuthRetry('/api/mcp/oauth/authorize/decision', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          action,
          storeId: selectedStoreId || undefined,
          client_id: params.clientId,
          redirect_uri: params.redirectUri,
          response_type: 'code',
          code_challenge: params.codeChallenge,
          code_challenge_method: 'S256',
          ...(params.state ? { state: params.state } : {}),
          ...(params.scope ? { scope: params.scope } : {}),
          ...(params.resource ? { resource: params.resource } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.redirectTo) {
        setErrorMsg(json?.error || 'No se pudo completar la autorización MCP.');
        return;
      }
      safeRedirectTo(json.redirectTo);
    } catch {
      setErrorMsg('Error de conexión procesando la autorización.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoToLogin = () => {
    const nextFull = `${MCP_OAUTH_AUTHORIZE_PATH}${params.fullSearch}`;
    savePendingMcpOAuthNext(nextFull);
    if (onNavigateToLogin) {
      onNavigateToLogin(nextFull);
      return;
    }
    window.history.pushState(null, '', buildLoginWithNextUrl(nextFull));
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const requestedScopes = (clientInfo?.scope || params.scope || 'mcp:read mcp:write')
    .split(/\s+/)
    .filter(Boolean);

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.08)] overflow-hidden">
        <div className="bg-[#164e43] px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <IoLockClosedOutline className="w-4 h-4 text-emerald-200" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-emerald-200/90 font-semibold">
                Conector MCP · OAuth 2.1
              </p>
              <p className="text-sm font-bold leading-tight">Conectar con Lidini</p>
            </div>
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white/10 text-emerald-100">
            PKCE S256
          </span>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Spinner className="w-6 h-6 text-[#164e43]" />
              <p className="text-sm font-medium">Verificando solicitud de conexión MCP...</p>
            </div>
          ) : errorMsg && !clientInfo ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-900">
              <IoAlertCircleOutline className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold">Solicitud OAuth MCP inválida</p>
                <p className="text-xs text-rose-700 mt-1 leading-relaxed">{errorMsg}</p>
              </div>
            </div>
          ) : clientInfo ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="w-11 h-11 rounded-xl bg-emerald-100 text-[#164e43] flex items-center justify-center shrink-0">
                  <IoSparklesOutline className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {clientInfo.clientName || 'Cliente MCP'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {clientInfo.redirectOrigin || 'Aplicación externa'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 p-3.5 bg-white space-y-2">
                <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <IoShieldCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                  Permisos solicitados para tu tienda:
                </p>
                <ul className="text-xs text-slate-600 space-y-1.5 pl-1">
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Consultar configuración de tienda, envíos, pagos y contratos API
                  </li>
                  <li className="flex items-center gap-2">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Listar categorías, productos, variantes y precios mayoristas
                  </li>
                  {requestedScopes.includes('mcp:write') && (
                    <li className="flex items-center gap-2">
                      <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Obtener o crear tu llave pública <code>pk_live_</code> y orígenes CORS
                    </li>
                  )}
                </ul>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <IoAlertCircleOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {!authenticated ? (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Inicia sesión con tu cuenta de comerciante en Lidini para elegir la tienda que deseas conectar a{' '}
                    <strong className="text-slate-900">{clientInfo.clientName}</strong>.
                  </p>
                  <Button
                    type="button"
                    onClick={handleGoToLogin}
                    className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                  >
                    Iniciar sesión en Lidini
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDecision('deny')}
                    className="w-full text-center text-xs text-slate-500 hover:text-slate-800 py-1 font-medium"
                  >
                    Cancelar y volver
                  </button>
                </div>
              ) : stores.length === 0 ? (
                <div className="space-y-3 pt-1">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Tu cuenta ({userEmail}) no tiene tiendas activas con permisos de propietario o administrador.
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleDecision('deny')}
                    className="w-full h-10 rounded-xl text-sm"
                  >
                    Volver a {clientInfo.clientName}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-700">
                        Selecciona la tienda a conectar
                      </p>
                      <span className="text-[11px] text-slate-400 truncate max-w-[180px]">
                        {userEmail}
                      </span>
                    </div>
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                      {stores.map((store) => {
                        const selected = store.id === selectedStoreId;
                        return (
                          <button
                            key={store.id}
                            type="button"
                            onClick={() => setSelectedStoreId(store.id)}
                            className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                              selected
                                ? 'border-[#164e43] bg-emerald-50/70'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            {store.logoUrl ? (
                              <img
                                src={store.logoUrl}
                                alt={store.businessName}
                                className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-emerald-100 text-[#164e43] flex items-center justify-center shrink-0">
                                <IoStorefrontOutline className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {store.businessName}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                @{store.username} · {store.accessRole}
                              </p>
                            </div>
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'border-[#164e43] bg-[#164e43]'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Button
                      type="button"
                      disabled={submitting || !selectedStoreId}
                      onClick={() => handleDecision('approve')}
                      className="w-full h-10 bg-[#164e43] hover:bg-[#123e35] text-white font-semibold rounded-xl text-sm"
                    >
                      {submitting ? 'Autorizando...' : `Autorizar a ${clientInfo.clientName}`}
                    </Button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDecision('deny')}
                      className="w-full text-center text-xs text-slate-500 hover:text-slate-800 py-1 font-medium"
                    >
                      Cancelar y denegar acceso
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">OAuth 2.1 · Lidini MCP</span>
                <span className="text-[11px] text-slate-400">Conexión cifrada</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
