import { getClientAuthHeader } from './storeService';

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
 * Comprime y redimensiona imágenes raster grandes (> 120 KB) usando Canvas antes de subir a R2,
 * conservando SVG, GIF y archivos pequeños sin cambios. Solo usa la versión comprimida si pesa menos.
 */
async function compressImageIfBeneficial(
  file: File,
  folder: 'products' | 'design' | 'receipts'
): Promise<File> {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return file;
    if (!file.type || !file.type.startsWith('image/')) return file;
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return file;
    if (file.size <= 120 * 1024) return file;

    const maxDim = folder === 'design' ? 1920 : 1400;

    let bitmap: ImageBitmap | null = null;
    let imgEl: HTMLImageElement | null = null;
    let width = 0;
    let height = 0;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
    } else {
      const objUrl = URL.createObjectURL(file);
      try {
        imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = (e) => reject(e);
          img.src = objUrl;
        });
        width = imgEl.naturalWidth || imgEl.width;
        height = imgEl.naturalHeight || imgEl.height;
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }

    if (!width || !height) {
      bitmap?.close();
      return file;
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap?.close();
      return file;
    }

    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      bitmap.close();
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, targetW, targetH);
    }

    const toBlob = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let blob = await toBlob('image/webp', 0.84);
    let ext = 'webp';
    if (!blob || (blob.type !== 'image/webp' && file.type !== 'image/png')) {
      const jpegBlob = await toBlob('image/jpeg', 0.85);
      if (jpegBlob && (!blob || jpegBlob.size < blob.size)) {
        blob = jpegBlob;
        ext = 'jpg';
      }
    }

    if (!blob || blob.size >= file.size * 0.95) {
      return file;
    }

    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.${ext}`, {
      type: blob.type || (ext === 'webp' ? 'image/webp' : 'image/jpeg'),
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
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
  // Obtener token Bearer al instante desde cache/cookies/storage si existe sesión
  const authHeader = await getClientAuthHeader();
  const uploadPayload: File | string =
    typeof file === 'string' ? file : await compressImageIfBeneficial(file, folder);

  const commonHeaders: Record<string, string> = {
    ...(authHeader ? { Authorization: authHeader } : {}),
  };

  try {
    let response: Response;

    if (typeof uploadPayload === 'string') {
      // Subida vía payload base64
      response = await fetch('/api/r2/upload', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...commonHeaders,
        },
        body: JSON.stringify({
          base64: uploadPayload,
          folder,
          oldUrl: oldUrl || '',
        }),
      });
    } else {
      // Intento 1: Subida vía multipart/form-data
      try {
        const formData = new FormData();
        formData.append('file', uploadPayload);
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
        const b64 = await fileToBase64(uploadPayload);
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
            name: uploadPayload.name,
          }),
        });
      }
    }

    if (!response.ok) {
      // Si el primer intento falló y era un File, intentar con base64 como contingencia
      if (typeof uploadPayload !== 'string') {
        try {
          const b64 = await fileToBase64(uploadPayload);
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
              name: uploadPayload.name,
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

  const authHeader = await getClientAuthHeader();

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
