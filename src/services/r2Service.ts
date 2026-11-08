import { supabase } from '../utils/supabase';

/**
 * Servicio cliente para interactuar con Cloudflare R2 vía la API proxy interna.
 * Gestiona la subida de imágenes y la eliminación automática de archivos antiguos/reemplazados.
 */

export interface R2UploadResult {
  success: boolean;
  url: string;
  key: string;
  storage?: string;
  error?: string;
}

/**
 * Convierte un File a string base64 DataURL
 */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Sube una imagen a Cloudflare R2 de forma resiliente.
 * Si se especifica `oldUrl`, el servidor eliminará automáticamente el archivo anterior
 * para evitar residuos y no dejar imágenes huérfanas en el bucket.
 * 
 * @param file Archivo File seleccionado por el usuario o string base64
 * @param folder Carpeta destino en R2 ('products' | 'design' | 'receipts')
 * @param oldUrl URL anterior que será reemplazada y eliminada de R2
 */
export async function uploadImageToR2(
  file: File | string,
  folder: 'products' | 'design' | 'receipts' = 'products',
  oldUrl?: string
): Promise<R2UploadResult> {
  // Obtener token Bearer si existe sesión
  let authHeader = '';
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) {
      authHeader = `Bearer ${data.session.access_token}`;
    }
  } catch {}

  const commonHeaders: Record<string, string> = {
    ...(authHeader ? { Authorization: authHeader } : {}),
  };

  try {
    let response: Response;

    if (typeof file === 'string') {
      // Subida vía payload base64
      response = await fetch('/api/r2/upload', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...commonHeaders,
        },
        body: JSON.stringify({
          base64: file,
          folder,
          oldUrl: oldUrl || '',
        }),
      });
    } else {
      // Intento 1: Subida vía multipart/form-data
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', folder);
        if (oldUrl) {
          formData.append('oldUrl', oldUrl);
        }

        response = await fetch('/api/r2/upload', {
          method: 'POST',
          credentials: 'include',
          headers: commonHeaders,
          body: formData,
        });
      } catch (multipartErr) {
        console.warn('Multipart upload falló, intentando fallback base64...', multipartErr);
        // Fallback a base64 DataURL si multipart falla por proxy o iframe boundary
        const b64 = await fileToBase64(file);
        response = await fetch('/api/r2/upload', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...commonHeaders,
          },
          body: JSON.stringify({
            base64: b64,
            folder,
            oldUrl: oldUrl || '',
            name: file.name,
          }),
        });
      }
    }

    if (!response.ok) {
      // Si el primer intento falló y era un File, intentar con base64 como contingencia
      if (typeof file !== 'string') {
        try {
          const b64 = await fileToBase64(file);
          const fallbackRes = await fetch('/api/r2/upload', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...commonHeaders,
            },
            body: JSON.stringify({
              base64: b64,
              folder,
              oldUrl: oldUrl || '',
              name: file.name,
            }),
          });
          if (fallbackRes.ok) {
            const fbData: R2UploadResult = await fallbackRes.json();
            if (fbData.success && fbData.url && !fbData.url.startsWith('blob:')) {
              return fbData;
            }
          }
        } catch {}
      }

      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || `Error en servidor (${response.status})`);
    }

    const data: R2UploadResult = await response.json();
    if (!data.success || !data.url || data.url.startsWith('blob:') || data.url.startsWith('data:')) {
      throw new Error(data.error || 'Respuesta inválida del servidor R2');
    }

    return data;
  } catch (err: any) {
    console.error('Error al subir imagen a Cloudflare R2:', err);
    // IMPORTANTE: Nunca retornar una URL blob: como si fuera un éxito; notificar fallo real
    return {
      success: false,
      url: '',
      key: '',
      error: err?.message || 'No se pudo conectar con el servidor para subir la imagen a Cloudflare R2',
    };
  }
}

/**
 * Elimina una imagen de Cloudflare R2 dado su URL o Key.
 * Limpia los residuos de imágenes que ya no se usarán.
 */
export async function deleteImageFromR2(urlOrKey?: string): Promise<boolean> {
  if (!urlOrKey || typeof urlOrKey !== 'string') return true;
  const clean = urlOrKey.trim();
  if (clean.startsWith('data:') || clean.startsWith('blob:') || !clean) return true;

  let authHeader = '';
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) {
      authHeader = `Bearer ${data.session.access_token}`;
    }
  } catch {}

  try {
    const response = await fetch('/api/r2/delete', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { Authorization: authHeader } : {}),
      },
      body: JSON.stringify({ url: clean }),
    });

    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data.success);
  } catch (err) {
    console.warn('Error al eliminar imagen de Cloudflare R2:', err);
    return false;
  }
}
