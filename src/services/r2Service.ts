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

    // Si el servidor proxy responde 405 (Method Not Allowed) o falla la conexión,
    // recurrimos inmediatamente al almacenamiento directo en Supabase Storage
    if (!response.ok) {
      if (response.status === 405 || response.status === 404 || response.status >= 500) {
        console.warn(`[Storage] /api/r2/upload respondió ${response.status}. Activando fallback directo a Supabase Storage...`);
        const fallback = await uploadToSupabaseStorageFallback(file, folder);
        if (fallback.success && fallback.url) {
          return fallback;
        }
      }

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

      // Fallback final a Supabase Storage
      const finalFallback = await uploadToSupabaseStorageFallback(file, folder);
      if (finalFallback.success && finalFallback.url) {
        return finalFallback;
      }

      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || `Error en servidor (${response.status})`);
    }

    const data: R2UploadResult = await response.json();
    if (!data.success || !data.url || data.url.startsWith('blob:') || data.url.startsWith('data:')) {
      const fb = await uploadToSupabaseStorageFallback(file, folder);
      if (fb.success && fb.url) return fb;
      throw new Error(data.error || 'Respuesta inválida del servidor');
    }

    return data;
  } catch (err: any) {
    console.warn('Intento de subida a API falló. Intentando almacenamiento de contingencia Supabase...', err?.message);
    const fb = await uploadToSupabaseStorageFallback(file, folder);
    if (fb.success && fb.url) {
      return fb;
    }

    return {
      success: false,
      url: '',
      key: '',
      error: err?.message || 'No se pudo subir la imagen',
    };
  }
}

/**
 * Sube directamente a Supabase Storage desde el cliente.
 * Permite subir imágenes incluso si el servidor web de producción no proxia /api a Node.
 */
async function uploadToSupabaseStorageFallback(
  file: File | string,
  folder: 'products' | 'design' | 'receipts'
): Promise<R2UploadResult> {
  try {
    let fileBody: Blob | File;
    let ext = 'png';
    let mimeType = 'image/png';

    if (typeof file === 'string') {
      const matches = file.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        mimeType = matches[1];
        const raw = atob(matches[2]);
        const u8 = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
        fileBody = new Blob([u8], { type: mimeType });
      } else {
        fileBody = new Blob([file], { type: 'text/plain' });
      }
      ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    } else {
      fileBody = file;
      mimeType = file.type || 'image/png';
      ext = file.name.split('.').pop() || (mimeType.includes('jpeg') ? 'jpg' : 'png');
    }

    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
    const targetBucket = folder === 'receipts' ? 'receipts' : folder === 'design' ? 'design' : 'products';

    const { data, error } = await supabase.storage.from(targetBucket).upload(fileName, fileBody, {
      contentType: mimeType,
      upsert: true,
    });

    if (error || !data?.path) {
      throw new Error(error?.message || 'Error en Supabase Storage');
    }

    const { data: pubData } = supabase.storage.from(targetBucket).getPublicUrl(data.path);
    if (!pubData?.publicUrl) {
      throw new Error('No se pudo generar la URL pública de la imagen');
    }

    console.log(`[Storage] Imagen guardada en Supabase Storage (${targetBucket}): ${pubData.publicUrl}`);
    return {
      success: true,
      url: pubData.publicUrl,
      key: `${targetBucket}/${fileName}`,
      storage: 'supabase-storage',
    };
  } catch (err: any) {
    console.error('Error en uploadToSupabaseStorageFallback:', err);
    return {
      success: false,
      url: '',
      key: '',
      error: err?.message || 'Fallo al guardar imagen en almacenamiento de contingencia',
    };
  }
}

/**
 * Elimina una imagen de Cloudflare R2 o Supabase Storage dado su URL o Key.
 */
export async function deleteImageFromR2(urlOrKey?: string): Promise<boolean> {
  if (!urlOrKey || typeof urlOrKey !== 'string') return true;
  const clean = urlOrKey.trim();
  if (clean.startsWith('data:') || clean.startsWith('blob:') || !clean) return true;

  // Si la imagen está en Supabase Storage, eliminarla directamente
  if (clean.includes('/storage/v1/object/public/')) {
    try {
      const parts = clean.split('/storage/v1/object/public/')[1]?.split('/');
      if (parts && parts.length >= 2) {
        const bucket = parts[0];
        const path = parts.slice(1).join('/');
        await supabase.storage.from(bucket).remove([path]);
        return true;
      }
    } catch (e) {
      console.warn('Error eliminando de Supabase Storage:', e);
    }
  }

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
    console.warn('Error al eliminar imagen:', err);
    return false;
  }
}
