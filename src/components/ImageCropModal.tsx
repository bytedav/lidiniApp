import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IoAddOutline, IoCloseOutline, IoRemoveOutline } from 'react-icons/io5';
import { ImageCropSpec, LoadedImageInfo, renderCroppedImageFile } from '../utils/imageProcessor';

interface ImageCropModalProps {
  isOpen: boolean;
  image: LoadedImageInfo | null;
  spec: ImageCropSpec | null;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => Promise<void> | void;
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isOpen,
  image,
  spec,
  onCancel,
  onConfirm,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [mode, setMode] = useState<'cover' | 'contain'>('cover');
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [bgColor, setBgColor] = useState<string>('transparent');
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({ width: 320, height: 320 });
  const [isApplying, setIsApplying] = useState(false);

  // Reiniciar controles al abrir nueva imagen
  useEffect(() => {
    if (!isOpen || !spec) return;
    setMode('cover');
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setBgColor('transparent');
    setIsApplying(false);
  }, [isOpen, image?.objectUrl, spec?.targetWidth, spec?.targetHeight]);

  // Medir el tamaño real del marco de vista previa para mapear 1:1 al canvas de exportación
  useLayoutEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      if (!frameRef.current) return;
      const rect = frameRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isOpen, spec?.targetWidth, spec?.targetHeight]);

  const handleWheelZoomRef = useRef<(deltaY: number) => void>(() => {});

  useEffect(() => {
    if (!isOpen) return;
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      handleWheelZoomRef.current(e.deltaY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen, image?.objectUrl]);

  if (!isOpen || !image || !spec) return null;

  const imgW = image.width;
  const imgH = image.height;
  const { width: frameW, height: frameH } = frameSize;

  const baseScale =
    mode === 'contain'
      ? Math.min(frameW / imgW, frameH / imgH)
      : Math.max(frameW / imgW, frameH / imgH);

  const scale = baseScale * zoom;
  const drawW = imgW * scale;
  const drawH = imgH * scale;

  const clampOffset = (nextX: number, nextY: number, currentZoom = zoom, currentMode = mode) => {
    const bScale =
      currentMode === 'contain'
        ? Math.min(frameW / imgW, frameH / imgH)
        : Math.max(frameW / imgW, frameH / imgH);
    const dW = imgW * bScale * currentZoom;
    const dH = imgH * bScale * currentZoom;

    const maxX =
      currentMode === 'cover'
        ? Math.max(0, (dW - frameW) / 2)
        : Math.max(frameW * 0.35, Math.abs(dW - frameW) / 2 + frameW * 0.2);
    const maxY =
      currentMode === 'cover'
        ? Math.max(0, (dH - frameH) / 2)
        : Math.max(frameH * 0.35, Math.abs(dH - frameH) / 2 + frameH * 0.2);

    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  };

  const handleModeChange = (nextMode: 'cover' | 'contain') => {
    setMode(nextMode);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, mode));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  handleWheelZoomRef.current = (deltaY: number) => {
    const delta = deltaY < 0 ? 0.1 : -0.1;
    handleZoomChange(zoom + delta);
  };

  const handleConfirm = async () => {
    if (isApplying) return;
    setIsApplying(true);
    try {
      const file = await renderCroppedImageFile({
        img: image.img,
        targetWidth: spec.targetWidth,
        targetHeight: spec.targetHeight,
        mode,
        zoom,
        offset,
        frameWidth: frameW,
        frameHeight: frameH,
        bgColor: mode === 'contain' ? bgColor : 'transparent',
        fileNameBase: spec.fileNameBase || 'imagen',
      });
      await onConfirm(file);
    } finally {
      setIsApplying(false);
    }
  };

  const isWide = spec.targetWidth / spec.targetHeight > 1.8;
  const isSmallerThanRecommended = imgW < spec.targetWidth || imgH < spec.targetHeight;
  const storeColorHex = spec.storeColor && /^#[0-9a-f]{3,8}$/i.test(spec.storeColor) ? spec.storeColor : '#1b4d3e';

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
      <div
        className={`bg-white rounded-xl border border-slate-200 shadow-2xl w-full ${
          isWide ? 'max-w-xl' : 'max-w-md'
        } overflow-hidden`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-baseline gap-2.5">
            <h3 className="text-sm font-bold text-slate-900">{spec.title}</h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {spec.targetWidth} × {spec.targetHeight}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isApplying}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Interactive Crop Frame */}
          <div className="flex justify-center">
            <div
              ref={frameRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                aspectRatio: `${spec.targetWidth} / ${spec.targetHeight}`,
                backgroundColor: mode === 'contain' && bgColor !== 'transparent' ? bgColor : undefined,
              }}
              className={`relative overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing rounded-lg border border-slate-300 ${
                isWide ? 'w-full' : 'w-full max-w-[300px]'
              } ${
                mode !== 'contain' || bgColor === 'transparent'
                  ? 'bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white'
                  : ''
              }`}
            >
              <img
                src={image.objectUrl}
                alt="Vista previa"
                draggable={false}
                style={{
                  width: `${drawW}px`,
                  height: `${drawH}px`,
                  left: '50%',
                  top: '50%',
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
                className="absolute max-w-none max-h-none pointer-events-none select-none"
              />

              {/* Guía circular para logo */}
              {spec.shape === 'circle' && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="w-full h-full rounded-full shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] ring-2 ring-white/90" />
                </div>
              )}
            </div>
          </div>

          {isSmallerThanRecommended && (
            <p className="text-[11px] text-amber-700 text-center">
              La imagen original ({imgW} × {imgH}) es menor a {spec.targetWidth} × {spec.targetHeight}.
            </p>
          )}

          {/* Mode + Background Row */}
          {spec.allowContain !== false && (
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleModeChange('cover')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'cover'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recortar
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('contain')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'contain'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Encajar
                </button>
              </div>

              {mode === 'contain' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-600 font-medium">Fondo</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBgColor('transparent')}
                      title="Transparente"
                      className={`w-6 h-6 rounded-md border cursor-pointer bg-[linear-gradient(45deg,#cbd5e1_25%,transparent_25%),linear-gradient(-45deg,#cbd5e1_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#cbd5e1_75%),linear-gradient(-45deg,transparent_75%,#cbd5e1_75%)] bg-[length:8px_8px] bg-[position:0_0,0_4px,4px_-4px,-4px_0] bg-white ${
                        bgColor === 'transparent' ? 'ring-2 ring-[#1b4d3e] border-[#1b4d3e]' : 'border-slate-300'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setBgColor('#ffffff')}
                      title="Blanco"
                      className={`w-6 h-6 rounded-md border bg-white cursor-pointer ${
                        bgColor === '#ffffff' ? 'ring-2 ring-[#1b4d3e] border-[#1b4d3e]' : 'border-slate-300'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setBgColor(storeColorHex)}
                      title="Color de la tienda"
                      style={{ backgroundColor: storeColorHex }}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        bgColor === storeColorHex ? 'ring-2 ring-[#1b4d3e] border-white' : 'border-black/15'
                      }`}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              disabled={zoom <= 1}
              aria-label="Alejar"
              className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <IoRemoveOutline className="w-4 h-4" />
            </button>
            <input
              type="range"
              min="1"
              max="3"
              step="0.02"
              value={zoom}
              onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
              className="flex-1 accent-[#1b4d3e] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              disabled={zoom >= 3}
              aria-label="Acercar"
              className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <IoAddOutline className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              Centrar
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isApplying}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isApplying}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-[#1b4d3e] hover:bg-[#164034] rounded-md transition-colors cursor-pointer disabled:opacity-75"
          >
            {isApplying ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Subiendo...</span>
              </>
            ) : (
              'Aplicar'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
