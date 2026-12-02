import React, { useState } from 'react';

export interface McpConsentStoreOption {
  id: string;
  username: string;
  businessName: string;
  accessRole?: string;
}

export interface McpOAuthConsentCardProps {
  loading?: boolean;
  loadingLabel?: string;
  fatalError?: string | null;
  error?: string | null;
  clientName: string;
  clientLogoUrl?: string | null;
  redirectTarget: string;
  requestedScopes: string[];
  authenticated?: boolean;
  userEmail?: string | null;
  stores?: McpConsentStoreOption[];
  selectedStoreId?: string;
  onSelectStoreId?: (storeId: string) => void;
  submitting?: boolean;
  switchingAccount?: boolean;
  onApprove?: () => void;
  onDeny?: () => void;
  onLoginClick?: () => void;
  onSwitchAccount?: () => void;
}

const ClaudeStarburstIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.4v19.2M3.68 7.2l16.64 9.6M20.32 7.2 3.68 16.8M7.2 3.68l9.6 16.64M16.8 3.68 7.2 20.32M2.4 12h19.2"
      stroke="#d97757"
      strokeWidth="2.05"
      strokeLinecap="round"
    />
  </svg>
);

const ChatGptSwirlIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M20.25 10.22a4.96 4.96 0 0 0-.43-4.08 5.02 5.02 0 0 0-5.4-2.4A4.96 4.96 0 0 0 10.67 2a5.02 5.02 0 0 0-4.79 3.47 4.96 4.96 0 0 0-3.32 2.4 5.02 5.02 0 0 0 .62 5.88 4.96 4.96 0 0 0 .43 4.08 5.02 5.02 0 0 0 5.4 2.4A4.96 4.96 0 0 0 12.76 22a5.02 5.02 0 0 0 4.79-3.47 4.96 4.96 0 0 0 3.32-2.4 5.02 5.02 0 0 0-.62-5.91Z"
      stroke="#111827"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path
      d="M9.5 10.55 12 9.1l2.5 1.45v2.9L12 14.9l-2.5-1.45v-2.9Z"
      stroke="#111827"
      strokeWidth="1.55"
      strokeLinejoin="round"
    />
  </svg>
);

const CursorCubeIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4l8-4.6Z"
      stroke="#111827"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M12 12 20 7.4M12 12v9.2M12 12 4 7.4"
      stroke="#111827"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
);

const LidiniMcpMarkIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M13.35 3.1 5.8 12.45c-.44.54-.05 1.35.65 1.35h5.1l-1 6.7c-.1.7.78 1.07 1.24.51l7.45-9.26c.44-.54.05-1.35-.65-1.35h-5.05l.96-6.77c.1-.7-.78-1.08-1.25-.53Z"
      fill="#10b981"
    />
    <path
      d="M12.9 10.4h5.69c.7 0 1.09.81.65 1.35l-7.45 9.26c-.46.56-1.34.19-1.24-.51l1-6.7h-.05l1.4-3.4Z"
      fill="#047857"
    />
  </svg>
);

const ExchangeArrowsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.25 7.25h11.2m0 0-2.65-2.65m2.65 2.65-2.65 2.65M15.75 12.75H4.55m0 0 2.65-2.65m-2.65 2.65 2.65 2.65"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

function renderClientLogo(clientName: string, redirectTarget: string, clientLogoUrl?: string | null) {
  const haystack = `${clientName} ${redirectTarget}`.toLowerCase();
  if (clientLogoUrl) {
    return (
      <img
        src={clientLogoUrl}
        alt={clientName}
        referrerPolicy="no-referrer"
        className="w-6 h-6 object-contain rounded"
      />
    );
  }
  if (haystack.includes('claude') || haystack.includes('anthropic')) {
    return <ClaudeStarburstIcon className="w-6 h-6" />;
  }
  if (haystack.includes('chatgpt') || haystack.includes('openai')) {
    return <ChatGptSwirlIcon className="w-6 h-6" />;
  }
  if (haystack.includes('cursor')) {
    return <CursorCubeIcon className="w-6 h-6" />;
  }
  const initial = (clientName || 'M').trim().slice(0, 1).toUpperCase();
  return (
    <span className="text-[15px] font-semibold text-[#111827] tracking-tight">{initial}</span>
  );
}

