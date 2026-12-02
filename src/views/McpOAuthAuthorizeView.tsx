import React, { useEffect, useMemo, useState } from 'react';
import { McpOAuthConsentCard } from '../components/McpOAuthConsentCard';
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

  if (loading) {
    return (
      <McpOAuthConsentCard
        loading
        loadingLabel="Verificando solicitud de conexión MCP..."
        clientName=""
        redirectTarget=""
        requestedScopes={[]}
      />
    );
  }

  if (errorMsg && !clientInfo) {
    return (
      <McpOAuthConsentCard
        fatalError={errorMsg}
        clientName=""
        redirectTarget=""
        requestedScopes={[]}
      />
    );
  }

  if (!clientInfo) {
    return null;
  }

  return (
    <McpOAuthConsentCard
      clientName={clientInfo.clientName || 'Cliente MCP'}
      redirectTarget={params.redirectUri || clientInfo.redirectOrigin || ''}
      requestedScopes={requestedScopes}
      authenticated={authenticated}
      userEmail={userEmail || null}
      stores={stores}
      selectedStoreId={selectedStoreId}
      onSelectStoreId={setSelectedStoreId}
      submitting={submitting}
      error={errorMsg}
      onApprove={() => handleDecision('approve')}
      onDeny={() => handleDecision('deny')}
      onLoginClick={handleGoToLogin}
    />
  );
};
