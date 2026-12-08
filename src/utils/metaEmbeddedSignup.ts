declare global {
  interface Window {
    FB?: {
      init: (params: {
        appId: string;
        autoLogAppEvents?: boolean;
        xfbml?: boolean;
        version: string;
      }) => void;
      login: (
        callback: (response: {
          authResponse?: { code?: string };
          status?: string;
        }) => void,
        options: Record<string, unknown>
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

let sdkLoadPromise: Promise<NonNullable<Window['FB']>> | null = null;
let lastInitedKey = '';

function ensureFacebookSdkLoaded(appId: string, apiVersion: string): Promise<NonNullable<Window['FB']>> {
  const cleanAppId = appId.trim();
  const cleanVersion = apiVersion.trim() || 'v25.0';
  const initKey = `${cleanAppId}:${cleanVersion}`;

  if (typeof window === 'undefined') {
    return Promise.reject(new Error('El SDK de Meta solo está disponible en el navegador.'));
  }

  if (window.FB) {
    if (lastInitedKey !== initKey) {
      window.FB.init({
        appId: cleanAppId,
        autoLogAppEvents: true,
        xfbml: true,
        version: cleanVersion,
      });
      lastInitedKey = initKey;
    }
    return Promise.resolve(window.FB);
  }

  if (!sdkLoadPromise) {
    sdkLoadPromise = new Promise((resolve, reject) => {
      const existingScript = document.getElementById('facebook-jssdk') as HTMLScriptElement | null;
      const timeout = window.setTimeout(() => {
        sdkLoadPromise = null;
        reject(new Error('Tiempo de espera agotado al cargar el SDK oficial de Meta.'));
      }, 15_000);

      const finishInit = () => {
        if (!window.FB) {
          window.clearTimeout(timeout);
          sdkLoadPromise = null;
          reject(new Error('No se pudo inicializar el SDK de Facebook para WhatsApp.'));
          return;
        }
        window.FB.init({
          appId: cleanAppId,
          autoLogAppEvents: true,
          xfbml: true,
          version: cleanVersion,
        });
        lastInitedKey = initKey;
        window.clearTimeout(timeout);
        resolve(window.FB);
      };

      window.fbAsyncInit = finishInit;

      if (existingScript) {
        if (window.FB) {
          finishInit();
        }
        return;
      }

      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.src = 'https://connect.facebook.net/es_LA/sdk.js';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.onerror = () => {
        window.clearTimeout(timeout);
        sdkLoadPromise = null;
        reject(
          new Error(
            'No se pudo cargar el SDK de Meta. Verifica que no tengas bloqueadores de rastreo activos.'
          )
        );
      };
      document.body.appendChild(script);
    });
  }

  return sdkLoadPromise.then((fb) => {
    if (lastInitedKey !== initKey) {
      fb.init({
        appId: cleanAppId,
        autoLogAppEvents: true,
        xfbml: true,
        version: cleanVersion,
      });
      lastInitedKey = initKey;
    }
    return fb;
  });
}

export interface MetaEmbeddedSignupResult {
  ok: boolean;
  cancelled?: boolean;
  code?: string;
  wabaId?: string;
  phoneNumberId?: string;
  error?: string;
}

export async function runMetaEmbeddedSignupFlow(params: {
  appId: string;
  configId: string;
  apiVersion?: string;
  connectionMode?: 'coexistence' | 'cloud_api';
}): Promise<MetaEmbeddedSignupResult> {
  const {
    appId,
    configId,
    apiVersion = 'v25.0',
    connectionMode = 'coexistence',
  } = params;

  if (!appId.trim() || !configId.trim()) {
    return {
      ok: false,
      error: 'Falta configurar App ID o Config ID de Embedded Signup.',
    };
  }

  let fb: NonNullable<Window['FB']>;
  try {
    fb = await ensureFacebookSdkLoaded(appId, apiVersion);
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'No se pudo cargar el asistente oficial de Meta.',
    };
  }

  return new Promise<MetaEmbeddedSignupResult>((resolve) => {
    let wabaId = '';
    let phoneNumberId = '';
    let authCode = '';
    let cancelledByEvent = false;
    let settled = false;
    let waitSessionTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', onWindowMessage);
      if (waitSessionTimer !== null) {
        window.clearTimeout(waitSessionTimer);
        waitSessionTimer = null;
      }
    };

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: true,
        code: authCode,
        ...(wabaId ? { wabaId } : {}),
        ...(phoneNumberId ? { phoneNumberId } : {}),
      });
    };

    const finishError = (error: string, cancelled = false) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ ok: false, cancelled, error });
    };

    const onWindowMessage = (event: MessageEvent) => {
      try {
        const origin = String(event.origin || '').toLowerCase();
        if (
          origin !== 'https://www.facebook.com' &&
          origin !== 'https://web.facebook.com' &&
          origin !== 'https://business.facebook.com' &&
          !origin.endsWith('.facebook.com') &&
          !origin.endsWith('.meta.com')
        ) {
          return;
        }
        const raw = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!raw || raw.type !== 'WA_EMBEDDED_SIGNUP') return;

        const evtName = String(raw.event || '').toUpperCase();
        if (
          evtName === 'FINISH' ||
          evtName === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' ||
          evtName === 'FINISH_ONLY_WABA'
        ) {
          if (raw.data?.waba_id) wabaId = String(raw.data.waba_id).trim();
          if (raw.data?.phone_number_id) phoneNumberId = String(raw.data.phone_number_id).trim();
          if (authCode && wabaId) {
            finishSuccess();
          }
        } else if (evtName === 'CANCEL' || evtName === 'ERROR') {
          cancelledByEvent = evtName === 'CANCEL';
        }
      } catch {
        // ignorar mensajes postMessage que no pertenezcan a Embedded Signup
      }
    };

    window.addEventListener('message', onWindowMessage);

    const extras: Record<string, unknown> = {
      setup: {},
      sessionInfoVersion: '3',
    };
    if (connectionMode === 'coexistence') {
      extras.featureType = 'whatsapp_business_app_onboarding';
    }

    fb.login(
      (response) => {
        const code = String(response?.authResponse?.code || '').trim();
        if (!code) {
          finishError(
            cancelledByEvent
              ? 'Vinculación cancelada en la ventana de Meta.'
              : 'No se recibió autorización de Meta para conectar tu WhatsApp Business.',
            true
          );
          return;
        }

        authCode = code;
        if (wabaId || phoneNumberId) {
          finishSuccess();
          return;
        }

        // Dar una breve ventana por si el evento postMessage WA_EMBEDDED_SIGNUP llega justo después del callback
        waitSessionTimer = window.setTimeout(() => {
          finishSuccess();
        }, 1200);
      },
      {
        config_id: configId.trim(),
        response_type: 'code',
        override_default_response_type: true,
        extras,
      }
    );
  });
}
