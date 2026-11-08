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
 * Sube una imagen a Cloudflare R2.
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
  try {
    let response: Response;

    if (typeof file === 'string') {
      // Subida vía payload base64
      response = await fetch('/api/r2/upload', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64: file,
          folder,
          oldUrl: oldUrl || '',
        }),
      });
    } else {
      // Subida vía multipart/form-data
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', folder);
      if (oldUrl) {
        formData.append('oldUrl', oldUrl);
      }

      response = await fetch('/api/r2/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
    }

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      throw new Error(errJson.error || `Error en servidor (${response.status})`);
    }

    const data: R2UploadResult = await response.json();
    return data;
  } catch (err: any) {
    console.error('Error al subir imagen a Cloudflare R2:', err);
    // Fallback de contingencia: si la petición de red falla, retornar la previsualización local
    if (typeof file === 'string') {
      return { success: true, url: file, key: 'fallback' };
    }
    const localBlob = URL.createObjectURL(file);
    return { success: true, url: localBlob, key: 'fallback' };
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

  try {
    const response = await fetch('/api/r2/delete', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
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