export const McpOAuthConsentCard: React.FC<McpOAuthConsentCardProps> = ({
  loading = false,
  loadingLabel = 'Verificando solicitud MCP...',
  fatalError = null,
  error = null,
  clientName,
  clientLogoUrl,
  redirectTarget,
  requestedScopes,
  authenticated = false,
  userEmail,
  stores = [],
  selectedStoreId = '',
  onSelectStoreId,
  submitting = false,
  switchingAccount = false,
  onApprove,
  onDeny,
  onLoginClick,
  onSwitchAccount,
}) => {
  const [showDetails, setShowDetails] = useState(false);

  const safeClientName = clientName.trim() || 'Cliente MCP';
  const normalizedScopes = requestedScopes
    .map((s) => s.trim())
    .filter(Boolean);

  const hasWriteScope = normalizedScopes.some(
    (s) => s === 'mcp:write' || s === 'store:write'
  );
  const hasReadScope =
    normalizedScopes.some((s) => s === 'mcp:read' || s === 'store:read') || !hasWriteScope;

  const extraScopes = normalizedScopes.filter(
    (s) => !['mcp:read', 'mcp:write', 'store:read', 'store:write'].includes(s)
  );

  const permissionGroups: Array<{
    title: string;
    badge: 'READ + WRITE' | 'READ';
  }> = [];

  if (hasWriteScope) {
    permissionGroups.push({
      title: 'Catálogo, Productos, Claves API y Storefront',
      badge: 'READ + WRITE',
    });
  }
  if (hasReadScope) {
    permissionGroups.push({
      title: 'Tienda, Envíos, Pagos, Precios y Contratos',
      badge: 'READ',
    });
  }

  return (
    <div className="min-h-screen w-full bg-white text-[#111827] flex flex-col items-center justify-center px-4 py-8 font-['Plus_Jakarta_Sans','DM_Sans',system-ui,-apple-system,sans-serif]">
      <div className="w-full max-w-[420px] bg-white rounded-[12px] border border-[#e5e7eb] shadow-[0_1px_3px_rgba(0,0,0,0.03)] px-7 py-7 sm:px-8 sm:py-8">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-[#6b7280]">
            <div className="w-6 h-6 rounded-full border-2 border-[#006239] border-t-transparent animate-spin" />
            <p className="text-[13.5px] font-medium">{loadingLabel}</p>
          </div>
        ) : fatalError ? (
          <div className="space-y-5">
            <div className="flex items-center justify-center gap-3">
              <div className="w-10 h-10 rounded-[10px] border border-[#e5e7eb] bg-white flex items-center justify-center">
                <LidiniMcpMarkIcon className="w-6 h-6" />
              </div>
            </div>
            <div className="text-center space-y-1.5">
              <h1 className="text-[18px] font-semibold tracking-[-0.015em] text-[#111827]">
                No se pudo validar la conexión
              </h1>
              <p className="text-[13px] text-[#6b7280] leading-relaxed">{fatalError}</p>
            </div>
            {userEmail && onSwitchAccount && (
              <button
                type="button"
                disabled={switchingAccount}
                onClick={onSwitchAccount}
                className="w-full h-9 rounded-[6px] border border-[#e5e7eb] text-[13px] font-medium text-[#111827] hover:bg-[#f9fafb] transition-colors cursor-pointer"
              >
                {switchingAccount ? 'Cerrando sesión...' : `Cambiar de cuenta (${userEmail})`}
              </button>
            )}
          </div>
        ) : (
          <div>
            {/* Cabecera con icono del cliente + flechas bidireccionales + icono Lidini */}
            <div className="flex items-center justify-center gap-3">
              <div className="w-10 h-10 rounded-[10px] border border-[#e5e7eb] bg-white flex items-center justify-center shrink-0">
                {renderClientLogo(safeClientName, redirectTarget, clientLogoUrl)}
              </div>
              <ExchangeArrowsIcon className="w-4 h-4 text-[#6b7280] shrink-0" />
              <div className="w-10 h-10 rounded-[10px] border border-[#e5e7eb] bg-white flex items-center justify-center shrink-0">
                <LidiniMcpMarkIcon className="w-6 h-6" />
              </div>
            </div>

            {/* Título y subtítulo centrados */}
            <h1 className="mt-4 text-center text-[19px] font-semibold tracking-[-0.015em] text-[#111827]">
              Autorizar a {safeClientName}
            </h1>
            <p className="mt-1.5 text-center text-[13.5px] leading-[1.45] text-[#6b7280] max-w-[260px] mx-auto">
              Esta aplicación quiere acceder a tu cuenta de Lidini
            </p>

            {/* Selector de Tienda */}
            {authenticated && (
              <div className="mt-6">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="mcp-store-select"
                    className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#4b5563]"
                  >
                    Tienda
                  </label>
                  {userEmail && (
                    <span className="text-[11.5px] text-[#6b7280] truncate max-w-[240px]">
                      {userEmail}
                      {onSwitchAccount && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            disabled={switchingAccount || submitting}
                            onClick={onSwitchAccount}
                            className="text-[#111827] font-medium hover:underline cursor-pointer"
                          >
                            {switchingAccount ? 'Saliendo...' : 'Cambiar'}
                          </button>
                        </>
                      )}
                    </span>
                  )}
                </div>

                {stores.length === 0 ? (
                  <div className="mt-2 rounded-[8px] border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-900">
                    Tu cuenta no tiene tiendas activas con permisos de propietario o administrador.
                  </div>
                ) : (
                  <div className="relative mt-2">
                    <select
                      id="mcp-store-select"
                      value={selectedStoreId}
                      onChange={(e) => onSelectStoreId?.(e.target.value)}
                      className="w-full h-10 appearance-none rounded-[8px] border border-[#d1d5db] bg-white pl-3.5 pr-9 text-[13.5px] text-[#111827] hover:border-[#9ca3af] focus:border-[#006239] focus:ring-1 focus:ring-[#006239] focus:outline-none transition-colors cursor-pointer"
                    >
                      {stores.map((store) => {
                        const label =
                          store.businessName &&
                          store.username &&
                          store.businessName.toLowerCase() !== store.username.toLowerCase()
                            ? `${store.businessName} (@${store.username})`
                            : store.businessName || store.username;
                        return (
                          <option key={store.id} value={store.id}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      className="w-4 h-4 text-[#6b7280] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    >
                      <path
                        d="m6 8 4 4 4-4"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                )}
              </div>
            )}

            {/* Sección de Permisos */}
            <div className="mt-6">
              <div className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#4b5563]">
                Permisos
              </div>
              <p className="mt-1.5 text-[13px] leading-[1.5] text-[#6b7280]">
                Al autorizar a {safeClientName} se le conceden los siguientes{' '}
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="underline decoration-[#9ca3af] underline-offset-2 text-[#4b5563] hover:text-[#111827] cursor-pointer"
                >
                  permisos de acceso
                </button>{' '}
                sobre la tienda seleccionada. Continúa solo si confías en esta aplicación.
              </p>

              <div className="mt-3.5 rounded-[8px] border border-[#e5e7eb] divide-y divide-[#e5e7eb] bg-white overflow-hidden">
                {permissionGroups.map((group) => (
                  <div
                    key={group.title}
                    className="px-3.5 py-3 flex items-center justify-between gap-3"
                  >
                    <span className="text-[13px] font-medium text-[#111827] leading-[1.4]">
                      {group.title}
                    </span>
                    <span
                      className={
                        group.badge === 'READ + WRITE'
                          ? 'shrink-0 rounded-full border border-[#f5d08a] bg-[#fffbeb] px-2.5 py-[2px] text-[10px] font-semibold tracking-[0.04em] uppercase text-[#b45309] whitespace-nowrap'
                          : 'shrink-0 rounded-full border border-[#d1d5db] bg-white px-2.5 py-[2px] text-[10px] font-semibold tracking-[0.04em] uppercase text-[#6b7280] whitespace-nowrap'
                      }
                    >
                      {group.badge}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                className="mt-3 w-full flex items-center justify-center gap-1.5 py-1 text-[12.5px] font-medium text-[#4b5563] hover:text-[#111827] transition-colors cursor-pointer"
              >
                <span>Ver permisos detallados</span>
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    showDetails ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                >
                  <path
                    d="m6 8 4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              {showDetails && (
                <div className="mt-2 rounded-[8px] border border-[#e5e7eb] bg-[#f9fafb] p-3 space-y-2.5 text-[12px] leading-[1.45] text-[#4b5563]">
                  {hasReadScope && (
                    <div>
                      <div className="font-mono text-[11px] font-semibold text-[#111827]">
                        mcp:read · Lectura de tienda y catálogo
                      </div>
                      <p className="mt-0.5">
                        Permite consultar resumen de tienda, métodos de envío y pago, categorías,
                        productos, variantes, precios mayoristas y contratos API (
                        <code className="text-[#111827]">lidini_get_store_overview</code>,{' '}
                        <code className="text-[#111827]">lidini_list_products_and_categories</code>,{' '}
                        <code className="text-[#111827]">lidini_get_api_contracts</code>).
                      </p>
                    </div>
                  )}
                  {hasWriteScope && (
                    <div>
                      <div className="font-mono text-[11px] font-semibold text-[#b45309]">
                        mcp:write · Llaves Storefront y orígenes CORS
                      </div>
                      <p className="mt-0.5">
                        Permite consultar o generar la llave pública{' '}
                        <code className="text-[#111827]">pk_live_</code> de la tienda y actualizar
                        orígenes permitidos (
                        <code className="text-[#111827]">lidini_get_or_create_publishable_key</code>
                        ).
                      </p>
                    </div>
                  )}
                  {extraScopes.length > 0 && (
                    <div className="pt-1 border-t border-[#e5e7eb] flex flex-wrap gap-1.5">
                      {extraScopes.map((scope) => (
                        <span
                          key={scope}
                          className="rounded border border-[#d1d5db] bg-white px-2 py-0.5 font-mono text-[11px] text-[#374151]"
                        >
                          {scope}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Error de formulario */}
            {error && (
              <div
                role="alert"
                className="mt-4 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700 leading-relaxed"
              >
                {error}
              </div>
            )}

            {/* Botones de acción */}
            <div className="mt-6 space-y-2">
              {!authenticated ? (
                <>
                  <button
                    type="button"
                    onClick={onLoginClick}
                    className="w-full h-10 rounded-[6px] bg-[#006239] hover:bg-[#004f2e] text-white text-[13.5px] font-medium transition-colors cursor-pointer"
                  >
                    Iniciar sesión en Lidini
                  </button>
                  <button
                    type="button"
                    onClick={onDeny}
                    className="w-full h-9 rounded-[6px] text-[#111827] hover:bg-[#f3f4f6] text-[13.5px] font-medium transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={submitting || switchingAccount || stores.length === 0 || !selectedStoreId}
                    onClick={onApprove}
                    className="w-full h-10 rounded-[6px] bg-[#006239] hover:bg-[#004f2e] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13.5px] font-medium transition-colors cursor-pointer"
                  >
                    {submitting ? 'Autorizando...' : `Autorizar a ${safeClientName}`}
                  </button>
                  <button
                    type="button"
                    disabled={submitting || switchingAccount}
                    onClick={onDeny}
                    className="w-full h-9 rounded-[6px] text-[#111827] hover:bg-[#f3f4f6] disabled:opacity-50 text-[13.5px] font-medium transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                </>
              )}
            </div>

            {/* Pie de redirección */}
            {redirectTarget && (
              <div className="mt-5 pt-4 border-t border-[#e5e7eb] text-center text-[12px] leading-[1.55] text-[#6b7280]">
                <div>Al autorizar serás redirigido a</div>
                <div className="mt-0.5 font-mono text-[12px] text-[#111827] break-all">
                  {redirectTarget}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
