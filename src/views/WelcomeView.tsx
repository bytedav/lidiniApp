import React, { useState, useRef } from 'react';
import { 
  StoreSettings, 
  GroupingMode, 
  LayoutBlock,
  DaySchedule
} from '../types';
import { colorPalette, initialSchedule } from '../mockData';
import { syncStoreSettingsToSupabase } from '../services/storeService';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { 
  IoCheckmarkCircle, 
  IoChevronForwardOutline, 
  IoCopyOutline,
  IoOpenOutline,
  IoSparklesOutline,
  IoCheckmarkOutline
} from '../components/Icons';

interface WelcomeViewProps {
  store: StoreSettings;
  onFinish: (updatedStore: StoreSettings) => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  store,
  onFinish,
}) => {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Step 1: Diseño states (matching image_832c2bcb.png)
  const [primaryColor, setPrimaryColor] = useState(store.primaryColor || '#1e5144');
  const [bannerUrl, setBannerUrl] = useState(store.bannerUrl || '');
  const [logoUrl, setLogoUrl] = useState(store.logoUrl || '');

  // Step 2: Estructura states (matching image_2f8388e3.png)
  const [groupingMode, setGroupingMode] = useState<GroupingMode>(store.groupingMode || 'colapsada');
  const [layoutBlock, setLayoutBlock] = useState<LayoutBlock>(store.layoutBlock || 'horizontal');

  // Step 3: Horarios & Redes states (matching image_c9f96e84.png)
  const [hasBusinessHours, setHasBusinessHours] = useState(store.hasBusinessHours ?? false);
  const [facebookPage, setFacebookPage] = useState(store.facebookPage || '');
  const [instagramUser, setInstagramUser] = useState(store.instagramUser || '');
  const [twitterUser, setTwitterUser] = useState(store.twitterUser || '');
  const [tiktokUser, setTiktokUser] = useState(store.tiktokUser || '');

  // Consolidated store state to accumulate changes
  const [currentStore, setCurrentStore] = useState<StoreSettings>(store);

  const saveCurrentProgress = async (partialUpdates: Partial<StoreSettings>) => {
    setIsSaving(true);
    try {
      const updated = { ...currentStore, ...partialUpdates };
      setCurrentStore(updated);
      await syncStoreSettingsToSupabase(updated.username, partialUpdates);
      const savedMedia = new Set([updated.bannerUrl || '', updated.logoUrl || ''].filter(Boolean));
      for (const url of savedMedia) {
        pendingUploadedMediaRef.current.delete(url);
      }
      return updated;
    } finally {
      setIsSaving(false);
    }
  };

  const handleNextFromStep1 = async (skip: boolean = false) => {
    if (isSaving) return;
    const changed =
      primaryColor !== (currentStore.primaryColor || '#1e5144') ||
      bannerUrl !== (currentStore.bannerUrl || '') ||
      logoUrl !== (currentStore.logoUrl || '');
    if (!skip && changed) {
      await saveCurrentProgress({
        primaryColor,
        bannerUrl,
        logoUrl,
      });
    }
    setCurrentStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextFromStep2 = async (skip: boolean = false) => {
    if (isSaving) return;
    const changed =
      groupingMode !== (currentStore.groupingMode || 'colapsada') ||
      layoutBlock !== (currentStore.layoutBlock || 'horizontal');
    if (!skip && changed) {
      await saveCurrentProgress({
        groupingMode,
        layoutBlock,
      });
    }
    setCurrentStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextFromStep3 = async (skip: boolean = false) => {
    if (isSaving) return;
    const changed =
      hasBusinessHours !== (currentStore.hasBusinessHours ?? false) ||
      facebookPage !== (currentStore.facebookPage || '') ||
      instagramUser !== (currentStore.instagramUser || '') ||
      twitterUser !== (currentStore.twitterUser || '') ||
      tiktokUser !== (currentStore.tiktokUser || '');
    if (!skip && changed) {
      await saveCurrentProgress({
        hasBusinessHours,
        facebookPage,
        instagramUser,
        twitterUser,
        tiktokUser,
      });
    }
    setCurrentStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinishOnboarding = () => {
    onFinish(currentStore);
  };

  const storePublicUrl = `https://lidini.com/${currentStore.username}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(storePublicUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const bannerFileRef = useRef<HTMLInputElement>(null);
  const logoFileRef = useRef<HTMLInputElement>(null);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const pendingUploadedMediaRef = useRef<Set<string>>(new Set());

  const uploadBannerFile = async (readyFile: File) => {
    setIsUploadingBanner(true);
    try {
      const prevPendingBanner =
        bannerUrl &&
        bannerUrl !== (currentStore.bannerUrl || '') &&
        pendingUploadedMediaRef.current.has(bannerUrl)
          ? bannerUrl
          : undefined;
      const res = await uploadImageToR2(readyFile, 'design', prevPendingBanner);
      if (res && res.success && res.url && !res.url.startsWith('blob:') && !res.url.startsWith('data:')) {
        if (prevPendingBanner) {
          pendingUploadedMediaRef.current.delete(prevPendingBanner);
        }
        pendingUploadedMediaRef.current.add(res.url);
        setBannerUrl(res.url);
      } else {
        alert('Error al subir imagen a R2: ' + (res?.error || 'No se pudo subir la portada.'));
      }
    } catch (err: any) {
      console.error('Error al subir banner:', err);
      alert('Error al subir portada a R2: ' + (err?.message || 'Error de red'));
    } finally {
      setIsUploadingBanner(false);
    }
  };

  const uploadLogoFile = async (readyFile: File) => {
    setIsUploadingLogo(true);
    try {
      const prevPendingLogo =
        logoUrl &&
        logoUrl !== (currentStore.logoUrl || '') &&
        pendingUploadedMediaRef.current.has(logoUrl)
          ? logoUrl
          : undefined;
      const res = await uploadImageToR2(readyFile, 'design', prevPendingLogo);
      if (res && res.success && res.url && !res.url.startsWith('blob:') && !res.url.startsWith('data:')) {
        if (prevPendingLogo) {
          pendingUploadedMediaRef.current.delete(prevPendingLogo);
        }
        pendingUploadedMediaRef.current.add(res.url);
        setLogoUrl(res.url);
      } else {
        alert('Error al subir logo a R2: ' + (res?.error || 'No se pudo subir el logo.'));
      }
    } catch (err: any) {
      console.error('Error al subir logo:', err);
      alert('Error al subir logo a R2: ' + (err?.message || 'Error de red'));
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 25 * 1024 * 1024) {
        alert('La imagen no debe superar los 25MB.');
        return;
      }
      await uploadBannerFile(file);
    } finally {
      input.value = '';
    }
  };

  const handleRemoveBanner = () => {
    if (
      bannerUrl &&
      bannerUrl !== (currentStore.bannerUrl || '') &&
      pendingUploadedMediaRef.current.has(bannerUrl)
    ) {
      deleteImageFromR2(bannerUrl);
      pendingUploadedMediaRef.current.delete(bannerUrl);
    }
    setBannerUrl('');
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 25 * 1024 * 1024) {
        alert('La imagen no debe superar los 25MB.');
        return;
      }
      await uploadLogoFile(file);
    } finally {
      input.value = '';
    }
  };

  const handleRemoveLogo = () => {
    if (
      logoUrl &&
      logoUrl !== (currentStore.logoUrl || '') &&
      pendingUploadedMediaRef.current.has(logoUrl)
    ) {
      deleteImageFromR2(logoUrl);
      pendingUploadedMediaRef.current.delete(logoUrl);
    }
    setLogoUrl('');
  };

  return (
    <main className="min-h-screen flex-1 bg-[#f3f7f5] py-8 px-4 sm:px-6 flex flex-col items-center">
      {/* Hidden file inputs for real upload */}
      <input
        type="file"
        ref={bannerFileRef}
        accept="image/*"
        onChange={handleBannerFileChange}
        className="hidden"
      />
      <input
        type="file"
        ref={logoFileRef}
        accept="image/*"
        onChange={handleLogoFileChange}
        className="hidden"
      />

      {/* Stepper Progress */}
      <div className="w-full max-w-2xl mb-6">
        {/* Stepper bar */}
        <div className="grid grid-cols-4 gap-2">
          {[
            { step: 1, label: 'Diseño' },
            { step: 2, label: 'Estructura' },
            { step: 3, label: 'Horarios y Redes' },
            { step: 4, label: '¡Listo!' },
          ].map((item) => (
            <div key={item.step} className="flex flex-col gap-1">
              <div
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  currentStep >= item.step ? 'bg-[#1e5144]' : 'bg-slate-200'
                }`}
              />
              <span
                className={`text-xs font-medium text-center truncate ${
                  currentStep === item.step
                    ? 'text-[#1e5144] font-bold'
                    : currentStep > item.step
                    ? 'text-slate-600'
                    : 'text-slate-400'
                }`}
              >
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Step Container */}
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-[0_4px_30px_rgba(0,0,0,0.05)] border border-slate-100 p-6 sm:p-9 relative">
        {/* ==============================================================
            PASO 1: DISEÑO (matching screenshot image_832c2bcb.png)
            ============================================================== */}
        {currentStep === 1 && (
          <div className="space-y-6 animate-fade-in text-slate-800">
            {/* Header matching image_832c2bcb.png */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                  Diseño
                </h2>
              </div>
            </div>

            {/* Logo e imagen de cabecera */}
            <div>
              <label className="block font-bold text-xs sm:text-sm text-slate-900 mb-3">
                Logo e imagen de cabecera
              </label>

              <div className="relative mb-12">
                {/* Banner Area 1120 x 224 */}
                {bannerUrl ? (
                  <div className="w-full h-40 sm:h-44 rounded-xl overflow-hidden relative border border-slate-200">
                    <img src={bannerUrl} alt="Portada" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={handleRemoveBanner}
                      className="absolute top-2 right-2 px-2.5 py-1 bg-black/60 text-white rounded text-xs hover:bg-black cursor-pointer font-medium"
                    >
                      Quitar portada
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => !isUploadingBanner && bannerFileRef.current?.click()}
                    className="w-full h-40 sm:h-44 bg-[#edf2f7] border border-dashed border-slate-400 rounded-xl flex flex-col items-center justify-center text-slate-600 cursor-pointer hover:bg-slate-200/80 transition-colors"
                  >
                    {isUploadingBanner ? (
                      <div className="w-5 h-5 border-2 border-slate-400 border-t-[#1b4d3e] rounded-full animate-spin" />
                    ) : (
                      <>
                        <span className="text-2xl font-light mb-0.5 text-slate-800">+</span>
                        <span className="text-xs sm:text-sm font-normal text-slate-800">Subir imagen</span>
                        <span className="text-xs text-slate-500 mt-0.5 font-normal">1120 x 224</span>
                      </>
                    )}
                  </div>
                )}

                {/* Overlapping circular logo uploader */}
                <div className="absolute -bottom-8 left-6 sm:left-8">
                  {logoUrl ? (
                    <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-white shadow-md relative bg-white">
                      <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="absolute inset-0 bg-black/50 text-white text-xs font-bold flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => !isUploadingLogo && logoFileRef.current?.click()}
                      className="w-20 h-20 rounded-full bg-white border border-dashed border-slate-400 shadow-sm flex flex-col items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50"
                    >
                      {isUploadingLogo ? (
                        <div className="w-4 h-4 border-2 border-slate-400 border-t-[#1b4d3e] rounded-full animate-spin" />
                      ) : (
                        <>
                          <span className="text-base font-light text-slate-800">+</span>
                          <span className="text-xs text-slate-800 text-center leading-tight">
                            Subir logo<br />600 x 600
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Color principal matching swatches in image_832c2bcb.png */}
            <div>
              <label className="block font-bold text-xs sm:text-sm text-slate-900 mb-2.5">
                Color principal <span className="text-emerald-600 font-bold">*</span>
              </label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {colorPalette.map((col) => {
                  const isSelected = primaryColor === col.hex;
                  return (
                    <button
                      key={col.hex}
                      type="button"
                      onClick={() => setPrimaryColor(col.hex)}
                      style={{ backgroundColor: col.hex }}
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl transition-all cursor-pointer relative ${
                        isSelected
                          ? 'ring-4 ring-[#06b6d4]/40 scale-105 border-2 border-white shadow-sm'
                          : 'hover:scale-105 border border-black/10'
                      }`}
                      title={col.name}
                    />
                  );
                })}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleNextFromStep1(true)}
                disabled={isSaving}
                className="text-xs sm:text-sm text-slate-500 hover:text-slate-800 font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Omitir
              </button>
              <button
                type="button"
                onClick={() => handleNextFromStep1(false)}
                disabled={isSaving}
                aria-busy={isSaving}
                className={`relative overflow-hidden flex items-center justify-center gap-2 min-w-[150px] px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg text-xs sm:text-sm shadow-sm hover:shadow-md active:scale-95 transition-all duration-150 cursor-pointer disabled:cursor-not-allowed ${
                  isSaving ? 'scale-[0.98] opacity-95' : ''
                }`}
              >
                {isSaving && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-btn-shimmer"
                  />
                )}
                {isSaving ? (
                  <span className="relative inline-flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
                    <span className="animate-pulse">Guardando...</span>
                  </span>
                ) : (
                  <span className="relative inline-flex items-center gap-2">
                    <span>Continuar</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ==============================================================
            PASO 2: ESTRUCTURA (matching screenshot image_2f8388e3.png)
            ============================================================== */}
        {currentStep === 2 && (
          <div className="space-y-6 animate-fade-in text-slate-800">
            {/* Header matching image_2f8388e3.png */}
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                Estructura
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Elige la mejor forma de mostrar tus productos.
              </p>
            </div>

            {/* Agrupación */}
            <div>
              <label className="block font-bold text-xs sm:text-sm text-slate-900 mb-2.5">
                Agrupación <span className="text-emerald-600 font-bold">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Fluida */}
                <div
                  onClick={() => setGroupingMode('fluida')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    groupingMode === 'fluida' ? 'border-[#1b4d3e] bg-[#edf2f7]/90 shadow-xs' : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="w-full bg-slate-400 h-2.5 rounded-sm mb-3" />
                  <div className="grid grid-cols-2 gap-2 w-full mb-4">
                    <div className="bg-slate-400 h-12 rounded-sm" />
                    <div className="bg-slate-400 h-12 rounded-sm" />
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-slate-900">Fluida</span>
                  <div className={`w-5 h-5 rounded-full border-2 bg-white mt-2 flex items-center justify-center ${
                    groupingMode === 'fluida' ? 'border-[#1b4d3e]' : 'border-slate-300'
                  }`}>
                    {groupingMode === 'fluida' && <div className="w-2.5 h-2.5 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>

                {/* Colapsada */}
                <div
                  onClick={() => setGroupingMode('colapsada')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    groupingMode === 'colapsada' ? 'border-[#1b4d3e] bg-[#edf2f7]/90 shadow-xs' : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-4">
                    <div className="bg-slate-400 h-4 rounded-sm flex items-center justify-between px-2 text-[9px] text-slate-600">
                      <span className="w-12 h-1 bg-slate-300 rounded" />
                      <span className="text-[8px] text-slate-700">▼</span>
                    </div>
                    <div className="bg-slate-400 h-4 rounded-sm flex items-center justify-between px-2 text-[9px] text-slate-600">
                      <span className="w-12 h-1 bg-slate-300 rounded" />
                      <span className="text-[8px] text-slate-700">▼</span>
                    </div>
                    <div className="bg-slate-400 h-4 rounded-sm flex items-center justify-between px-2 text-[9px] text-slate-600">
                      <span className="w-12 h-1 bg-slate-300 rounded" />
                      <span className="text-[8px] text-slate-700">▼</span>
                    </div>
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-slate-900">Colapsada</span>
                  <div className={`w-5 h-5 rounded-full border-2 bg-white mt-2 flex items-center justify-center ${
                    groupingMode === 'colapsada' ? 'border-[#1b4d3e]' : 'border-slate-300'
                  }`}>
                    {groupingMode === 'colapsada' && <div className="w-2.5 h-2.5 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                La agrupación fluída muestra todas las categorías con sus productos, una debajo de otra. La colapsada sólo enseña la lista de categorías y es ideal si tienes más de 50 productos.
              </p>
            </div>

            {/* Bloque */}
            <div>
              <label className="block font-bold text-xs sm:text-sm text-slate-900 mb-2.5">
                Bloque <span className="text-emerald-600 font-bold">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Vertical */}
                <div
                  onClick={() => setLayoutBlock('vertical')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    layoutBlock === 'vertical' ? 'border-[#1b4d3e] bg-[#edf2f7]/90 shadow-xs' : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="grid grid-cols-3 gap-1.5 w-full mb-4">
                    <div className="bg-slate-400 h-14 rounded-sm flex flex-col justify-end p-0.5">
                      <div className="h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                    <div className="bg-slate-400 h-14 rounded-sm flex flex-col justify-end p-0.5">
                      <div className="h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                    <div className="bg-slate-400 h-14 rounded-sm flex flex-col justify-end p-0.5">
                      <div className="h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-slate-900">Vertical</span>
                  <div className={`w-5 h-5 rounded-full border-2 bg-white mt-2 flex items-center justify-center ${
                    layoutBlock === 'vertical' ? 'border-[#1b4d3e]' : 'border-slate-300'
                  }`}>
                    {layoutBlock === 'vertical' && <div className="w-2.5 h-2.5 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>

                {/* Horizontal */}
                <div
                  onClick={() => setLayoutBlock('horizontal')}
                  className={`bg-[#edf2f7] p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center text-center ${
                    layoutBlock === 'horizontal' ? 'border-[#1b4d3e] bg-[#edf2f7]/90 shadow-xs' : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-1.5 w-full mb-4">
                    <div className="bg-slate-400 h-6 rounded-sm flex items-center p-1">
                      <div className="w-4 h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                    <div className="bg-slate-400 h-6 rounded-sm flex items-center p-1">
                      <div className="w-4 h-4 bg-slate-500/30 rounded-xs" />
                    </div>
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-slate-900">Horizontal</span>
                  <div className={`w-5 h-5 rounded-full border-2 bg-white mt-2 flex items-center justify-center ${
                    layoutBlock === 'horizontal' ? 'border-[#1b4d3e]' : 'border-slate-300'
                  }`}>
                    {layoutBlock === 'horizontal' && <div className="w-2.5 h-2.5 rounded-full bg-[#1b4d3e]" />}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                El diseño vertical está pensado para rubros donde la imagen es central; el horizontal para rubros con muchos productos o donde la descripción es importante.
              </p>
            </div>

            {/* Bottom Actions */}
            <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleNextFromStep2(true)}
                disabled={isSaving}
                className="text-xs sm:text-sm text-slate-500 hover:text-slate-800 font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Omitir
              </button>
              <button
                type="button"
                onClick={() => handleNextFromStep2(false)}
                disabled={isSaving}
                aria-busy={isSaving}
                className={`relative overflow-hidden flex items-center justify-center gap-2 min-w-[150px] px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg text-xs sm:text-sm shadow-sm hover:shadow-md active:scale-95 transition-all duration-150 cursor-pointer disabled:cursor-not-allowed ${
                  isSaving ? 'scale-[0.98] opacity-95' : ''
                }`}
              >
                {isSaving && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-btn-shimmer"
                  />
                )}
                {isSaving ? (
                  <span className="relative inline-flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
                    <span className="animate-pulse">Guardando...</span>
                  </span>
                ) : (
                  <span className="relative inline-flex items-center gap-2">
                    <span>Continuar</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ==============================================================
            PASO 3: HORARIOS Y REDES SOCIALES (matching image_c9f96e84.png)
            ============================================================== */}
        {currentStep === 3 && (
          <div className="space-y-6 animate-fade-in text-slate-800">
            {/* Mi tienda tiene horario de atención matching image_c9f96e84.png */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base text-slate-900">
                  Mi tienda tiene horario de atención
                </h3>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                  <input
                    type="checkbox"
                    checked={hasBusinessHours}
                    onChange={(e) => setHasBusinessHours(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                </label>
              </div>
            </div>

            {/* Redes Sociales matching image_c9f96e84.png */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Redes Sociales
                </h3>
              </div>

              {/* Página de Facebook */}
              <div>
                <label className="block font-semibold text-xs sm:text-sm text-slate-800 mb-1">
                  Página de Facebook
                </label>
                <div className="flex rounded-lg overflow-hidden bg-[#edf2fa] border border-transparent focus-within:border-[#1e5144] focus-within:bg-white">
                  <span className="inline-flex items-center px-3.5 bg-slate-200/80 text-slate-600 font-medium text-xs sm:text-sm select-none border-r border-slate-200">
                    facebook.com/
                  </span>
                  <input
                    type="text"
                    value={facebookPage}
                    onChange={(e) => setFacebookPage(e.target.value)}
                    placeholder="mitienda"
                    className="w-full px-3.5 py-2.5 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Usuario de Instagram */}
              <div>
                <label className="block font-semibold text-xs sm:text-sm text-slate-800 mb-1">
                  Usuario de Instagram
                </label>
                <div className="flex rounded-lg overflow-hidden bg-[#edf2fa] border border-transparent focus-within:border-[#1e5144] focus-within:bg-white">
                  <span className="inline-flex items-center px-3.5 bg-slate-200/80 text-slate-600 font-medium text-xs sm:text-sm select-none border-r border-slate-200">
                    instagram.com/
                  </span>
                  <input
                    type="text"
                    value={instagramUser}
                    onChange={(e) => setInstagramUser(e.target.value)}
                    placeholder="mitienda_oficial"
                    className="w-full px-3.5 py-2.5 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Usuario de Twitter */}
              <div>
                <label className="block font-semibold text-xs sm:text-sm text-slate-800 mb-1">
                  Usuario de Twitter
                </label>
                <div className="flex rounded-lg overflow-hidden bg-[#edf2fa] border border-transparent focus-within:border-[#1e5144] focus-within:bg-white">
                  <span className="inline-flex items-center px-3.5 bg-slate-200/80 text-slate-600 font-medium text-xs sm:text-sm select-none border-r border-slate-200">
                    twitter.com/
                  </span>
                  <input
                    type="text"
                    value={twitterUser}
                    onChange={(e) => setTwitterUser(e.target.value)}
                    placeholder="mitienda"
                    className="w-full px-3.5 py-2.5 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Usuario de TikTok */}
              <div>
                <label className="block font-semibold text-xs sm:text-sm text-slate-800 mb-1">
                  Usuario de TikTok
                </label>
                <div className="flex rounded-lg overflow-hidden bg-[#edf2fa] border border-transparent focus-within:border-[#1e5144] focus-within:bg-white">
                  <span className="inline-flex items-center px-3.5 bg-slate-200/80 text-slate-600 font-medium text-xs sm:text-sm select-none border-r border-slate-200">
                    tiktok.com/
                  </span>
                  <input
                    type="text"
                    value={tiktokUser}
                    onChange={(e) => setTiktokUser(e.target.value)}
                    placeholder="@mitienda"
                    className="w-full px-3.5 py-2.5 bg-transparent text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleNextFromStep3(true)}
                disabled={isSaving}
                className="text-xs sm:text-sm text-slate-500 hover:text-slate-800 font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Omitir
              </button>
              <button
                type="button"
                onClick={() => handleNextFromStep3(false)}
                disabled={isSaving}
                aria-busy={isSaving}
                className={`relative overflow-hidden flex items-center justify-center gap-2 min-w-[150px] px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg text-xs sm:text-sm shadow-sm hover:shadow-md active:scale-95 transition-all duration-150 cursor-pointer disabled:cursor-not-allowed ${
                  isSaving ? 'scale-[0.98] opacity-95' : ''
                }`}
              >
                {isSaving && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-btn-shimmer"
                  />
                )}
                {isSaving ? (
                  <span className="relative inline-flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
                    <span className="animate-pulse">Guardando...</span>
                  </span>
                ) : (
                  <span className="relative inline-flex items-center gap-2">
                    <span>Continuar</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ==============================================================
            PASO 4: ¡TODO LISTO! (Resumen & Acceso al Panel)
            ============================================================== */}
        {currentStep === 4 && (
          <div className="space-y-6 text-center animate-fade-in text-slate-800 py-3">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#1e5144] flex items-center justify-center mx-auto text-3xl shadow-sm">
              <IoCheckmarkOutline className="w-10 h-10 stroke-[3]" />
            </div>

            <div>
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                ¡Tu tienda {currentStore.businessName} está lista!
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-2 max-w-md mx-auto">
                Ahora puedes empezar a cargar tus productos y recibir pedidos por WhatsApp.
              </p>
            </div>

            {/* Public Store Link Card */}
            <div className="bg-[#eff5f2] border border-emerald-200/80 rounded-xl p-4 sm:p-5 text-left space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Tu enlace de tienda pública
              </span>
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 truncate">
                  {storePublicUrl}
                </div>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  <IoCopyOutline className="w-4 h-4" />
                  <span>{copiedLink ? '¡Copiado!' : 'Copiar'}</span>
                </button>
              </div>
            </div>

            {/* Final CTA Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleFinishOnboarding}
                className="w-full py-3.5 bg-[#1b4d3e] hover:bg-[#164034] active:bg-[#12332b] text-white font-bold rounded-xl text-sm sm:text-base shadow-sm transition-colors cursor-pointer"
              >
                Ir a mi Panel de Control
              </button>
            </div>
          </div>
        )}
      </div>

    </main>
  );
};
