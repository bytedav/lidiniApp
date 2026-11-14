export interface ImageCropSpec {
  title: string;
  targetWidth: number;
  targetHeight: number;
  shape?: 'rect' | 'circle';
  allowContain?: boolean;
  storeColor?: string;
  fileNameBase?: string;
}

export interface LoadedImageInfo {
  img: HTMLImageElement;
  objectUrl: string;
  width: number;
  height: number;
}

export function loadImageFromFile(file: File): Promise<LoadedImageInfo> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        img,
        objectUrl,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = objectUrl;
  });
}

export function matchesTargetAspect(
  width: number,
  height: number,
  targetWidth: number,
  targetHeight: number,
  tolerance = 0.03
): boolean {
  if (!width || !height || !targetWidth || !targetHeight) return false;
  const srcRatio = width / height;
  const dstRatio = targetWidth / targetHeight;
  return Math.abs(srcRatio - dstRatio) / dstRatio <= tolerance;
}

function canvasToFile(
  canvas: HTMLCanvasElement,
  fileNameBase: string,
  preferredMime: 'image/webp' | 'image/png' | 'image/jpeg' = 'image/webp'
): Promise<File> {
  return new Promise((resolve, reject) => {
    const finish = (blob: Blob | null, mime: string) => {
      if (!blob) {
        reject(new Error('No se pudo procesar la imagen.'));
        return;
      }
      const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
      resolve(new File([blob], `${fileNameBase}.${ext}`, { type: mime }));
    };

    canvas.toBlob(
      (blob) => {
        if (blob) {
          finish(blob, blob.type || preferredMime);
        } else {
          canvas.toBlob((pngBlob) => finish(pngBlob, 'image/png'), 'image/png');
        }
      },
      preferredMime,
      0.92
    );
  });
}

/**
 * Opción 2: cuando la imagen ya tiene la proporción correcta pero supera el tamaño recomendado,
 * se reescala automáticamente en el navegador a las dimensiones exactas sin interrumpir al usuario.
 */
export async function prepareDirectUploadFile(
  file: File,
  loaded: LoadedImageInfo,
  targetWidth: number,
  targetHeight: number,
  fileNameBase = 'imagen'
): Promise<File> {
  // Conservar SVG o imágenes ya iguales/menores dentro de la proporción exacta
  if (
    file.type === 'image/svg+xml' ||
    (loaded.width <= targetWidth && loaded.height <= targetHeight)
  ) {
    return file;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(loaded.img, 0, 0, targetWidth, targetHeight);

  return canvasToFile(canvas, fileNameBase, 'image/webp');
}

/**
 * Optimiza la imagen manteniendo exactamente su proporción original (sin recortar).
 * Si supera `maxDimension` en ancho o alto, escala proporcionalmente y exporta en WebP ligero.
 */
export async function optimizeImagePreservingAspect(
  file: File,
  loaded: LoadedImageInfo,
  maxDimension = 1200,
  fileNameBase = 'producto'
): Promise<File> {
  if (file.type === 'image/svg+xml') {
    return file;
  }

  const maxSide = Math.max(loaded.width, loaded.height);
  const needsResize = maxSide > maxDimension;

  // Si ya está dentro del límite de tamaño y es WebP o liviana, se sube tal cual
  if (!needsResize && (file.type === 'image/webp' || file.size <= 300 * 1024)) {
    return file;
  }

  const scale = needsResize ? maxDimension / maxSide : 1;
  const outWidth = Math.max(1, Math.round(loaded.width * scale));
  const outHeight = Math.max(1, Math.round(loaded.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(loaded.img, 0, 0, outWidth, outHeight);

  return canvasToFile(canvas, fileNameBase, 'image/webp');
}

export async function renderCroppedImageFile(params: {
  img: HTMLImageElement;
  targetWidth: number;
  targetHeight: number;
  mode: 'cover' | 'contain';
  zoom: number;
  offset: { x: number; y: number };
  frameWidth: number;
  frameHeight: number;
  bgColor: string; // 'transparent' | hex
  fileNameBase?: string;
}): Promise<File> {
  const {
    img,
    targetWidth,
    targetHeight,
    mode,
    zoom,
    offset,
    frameWidth,
    frameHeight,
    bgColor,
    fileNameBase = 'imagen',
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no pudo inicializar el lienzo de recorte.');

  if (bgColor && bgColor !== 'transparent') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const safeFrameW = Math.max(1, frameWidth);
  const safeFrameH = Math.max(1, frameHeight);

  const baseScale =
    mode === 'contain'
      ? Math.min(safeFrameW / imgW, safeFrameH / imgH)
      : Math.max(safeFrameW / imgW, safeFrameH / imgH);

  const scale = baseScale * zoom;
  const exportRatio = targetWidth / safeFrameW;

  const outW = imgW * scale * exportRatio;
  const outH = imgH * scale * exportRatio;
  const outX = (targetWidth - outW) / 2 + offset.x * exportRatio;
  const outY = (targetHeight - outH) / 2 + offset.y * exportRatio;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, outX, outY, outW, outH);

  return canvasToFile(canvas, fileNameBase, 'image/webp');
}
