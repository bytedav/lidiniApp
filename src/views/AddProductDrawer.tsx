import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Product, ProductVariant } from '../types';
import { availableBadges } from '../mockData';
import {
  IoCloseOutline,
  IoAddOutline,
  IoEyeOutline,
  IoEyeOffOutline,
  IoChevronDownOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoTrashOutline,
  IoAlertCircleOutline,
  IoArrowBackOutline,
  IoRemoveOutline,
  IoCheckmarkOutline,
  IoRefreshOutline,
} from '../components/Icons';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { useUnsavedChanges, useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { notifyAction } from '../components/ActionToast';

const generateAutoBarcode = (): string => {
  const timePart = String(Date.now()).slice(-6);
  const randPart = String(Math.floor(100 + Math.random() * 900));
  const base12 = `200${timePart}${randPart}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(base12[i], 10);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
};

const CameraPlusIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M14.5 4h-5L7.8 6.5H5a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a2 2 0 0 0-2-2h-2.8L14.5 4Z" />
    <circle cx="12" cy="13" r="3.2" />
    <path d="M18.5 3.5v4M16.5 5.5h4" />
  </svg>
);

interface AddProductDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onAddProduct: (product: Product) => Promise<any> | void;
  existingCategories?: string[];
  initialProduct?: Product | null;
  isDuplicating?: boolean;
  isLimitReached?: boolean;
  effectiveLimit?: number | null;
}

type MoreOptionsPage = 'menu' | 'variants' | 'dimensions' | 'codes';

export const AddProductDrawer: React.FC<AddProductDrawerProps> = ({
  isOpen,
  onClose,
  onAddProduct,
  existingCategories = [],
  initialProduct,
  isDuplicating = false,
  isLimitReached = false,
  effectiveLimit,
}) => {
  const isCreatingNew = !initialProduct || isDuplicating;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [previousPrice, setPreviousPrice] = useState('');
  const [category, setCategory] = useState(
    initialProduct?.category || (existingCategories.length > 0 ? existingCategories[0] : '')
  );
  const [isAvailable, setIsAvailable] = useState('Disponible:');
  const [hasStock, setHasStock] = useState(false);
  const [stockQuantity, setStockQuantity] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [selectedBadges, setSelectedBadges] = useState<string[]>(
    initialProduct ? initialProduct.badges || [] : ['Nuevo']
  );

  // Dimensions state
  const [weight, setWeight] = useState('');
  const [depth, setDepth] = useState('');
  const [height, setHeight] = useState('');
  const [width, setWidth] = useState('');

  // Barcode / SKU state (Caja POS)
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');

  // Multi-image state
  const [images, setImages] = useState<string[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const pendingUploadedImagesRef = useRef<Set<string>>(new Set());

  // Variants state & toggle
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [variantsEnabled, setVariantsEnabled] = useState(false);
  const [collapsedVariants, setCollapsedVariants] = useState<Record<string, boolean>>({});

  // Inline Categoría combobox state
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const categoryComboboxRef = useRef<HTMLDivElement>(null);
  const categoryInputRef = useRef<HTMLInputElement>(null);

  // Más opciones modal/bottom-sheet state
  const [showMoreOptionsModal, setShowMoreOptionsModal] = useState(false);
  const [moreOptionsPage, setMoreOptionsPage] = useState<MoreOptionsPage>('menu');

  // Dirty state tracking for close confirmation modal
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { requestLeave } = useUnsavedChanges();
  const formRef = useRef<HTMLFormElement>(null);

  const cleanupPendingUnsavedImages = () => {
    if (pendingUploadedImagesRef.current.size === 0) return;
    const savedSet = new Set([
      ...(initialProduct?.images || []),
      ...(initialProduct?.imageUrl ? [initialProduct.imageUrl] : []),
    ]);
    for (const url of pendingUploadedImagesRef.current) {
      if (url && !savedSet.has(url)) {
        deleteImageFromR2(url);
      }
    }
    pendingUploadedImagesRef.current.clear();
  };

  useUnsavedGuard({
    isDirty,
    save: async () => {
      const form = formRef.current;
      if (!form) return false;
      if (!form.reportValidity()) return false;
      return await performSave();
    },
    discard: () => {
      cleanupPendingUnsavedImages();
      setIsDirty(false);
    },
  });

  // Load product if editing or reset when creating
  useEffect(() => {
    setSaveError(null);
    setShowMoreOptionsModal(false);
    setMoreOptionsPage('menu');
    setIsCategoryMenuOpen(false);
    setCategorySearchQuery('');
    setActivePreviewIdx(0);
    pendingUploadedImagesRef.current.clear();

    if (initialProduct) {
      setName(initialProduct.name || '');
      setDescription(initialProduct.description || '');
      setPrice(initialProduct.price !== undefined ? initialProduct.price.toString() : '');
      setPreviousPrice(
        initialProduct.previousPrice !== undefined ? initialProduct.previousPrice.toString() : ''
      );
      setCategory(
        initialProduct.category || (existingCategories.length > 0 ? existingCategories[0] : '')
      );
      setIsAvailable(
        initialProduct.productType || (initialProduct.isAvailable ? 'Disponible:' : 'Sin stock:')
      );
      const isManaged =
        Boolean(initialProduct.manageStock) ||
        (Boolean(initialProduct.hasStock) &&
          typeof initialProduct.stockQuantity === 'number' &&
          initialProduct.stockQuantity > 0);
      setHasStock(isManaged);
      setStockQuantity(
        isManaged && initialProduct.stockQuantity !== undefined
          ? initialProduct.stockQuantity.toString()
          : ''
      );
      setIsFeatured(initialProduct.isFeatured || false);
      setSelectedBadges(initialProduct.badges || []);
      setWeight(initialProduct.weight || '');
      setDepth(initialProduct.depth || '');
      setHeight(initialProduct.height || '');
      setWidth(initialProduct.width || '');
      setSku(initialProduct.sku || '');
      setBarcode(
        isDuplicating
          ? generateAutoBarcode()
          : initialProduct.barcode?.trim() || generateAutoBarcode()
      );

      const rawImgs = Array.isArray(initialProduct.images) ? initialProduct.images : [];
      const cleanImgs = rawImgs.filter(
        (img) =>
          typeof img === 'string' &&
          img.trim() &&
          !img.startsWith('blob:') &&
          !img.startsWith('data:')
      );
      if (cleanImgs.length > 0) {
        setImages(cleanImgs);
      } else if (
        initialProduct.imageUrl &&
        typeof initialProduct.imageUrl === 'string' &&
        !initialProduct.imageUrl.startsWith('blob:') &&
        !initialProduct.imageUrl.startsWith('data:')
      ) {
        setImages([initialProduct.imageUrl.trim()]);
      } else {
        setImages([]);
      }

      if (initialProduct.variants && initialProduct.variants.length > 0) {
        const now = Date.now();
        const normalizedVariants = initialProduct.variants.map((v, vIdx) => ({
          ...v,
          ...(isDuplicating ? { id: `v-${now}-${vIdx}` } : {}),
          options: (v.options || []).map((o, oIdx) => {
            const tracksOpt =
              o.manageStock !== undefined
                ? Boolean(o.manageStock)
                : Boolean(o.hasStock) && typeof o.stockQuantity === 'number';
            return {
              ...o,
              ...(isDuplicating ? { id: `opt-${now}-${vIdx}-${oIdx}` } : {}),
              manageStock: tracksOpt,
              hasStock: tracksOpt ? (typeof o.stockQuantity === 'number' ? o.stockQuantity > 0 : true) : true,
            };
          }),
        }));
        setVariants(normalizedVariants);
        setVariantsEnabled(true);
        const defaultCollapsedMap: Record<string, boolean> = {};
        normalizedVariants.forEach((v) => {
          defaultCollapsedMap[v.id] = true;
        });
        setCollapsedVariants(defaultCollapsedMap);
      } else {
        setVariants([]);
        setVariantsEnabled(false);
        setCollapsedVariants({});
      }
      setIsDirty(false);
    } else {
      setName('');
      setDescription('');
      setPrice('');
      setPreviousPrice('');
      setCategory(existingCategories.length > 0 ? existingCategories[0] : '');
      setIsAvailable('Disponible:');
      setHasStock(false);
      setStockQuantity('');
      setIsFeatured(false);
      setSelectedBadges(['Nuevo']);
      setWeight('');
      setDepth('');
      setHeight('');
      setWidth('');
      setSku('');
      setBarcode(generateAutoBarcode());
      setImages([]);
      setVariants([]);
      setVariantsEnabled(false);
      setCollapsedVariants({});
      setIsDirty(false);
    }
  }, [initialProduct, isDuplicating, isOpen]);

  useEffect(() => {
    if (!isCategoryMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        categoryComboboxRef.current &&
        !categoryComboboxRef.current.contains(event.target as Node)
      ) {
        setIsCategoryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isCategoryMenuOpen]);

  const savedCategoryList = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of existingCategories) {
      const clean = (c || '').trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    }
    return Array.from(map.values());
  }, [existingCategories]);

  const trimmedCategory = category.trim();
  const hasExactSavedCategory = savedCategoryList.some(
    (c) => c.toLowerCase() === trimmedCategory.toLowerCase()
  );
  const filteredCategoryOptions = useMemo(() => {
    const q = categorySearchQuery.trim().toLowerCase();
    if (!q) return savedCategoryList;
    return savedCategoryList.filter((c) => c.toLowerCase().includes(q));
  }, [savedCategoryList, categorySearchQuery]);

  if (!isOpen) return null;

  const handleRequestClose = () => requestLeave(onClose);

  const handleToggleBadge = (badgeLabel: string) => {
    setIsDirty(true);
    if (selectedBadges.includes(badgeLabel)) {
      setSelectedBadges(selectedBadges.filter((b) => b !== badgeLabel));
    } else if (selectedBadges.length < 3) {
      setSelectedBadges([...selectedBadges, badgeLabel]);
    }
  };

  const handleAddImage = () => {
    fileInputRef.current?.click();
  };

  const uploadProductImageFile = async (readyFile: File) => {
    setIsDirty(true);
    setIsUploadingImage(true);
    try {
      const res = await uploadImageToR2(readyFile, 'products');
      if (
        res &&
        res.success &&
        res.url &&
        !res.url.startsWith('blob:') &&
        !res.url.startsWith('data:')
      ) {
        pendingUploadedImagesRef.current.add(res.url);
        setImages((prev) => {
          const next = [...prev, res.url];
          setActivePreviewIdx(next.length - 1);
          return next;
        });
      } else {
        const msg = res?.error || 'No se pudo completar la subida de la imagen.';
        setSaveError(msg);
        notifyAction(msg, 'error');
      }
    } catch (err: any) {
      console.error('Error subiendo imagen a R2:', err);
      const msg = err?.message || 'Error de red al subir la imagen.';
      setSaveError(msg);
      notifyAction(msg, 'error');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = Array.from(input.files || []);
    if (files.length === 0) return;
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera los 25MB permitidos.`, 'error');
          continue;
        }
        await uploadProductImageFile(file);
      }
    } finally {
      input.value = '';
    }
  };

  const handlePhotoDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingPhoto(false);
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        notifyAction(`"${file.name}" supera los 25MB permitidos.`, 'error');
        continue;
      }
      await uploadProductImageFile(file);
    }
  };

  const handleRemoveImage = (index: number) => {
    setIsDirty(true);
    const targetImage = images[index];
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setActivePreviewIdx((curr) => Math.max(0, Math.min(curr, next.length - 1)));
      return next;
    });
    if (targetImage && pendingUploadedImagesRef.current.has(targetImage)) {
      pendingUploadedImagesRef.current.delete(targetImage);
      deleteImageFromR2(targetImage);
    }
  };

  const handleAddOption = (variantIndex: number) => {
    setIsDirty(true);
    const updated = [...variants];
    updated[variantIndex].options.push({
      id: `opt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: '',
      price: 0,
      hasStock: true,
      manageStock: false,
      stockQuantity: undefined,
      visible: true,
    });
    setVariants(updated);
  };

  const handleRemoveOption = (variantIndex: number, optionIndex: number) => {
    setIsDirty(true);
    const updated = [...variants];
    updated[variantIndex].options.splice(optionIndex, 1);
    setVariants(updated);
  };

  const handleToggleVariantCollapse = (variantId: string) => {
    setCollapsedVariants((prev) => ({
      ...prev,
      [variantId]: !prev[variantId],
    }));
  };

  const handleAddVariant = () => {
    setIsDirty(true);
    const newVariantId = `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setVariants((prev) => [
      ...prev,
      {
        id: newVariantId,
        title: '',
        isRequired: true,
        selectionType: 'una',
        options: [
          {
            id: `opt-${Date.now()}-1`,
            name: '',
            price: 0,
            hasStock: true,
            manageStock: false,
            stockQuantity: undefined,
            visible: true,
          },
        ],
      },
    ]);
    setCollapsedVariants((prev) => ({
      ...prev,
      [newVariantId]: false,
    }));
  };

  const handleToggleVariantsSwitch = (nextChecked: boolean) => {
    setVariantsEnabled(nextChecked);
    setIsDirty(true);
    if (nextChecked && variants.length === 0) {
      handleAddVariant();
    }
  };

  const parsedQty = stockQuantity === '' ? 0 : Math.max(0, parseInt(stockQuantity, 10) || 0);
  const handleStepStock = (delta: number) => {
    const next = Math.max(0, parsedQty + delta);
    setStockQuantity(String(next));
    setIsDirty(true);
  };

  const performSave = async (): Promise<boolean> => {
    if (isSaving) return false;
    setSaveError(null);
    if (isCreatingNew && isLimitReached) {
      setSaveError(
        `Has alcanzado el límite de ${effectiveLimit || ''} productos de tu plan. No puedes agregar más productos sin ampliar tu plan.`
      );
      return false;
    }

    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const cleanedVariants = variantsEnabled
      ? variants
          .map((v, vIdx) => ({
            ...v,
            id: isDuplicating ? `v-${now}-${rand}-${vIdx}` : v.id,
            title: v.title.trim(),
            options: v.options
              .filter((o) => o.name.trim().length > 0 || o.price > 0)
              .map((o, oIdx) => {
                const tracksOpt = Boolean(o.manageStock);
                const optQty =
                  tracksOpt && o.stockQuantity !== undefined && o.stockQuantity !== null
                    ? Number(o.stockQuantity)
                    : undefined;
                return {
                  ...o,
                  id: isDuplicating ? `opt-${now}-${rand}-${vIdx}-${oIdx}` : o.id,
                  name: o.name.trim(),
                  manageStock: tracksOpt,
                  stockQuantity: optQty,
                  hasStock: tracksOpt ? (optQty !== undefined ? optQty > 0 : true) : true,
                };
              }),
          }))
          .filter((v) => v.title.length > 0 || v.options.length > 0)
      : [];

    const cleanImgs = images.filter(
      (img) =>
        typeof img === 'string' &&
        img.trim() &&
        !img.startsWith('blob:') &&
        !img.startsWith('data:')
    );

    const isConsult = isAvailable === 'A consultar:';
    const isOutOfStock = isAvailable === 'Sin stock:';
    const hideStockControl = isConsult || isOutOfStock;
    const parsedPrice = parseFloat(price);
    const parsedPrevPrice = previousPrice.trim() !== '' ? parseFloat(previousPrice) : undefined;

    const newProduct: Product = {
      id: !isCreatingNew && initialProduct?.id ? initialProduct.id : `prod-${now}-${rand}`,
      name: name.trim() || 'Nuevo Producto',
      price: isConsult ? 0 : Number.isFinite(parsedPrice) ? parsedPrice : 0,
      previousPrice:
        isAvailable === 'Promocional:' &&
        parsedPrevPrice !== undefined &&
        Number.isFinite(parsedPrevPrice)
          ? parsedPrevPrice
          : undefined,
      category: category.trim() || 'General',
      description,
      imageUrl: cleanImgs[0] || '',
      images: cleanImgs,
      productType: isAvailable,
      isAvailable:
        isAvailable === 'Disponible:' ||
        isAvailable === 'Promocional:' ||
        isAvailable === 'Variante:',
      hasStock: hideStockControl
        ? false
        : hasStock && !(stockQuantity !== '' && parseInt(stockQuantity, 10) === 0),
      stockQuantity: hideStockControl
        ? undefined
        : hasStock && stockQuantity !== '' && !isNaN(parseInt(stockQuantity, 10))
          ? parseInt(stockQuantity, 10)
          : undefined,
      manageStock: hideStockControl
        ? false
        : hasStock && stockQuantity !== '' && !isNaN(parseInt(stockQuantity, 10)),
      isFeatured,
      badges: selectedBadges,
      variants: cleanedVariants,
      weight,
      depth,
      height,
      width,
      sku: sku.trim() || undefined,
      barcode: barcode.trim() || generateAutoBarcode(),
    };

    setIsSaving(true);
    try {
      await Promise.resolve(onAddProduct(newProduct));
      const keptSet = new Set(cleanImgs);
      for (const pendingUrl of pendingUploadedImagesRef.current) {
        if (!keptSet.has(pendingUrl)) {
          deleteImageFromR2(pendingUrl);
        }
      }
      pendingUploadedImagesRef.current.clear();
      setIsDirty(false);
      onClose();
      return true;
    } catch (err: any) {
      setSaveError(
        err?.message ||
          'No se pudo guardar el producto. Verifica tu sesión o conexión e intenta nuevamente.'
      );
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSave();
  };

  const hideStockSection = isAvailable === 'A consultar:' || isAvailable === 'Sin stock:';
  const viewTitle = isDuplicating
    ? 'Duplicar producto'
    : initialProduct
      ? 'Editar producto'
      : 'Nuevo producto';

  const dimensionsSummary =
    weight || depth || height || width
      ? [weight ? `${weight} kg` : '', depth && height && width ? `${depth}×${height}×${width} cm` : '']
          .filter(Boolean)
          .join(' · ')
      : 'Opcional';

  const codesSummary =
    sku || barcode
      ? [barcode ? `Cód.: ${barcode}` : '', sku ? `SKU: ${sku}` : ''].filter(Boolean).join(' · ')
      : 'Código automático';

  const variantsSummary =
    variantsEnabled && variants.length > 0
      ? `${variants.length} ${variants.length === 1 ? 'grupo' : 'grupos'}`
      : 'Opcional';

  const moreOptionsSummary = [
    variantsEnabled && variants.length > 0
      ? `${variants.length} ${variants.length === 1 ? 'variante' : 'variantes'}`
      : 'Variantes',
    weight || depth || height || width ? 'Dimensiones' : 'Peso y dimensiones',
    barcode.trim() ? `Cód.: ${barcode.trim()}` : 'Código automático',
  ].join(' · ');

  const previewImageUrl = images[activePreviewIdx] || images[0] || '';

  return (
    <div className="fixed inset-0 z-[105] bg-white flex flex-col overflow-hidden md:static md:inset-auto md:z-auto md:flex-1 md:min-h-0 md:bg-white md:rounded-2xl md:border md:border-slate-200/80 md:overflow-hidden animate-fade-in">
      <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        {/* Top Action Header: Desktop (Title + Cancelar / Guardar) & Mobile (<- Title | Guardar) */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200/80 shrink-0">
          {/* Mobile Header */}
          <div className="flex md:hidden items-center justify-between h-14 px-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleRequestClose}
                className="p-1.5 -ml-1.5 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                aria-label="Volver"
              >
                <IoArrowBackOutline className="w-5 h-5" />
              </button>
              <h2 className="text-base font-bold text-slate-900 truncate">{viewTitle}</h2>
            </div>

            <button
              type="submit"
              disabled={isSaving || (isCreatingNew && isLimitReached)}
              className="text-sm font-semibold text-[#1b4d3e] hover:text-[#153e32] disabled:opacity-50 cursor-pointer px-2 py-1 rounded-lg"
            >
              {isSaving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>

          {/* Desktop Header */}
          <div className="hidden md:flex items-center justify-between h-[72px] px-8">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">{viewTitle}</h2>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleRequestClose}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving || (isCreatingNew && isLimitReached)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold transition-colors shadow-2xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSaving ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  'Guardar'
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5 pb-12 sm:px-8 sm:py-8">
          <div className="max-w-5xl mx-auto space-y-5">
            {/* Limit Reached Warning */}
            {!initialProduct && isLimitReached && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-amber-900">
                <IoAlertCircleOutline className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-xs sm:text-sm">Límite de productos alcanzado</p>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Tu plan actual permite hasta {effectiveLimit} productos y ya alcanzaste el máximo. Mejora tu plan para seguir publicando.
                  </p>
                </div>
              </div>
            )}

            {/* Save Error Alert */}
            {saveError && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-rose-800 text-xs sm:text-sm">
                <IoAlertCircleOutline className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}

            {/* 2-Column Split on Desktop, 1-Column Stack on Mobile */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-10 items-start">
              {/* Left Column: Photo Uploader */}
              <div className="md:col-span-5 space-y-3">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  multiple
                  onChange={handleImageFileChange}
                  className="hidden"
                />

                {images.length === 0 ? (
                  <button
                    type="button"
                    onClick={handleAddImage}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingPhoto(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingPhoto(false);
                    }}
                    onDrop={handlePhotoDrop}
                    disabled={isUploadingImage}
                    className={`w-full h-44 md:aspect-square md:h-auto rounded-2xl flex flex-col items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 border ${
                      isDraggingPhoto
                        ? 'bg-[#ecfdf5] border-[#1b4d3e] border-dashed'
                        : 'bg-[#f4f4f5] hover:bg-[#ececee] border-transparent hover:border-slate-200'
                    }`}
                  >
                    {isUploadingImage ? (
                      <div className="w-7 h-7 border-2 border-slate-300 border-t-[#1b4d3e] rounded-full animate-spin" />
                    ) : (
                      <CameraPlusIcon className="w-7 h-7 text-slate-800" />
                    )}
                    <span className="text-sm font-bold text-slate-900">
                      {isUploadingImage ? 'Subiendo foto...' : 'Agregar fotos'}
                    </span>
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingPhoto(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingPhoto(false);
                      }}
                      onDrop={handlePhotoDrop}
                      className={`relative w-full h-56 md:aspect-square md:h-auto rounded-2xl bg-[#f4f4f5] border overflow-hidden flex items-center justify-center p-4 transition-colors ${
                        isDraggingPhoto ? 'border-[#1b4d3e] bg-[#ecfdf5]' : 'border-slate-200/80'
                      }`}
                    >
                      <img
                        src={previewImageUrl}
                        alt={name || 'Foto del producto'}
                        className="max-w-full max-h-full object-contain rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(activePreviewIdx)}
                        className="absolute top-3 right-3 p-2 rounded-xl bg-white/95 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200/90 shadow-xs cursor-pointer transition-colors"
                        title="Eliminar foto"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Multi-image Thumbnail Strip */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {images.map((imgUrl, idx) => (
                        <div
                          key={`${imgUrl}-${idx}`}
                          onClick={() => setActivePreviewIdx(idx)}
                          className={`relative w-14 h-14 rounded-xl overflow-hidden border bg-white cursor-pointer group transition-all ${
                            idx === activePreviewIdx
                              ? 'border-[#1b4d3e] ring-2 ring-[#1b4d3e]/20'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <img
                            src={imgUrl}
                            alt={`Miniatura ${idx + 1}`}
                            className="w-full h-full object-contain p-0.5"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveImage(idx);
                            }}
                            className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-slate-900/80 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            title="Quitar imagen"
                          >
                            <IoCloseOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={handleAddImage}
                        disabled={isUploadingImage}
                        className="w-14 h-14 rounded-xl bg-[#f4f4f5] hover:bg-slate-200/80 border border-dashed border-slate-300 flex items-center justify-center text-slate-600 cursor-pointer transition-colors disabled:opacity-50"
                        title="Agregar otra foto"
                      >
                        {isUploadingImage ? (
                          <div className="w-4 h-4 border-2 border-slate-300 border-t-[#1b4d3e] rounded-full animate-spin" />
                        ) : (
                          <IoAddOutline className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-xs text-slate-400">
                  Tamaño recomendado 600x600 · Arrastra o sube varias fotos
                </p>
              </div>

              {/* Right Column: Main Product Form Fields */}
              <div className="md:col-span-7 space-y-4">
                {/* 1. Nombre del producto */}
                <div>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Nombre del producto"
                    className="w-full px-4 py-3 bg-white rounded-xl border border-slate-300 focus:border-[#1b4d3e] focus:ring-2 focus:ring-[#1b4d3e]/10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                    required
                  />
                </div>

                {/* 2. Descripción */}
                <div>
                  <textarea
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Descripción"
                    rows={2}
                    maxLength={1400}
                    className="w-full px-4 py-3 bg-white rounded-xl border border-slate-300 focus:border-[#1b4d3e] focus:ring-2 focus:ring-[#1b4d3e]/10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all resize-y min-h-[50px]"
                  />
                </div>

                {/* 3. Tipo y Precio por unidad (+ Precio original si Promocional) */}
                <div className="space-y-3">
                  <div
                    className={
                      isAvailable !== 'Promocional:' && isAvailable !== 'A consultar:'
                        ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                        : ''
                    }
                  >
                    <div className="relative flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-4 py-3 transition-all">
                      <span className="text-xs font-semibold text-slate-400 mr-2 shrink-0">
                        Tipo
                      </span>
                      <select
                        value={isAvailable}
                        onChange={(e) => {
                          setIsAvailable(e.target.value);
                          setIsDirty(true);
                        }}
                        aria-label="Tipo y disponibilidad del producto"
                        className="w-full min-w-0 bg-transparent text-sm font-medium text-slate-900 outline-none cursor-pointer appearance-none pr-6"
                      >
                        <option value="Disponible:">Disponible</option>
                        <option value="Promocional:">Promocional</option>
                        <option value="A consultar:">A consultar</option>
                        <option value="Sin stock:">Sin stock</option>
                        <option value="Variante:">Variante</option>
                        <option value="Oculto:">Oculto</option>
                      </select>
                      <IoChevronDownOutline className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3.5" />
                    </div>

                    {isAvailable !== 'Promocional:' && isAvailable !== 'A consultar:' && (
                      <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-4 py-3 transition-all">
                        {price !== '' && (
                          <span className="text-sm font-medium text-slate-500 mr-1.5 shrink-0">
                            S/
                          </span>
                        )}
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={price}
                          onChange={(e) => {
                            setPrice(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Precio por unidad"
                          className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none tabular-nums"
                          required
                        />
                      </div>
                    )}
                  </div>

                  {isAvailable === 'Promocional:' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-fade-in">
                      <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-4 py-3 transition-all">
                        {price !== '' && (
                          <span className="text-sm font-medium text-slate-500 mr-1.5 shrink-0">
                            S/
                          </span>
                        )}
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={price}
                          onChange={(e) => {
                            setPrice(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Precio promocional"
                          className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none tabular-nums"
                          required
                        />
                      </div>

                      <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-4 py-3 transition-all">
                        {previousPrice !== '' && (
                          <span className="text-sm font-medium text-slate-500 mr-1.5 shrink-0">
                            S/
                          </span>
                        )}
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={previousPrice}
                          onChange={(e) => {
                            setPreviousPrice(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Precio original (tachado)"
                          className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none tabular-nums"
                          required
                        />
                      </div>
                    </div>
                  )}

                  {isAvailable === 'A consultar:' && (
                    <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                      El precio se muestra como <strong>A consultar</strong> (se coordina con el cliente).
                    </div>
                  )}
                </div>

                {/* 4. Categoría (seleccionar, cambiar o crear nueva directamente aquí) */}
                <div ref={categoryComboboxRef} className="relative">
                  <div
                    className={`flex items-center gap-1.5 bg-white rounded-xl border px-4 py-3 transition-all ${
                      isCategoryMenuOpen
                        ? 'border-[#1b4d3e] ring-2 ring-[#1b4d3e]/10'
                        : 'border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10'
                    }`}
                  >
                    <input
                      ref={categoryInputRef}
                      type="text"
                      value={category}
                      onFocus={() => {
                        setCategorySearchQuery('');
                        setIsCategoryMenuOpen(true);
                      }}
                      onClick={() => setIsCategoryMenuOpen(true)}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        setCategorySearchQuery(e.target.value);
                        setIsCategoryMenuOpen(true);
                        setIsDirty(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && isCategoryMenuOpen) {
                          e.preventDefault();
                          setIsCategoryMenuOpen(false);
                        } else if (e.key === 'Escape') {
                          setIsCategoryMenuOpen(false);
                        }
                      }}
                      placeholder="Categoría (elige o escribe una nueva)"
                      aria-label="Categoría del producto"
                      className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                    />

                    {trimmedCategory && !hasExactSavedCategory && (
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#ecfdf5] text-[#1b4d3e] text-[11px] font-semibold">
                        Nueva
                      </span>
                    )}

                    {category !== '' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCategory('');
                          setCategorySearchQuery('');
                          setIsCategoryMenuOpen(true);
                          setIsDirty(true);
                          categoryInputRef.current?.focus();
                        }}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
                        title="Cambiar o limpiar categoría"
                        aria-label="Limpiar categoría"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setCategorySearchQuery('');
                        setIsCategoryMenuOpen((prev) => !prev);
                      }}
                      className="p-1 -mr-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
                      title="Ver categorías"
                      aria-label="Ver categorías"
                    >
                      <IoChevronDownOutline
                        className={`w-4 h-4 transition-transform ${
                          isCategoryMenuOpen ? 'rotate-180 text-[#1b4d3e]' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {isCategoryMenuOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden animate-fade-in">
                      {trimmedCategory && !hasExactSavedCategory && (
                        <button
                          type="button"
                          onClick={() => {
                            setCategory(trimmedCategory);
                            setCategorySearchQuery('');
                            setIsCategoryMenuOpen(false);
                            setIsDirty(true);
                          }}
                          className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-[#1b4d3e] bg-[#ecfdf5]/70 hover:bg-[#ecfdf5] border-b border-slate-100 text-left cursor-pointer transition-colors"
                        >
                          <IoAddOutline className="w-4 h-4 shrink-0" />
                          <span className="truncate">Crear categoría “{trimmedCategory}”</span>
                        </button>
                      )}

                      {filteredCategoryOptions.length > 0 ? (
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                          {filteredCategoryOptions.map((catItem) => {
                            const selected =
                              catItem.trim().toLowerCase() === trimmedCategory.toLowerCase();
                            return (
                              <button
                                key={catItem}
                                type="button"
                                onClick={() => {
                                  setCategory(catItem);
                                  setCategorySearchQuery('');
                                  setIsCategoryMenuOpen(false);
                                  setIsDirty(true);
                                }}
                                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm text-left cursor-pointer transition-colors ${
                                  selected
                                    ? 'bg-[#ecfdf5] text-[#1b4d3e] font-semibold'
                                    : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <span className="truncate">{catItem}</span>
                                {selected && <IoCheckmarkOutline className="w-4 h-4 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        !trimmedCategory && (
                          <div className="px-3.5 py-3 text-xs text-slate-500">
                            Aún no tienes categorías. Escribe arriba el nombre para crear la primera.
                          </div>
                        )
                      )}

                      {(trimmedCategory === '' || hasExactSavedCategory) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCategory('');
                            setCategorySearchQuery('');
                            setIsCategoryMenuOpen(true);
                            setIsDirty(true);
                            categoryInputRef.current?.focus();
                          }}
                          className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-[#1b4d3e] hover:bg-slate-50 border-t border-slate-100 text-left cursor-pointer transition-colors"
                        >
                          <IoAddOutline className="w-4 h-4 shrink-0" />
                          <span>Agregar nueva categoría</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 5. Destacar producto (primer plano) */}
                <div className="flex items-center justify-between gap-4 py-1">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">Destacar producto</div>
                    <div className="text-xs text-slate-500">
                      Aparecerá primero en tu tienda pública
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(e) => {
                        setIsFeatured(e.target.checked);
                        setIsDirty(true);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-5 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1b4d3e]" />
                  </label>
                </div>

                {/* 6. Insignias (primer plano - hasta 3) */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">Insignias</span>
                    <span className="text-xs text-slate-400">
                      {selectedBadges.length}/3 seleccionadas · opcional
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableBadges.map((badge) => {
                      const isSelected = selectedBadges.includes(badge.label);
                      return (
                        <button
                          key={badge.id}
                          type="button"
                          onClick={() => handleToggleBadge(badge.label)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span>{badge.emoji}</span>
                          <span>{badge.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Stock opcional (Sin cantidad / Con cantidad + stepper Cantidad) */}
                {!hideStockSection ? (
                  <div className="pt-2 space-y-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-bold text-slate-900">Stock</span>
                      <span className="text-xs font-normal text-slate-500">opcional</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setHasStock(false);
                          setIsDirty(true);
                        }}
                        className={`py-2.5 px-4 rounded-full text-sm transition-colors cursor-pointer border ${
                          !hasStock
                            ? 'bg-[#ecfdf5] border-[#1b4d3e] text-[#1b4d3e] font-semibold'
                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        Sin cantidad
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHasStock(true);
                          if (stockQuantity === '') setStockQuantity('0');
                          setIsDirty(true);
                        }}
                        className={`py-2.5 px-4 rounded-full text-sm transition-colors cursor-pointer border ${
                          hasStock
                            ? 'bg-[#ecfdf5] border-[#1b4d3e] text-[#1b4d3e] font-semibold'
                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        Con cantidad
                      </button>
                    </div>

                    {hasStock && (
                      <div className="flex items-center justify-between gap-4 pt-1 animate-fade-in">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">Cantidad</div>
                          <div className="text-xs text-slate-400">
                            Se descuenta luego de cada pedido
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStepStock(-1)}
                            disabled={parsedQty <= 0}
                            aria-label="Disminuir stock"
                            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer transition-colors"
                          >
                            <IoRemoveOutline className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={stockQuantity === '' ? '0' : stockQuantity}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                setStockQuantity('');
                              } else {
                                setStockQuantity(String(Math.max(0, parseInt(raw, 10) || 0)));
                              }
                              setIsDirty(true);
                            }}
                            className="w-14 h-10 text-center text-sm font-semibold text-slate-900 tabular-nums outline-none bg-transparent border border-transparent focus:border-slate-300 rounded-xl"
                          />
                          <button
                            type="button"
                            onClick={() => handleStepStock(1)}
                            aria-label="Aumentar stock"
                            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer transition-colors"
                          >
                            <IoAddOutline className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pt-1">
                    <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                      Stock desactivado porque el tipo actual es{' '}
                      <strong>{isAvailable.replace(':', '')}</strong>.
                    </div>
                  </div>
                )}

                {/* 6. Más opciones clickable row */}
                <div className="border-t border-slate-200 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOptionsPage('menu');
                      setShowMoreOptionsModal(true);
                    }}
                    className="w-full flex items-center justify-between gap-3 py-2 px-1 -mx-1 rounded-xl hover:bg-slate-50 text-left group cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 group-hover:text-[#1b4d3e] transition-colors">
                        Más opciones
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {moreOptionsSummary}
                      </div>
                    </div>
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* ====================================================================
          MODAL / BOTTOM SHEET: MÁS OPCIONES (Categorías, Estado/Insignias, Peso/Dimensiones, Códigos POS)
          ==================================================================== */}
      {showMoreOptionsModal &&
        createPortal(
          <div
            onClick={() => setShowMoreOptionsModal(false)}
            className="fixed inset-0 z-[125] bg-black/50 backdrop-blur-xs flex items-end md:items-center justify-center md:p-4 animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full md:max-w-lg rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-100 max-h-[88dvh] flex flex-col overflow-hidden animate-scale-in"
            >
              {/* Mobile grab handle */}
              <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

              {/* Header */}
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
                <h3 className="text-base font-bold text-slate-900">
                  {moreOptionsPage === 'menu'
                    ? 'Más opciones'
                    : moreOptionsPage === 'variants'
                      ? 'Variantes'
                      : moreOptionsPage === 'dimensions'
                        ? 'Peso y dimensiones'
                        : 'Código de barras y SKU'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMoreOptionsModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                  aria-label="Cerrar"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
                {moreOptionsPage !== 'menu' && (
                  <button
                    type="button"
                    onClick={() => setMoreOptionsPage('menu')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer mb-4"
                  >
                    <IoChevronBackOutline className="w-3.5 h-3.5" />
                    <span>Más opciones</span>
                  </button>
                )}

                {moreOptionsPage === 'menu' && (
                  <div className="divide-y divide-slate-100 -my-2">
                    <button
                      type="button"
                      onClick={() => setMoreOptionsPage('variants')}
                      className="w-full flex items-center justify-between gap-3 py-3.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">
                          Tallas, colores y variantes
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {variantsSummary}
                        </div>
                      </div>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setMoreOptionsPage('dimensions')}
                      className="w-full flex items-center justify-between gap-3 py-3.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">
                          Peso y dimensiones
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {dimensionsSummary}
                        </div>
                      </div>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setMoreOptionsPage('codes')}
                      className="w-full flex items-center justify-between gap-3 py-3.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">
                          Código de barras y SKU
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {codesSummary}
                        </div>
                      </div>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </div>
                )}

                {moreOptionsPage === 'variants' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4 py-1">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          Activar variantes
                        </div>
                        <div className="text-xs text-slate-500">
                          Agrega tallas, colores, sabores u opciones personalizables
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={variantsEnabled}
                          onChange={(e) => handleToggleVariantsSwitch(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-5 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#1b4d3e]" />
                      </label>
                    </div>

                    {variantsEnabled && (
                      <div className="space-y-3 animate-fade-in">
                        {variants.map((v, vIdx) => {
                          const isCollapsed = Boolean(collapsedVariants[v.id]);
                          return (
                            <div
                              key={v.id}
                              className="border border-slate-200 rounded-2xl p-3.5 bg-[#f8fafc] space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  type="text"
                                  value={v.title}
                                  placeholder="Ej.: Talla, Color, Sabor"
                                  onChange={(e) => {
                                    const updated = [...variants];
                                    updated[vIdx].title = e.target.value;
                                    setVariants(updated);
                                    setIsDirty(true);
                                  }}
                                  className="font-semibold text-sm bg-white px-3 py-2 rounded-xl border border-slate-200 focus:border-[#1b4d3e] text-slate-900 flex-1 min-w-0 outline-none placeholder:font-normal placeholder:text-slate-400"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = variants.filter((_, idx) => idx !== vIdx);
                                    setVariants(updated);
                                    if (updated.length === 0) setVariantsEnabled(false);
                                    setIsDirty(true);
                                  }}
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer p-1.5 shrink-0 rounded-lg hover:bg-slate-200/60 transition-colors"
                                  title="Eliminar variante"
                                >
                                  <IoCloseOutline className="w-4 h-4" />
                                </button>
                              </div>

                              {isCollapsed ? (
                                <div
                                  onClick={() => handleToggleVariantCollapse(v.id)}
                                  className="flex items-center justify-between text-xs text-slate-600 cursor-pointer hover:bg-slate-100 px-2.5 py-2 rounded-xl transition-colors border-t border-slate-200/60"
                                >
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-medium text-slate-800">
                                      {v.options.length}{' '}
                                      {v.options.length === 1 ? 'opción' : 'opciones'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        v.isRequired
                                          ? 'text-[#1b4d3e] font-semibold'
                                          : 'text-slate-500'
                                      }
                                    >
                                      {v.isRequired ? 'Obligatorio' : 'Opcional'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="capitalize">Elección: {v.selectionType}</span>
                                  </div>
                                  <span className="text-[#1b4d3e] font-semibold flex items-center gap-0.5 shrink-0">
                                    <span>Editar</span>
                                    <IoChevronDownOutline className="w-3.5 h-3.5" />
                                  </span>
                                </div>
                              ) : (
                                <div className="space-y-3 pt-2 border-t border-slate-200/70 animate-fade-in text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                      <label className="relative inline-flex items-center cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={v.isRequired}
                                          onChange={(e) => {
                                            const updated = [...variants];
                                            updated[vIdx].isRequired = e.target.checked;
                                            setVariants(updated);
                                            setIsDirty(true);
                                          }}
                                          className="sr-only peer"
                                        />
                                        <div className="w-9 h-5 bg-slate-200 rounded-full peer peer-checked:after:translate-x-4 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]" />
                                      </label>
                                      <span className="font-semibold text-slate-800">
                                        Obligatorio
                                      </span>
                                    </div>

                                    {variants.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleVariantCollapse(v.id)}
                                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                                      >
                                        Contraer
                                      </button>
                                    )}
                                  </div>

                                  <div>
                                    <span className="block font-semibold text-slate-800 mb-1.5">
                                      ¿Cuántas opciones podrá elegir?
                                    </span>
                                    <div className="flex gap-2 flex-wrap">
                                      {(['una', 'ilimitadas', 'definir'] as const).map((opt) => (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() => {
                                            const updated = [...variants];
                                            updated[vIdx].selectionType = opt;
                                            setVariants(updated);
                                            setIsDirty(true);
                                          }}
                                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer border ${
                                            v.selectionType === opt
                                              ? 'bg-[#ecfdf5] border-[#1b4d3e] text-[#1b4d3e]'
                                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                          }`}
                                        >
                                          {opt}
                                        </button>
                                      ))}
                                    </div>

                                    {v.selectionType === 'definir' && (
                                      <div className="grid grid-cols-2 gap-3 pt-2.5 mt-2 bg-white p-3 rounded-xl border border-slate-200">
                                        <div>
                                          <label className="block font-semibold text-slate-700 mb-1">
                                            Mínimo
                                          </label>
                                          <input
                                            type="number"
                                            min="1"
                                            value={v.minSelections ?? 1}
                                            onChange={(e) => {
                                              const updated = [...variants];
                                              updated[vIdx].minSelections =
                                                parseInt(e.target.value, 10) || 1;
                                              setVariants(updated);
                                              setIsDirty(true);
                                            }}
                                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-[#1b4d3e]"
                                          />
                                        </div>
                                        <div>
                                          <label className="block font-semibold text-slate-700 mb-1">
                                            Máximo
                                          </label>
                                          <input
                                            type="number"
                                            min="1"
                                            value={v.maxSelections ?? 3}
                                            onChange={(e) => {
                                              const updated = [...variants];
                                              updated[vIdx].maxSelections =
                                                parseInt(e.target.value, 10) || 1;
                                              setVariants(updated);
                                              setIsDirty(true);
                                            }}
                                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-[#1b4d3e]"
                                          />
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="space-y-2.5 pt-1">
                                    <span className="block font-semibold text-slate-800">
                                      Opciones
                                    </span>
                                    {v.options.map((opt, oIdx) => (
                                      <div
                                        key={opt.id}
                                        className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2"
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="text"
                                            value={opt.name}
                                            placeholder="Ej.: M, Rojo, 250ml"
                                            onChange={(e) => {
                                              const updated = [...variants];
                                              updated[vIdx].options[oIdx].name = e.target.value;
                                              setVariants(updated);
                                              setIsDirty(true);
                                            }}
                                            className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 rounded-lg border border-slate-200 focus:bg-white focus:border-[#1b4d3e] outline-none placeholder:text-slate-400"
                                          />
                                          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 shrink-0">
                                            <span className="text-slate-400 mr-1 text-xs font-medium">
                                              +S/
                                            </span>
                                            <input
                                              type="number"
                                              step="any"
                                              value={opt.price === 0 ? '' : opt.price}
                                              placeholder="0"
                                              onChange={(e) => {
                                                const updated = [...variants];
                                                const val = e.target.value;
                                                updated[vIdx].options[oIdx].price =
                                                  val === '' ? 0 : parseFloat(val) || 0;
                                                setVariants(updated);
                                                setIsDirty(true);
                                              }}
                                              className="w-12 bg-transparent text-slate-800 outline-none tabular-nums"
                                            />
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const updated = [...variants];
                                              updated[vIdx].options[oIdx].visible = !opt.visible;
                                              setVariants(updated);
                                              setIsDirty(true);
                                            }}
                                            className="text-slate-400 hover:text-slate-700 cursor-pointer p-1 shrink-0"
                                            title={opt.visible ? 'Visible' : 'Oculta'}
                                          >
                                            {opt.visible ? (
                                              <IoEyeOutline className="w-4 h-4 text-[#1b4d3e]" />
                                            ) : (
                                              <IoEyeOffOutline className="w-4 h-4 text-slate-400" />
                                            )}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveOption(vIdx, oIdx)}
                                            className="text-slate-400 hover:text-rose-600 cursor-pointer p-1 shrink-0"
                                            title="Eliminar opción"
                                          >
                                            <IoCloseOutline className="w-4 h-4" />
                                          </button>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                                          <div className="flex items-center gap-2">
                                            <label className="relative inline-flex items-center cursor-pointer">
                                              <input
                                                type="checkbox"
                                                checked={Boolean(opt.manageStock)}
                                                onChange={(e) => {
                                                  const updated = [...variants];
                                                  const checked = e.target.checked;
                                                  const targetOpt = updated[vIdx].options[oIdx];
                                                  targetOpt.manageStock = checked;
                                                  targetOpt.hasStock = checked
                                                    ? typeof targetOpt.stockQuantity === 'number'
                                                      ? targetOpt.stockQuantity > 0
                                                      : true
                                                    : true;
                                                  setVariants(updated);
                                                  setIsDirty(true);
                                                }}
                                                className="sr-only peer"
                                              />
                                              <div className="w-8 h-4 bg-slate-200 rounded-full peer peer-checked:after:translate-x-4 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]" />
                                            </label>
                                            <span className="text-xs text-slate-600 font-medium">
                                              Stock por opción
                                            </span>
                                          </div>

                                          {Boolean(opt.manageStock) && (
                                            <input
                                              type="number"
                                              min="0"
                                              value={opt.stockQuantity ?? ''}
                                              placeholder="Ilimitado"
                                              onChange={(e) => {
                                                const updated = [...variants];
                                                const raw = e.target.value.trim();
                                                const parsed =
                                                  raw === ''
                                                    ? undefined
                                                    : Math.max(0, parseInt(raw, 10) || 0);
                                                updated[vIdx].options[oIdx].stockQuantity = parsed;
                                                updated[vIdx].options[oIdx].hasStock =
                                                  parsed !== undefined ? parsed > 0 : true;
                                                setVariants(updated);
                                                setIsDirty(true);
                                              }}
                                              className="w-24 px-2.5 py-1 bg-slate-50 rounded-lg border border-slate-200 font-semibold text-slate-800 outline-none tabular-nums"
                                            />
                                          )}
                                        </div>
                                      </div>
                                    ))}

                                    <button
                                      type="button"
                                      onClick={() => handleAddOption(vIdx)}
                                      className="inline-flex items-center gap-1 text-xs font-bold text-[#1b4d3e] hover:underline cursor-pointer pt-1"
                                    >
                                      <IoAddOutline className="w-4 h-4" />
                                      <span>Agregar opción</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={handleAddVariant}
                          className="w-full py-2.5 border border-[#1b4d3e] text-[#1b4d3e] font-semibold text-xs sm:text-sm rounded-xl hover:bg-[#ecfdf5] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <IoAddOutline className="w-4 h-4" />
                          <span>Agregar otro grupo de variantes</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {moreOptionsPage === 'dimensions' && (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Las dimensiones y el peso permiten calcular el costo y la disponibilidad para envíos por terceros.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                      <div className="sm:col-span-7 space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">Peso</label>
                        <div className="flex rounded-xl overflow-hidden border border-slate-300 focus-within:border-[#1b4d3e] bg-white">
                          <input
                            type="text"
                            value={weight}
                            onChange={(e) => {
                              setWeight(e.target.value);
                              setIsDirty(true);
                            }}
                            placeholder="0,500"
                            className="flex-1 min-w-0 px-3 py-2 text-sm text-slate-900 outline-none"
                          />
                          <span className="bg-[#1b4d3e] text-white px-3 py-2 font-bold text-xs flex items-center justify-center shrink-0">
                            Kg.
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-5 flex justify-center">
                        <svg
                          className="w-28 h-20 text-[#1b4d3e]"
                          viewBox="0 0 120 90"
                          fill="none"
                          stroke="currentColor"
                        >
                          <path
                            d="M60 10 L100 30 L60 50 L20 30 Z"
                            strokeWidth="2"
                            fill="rgba(27, 77, 62, 0.05)"
                          />
                          <path
                            d="M20 30 L60 50 L60 85 L20 65 Z"
                            strokeWidth="2"
                            fill="rgba(27, 77, 62, 0.1)"
                          />
                          <path
                            d="M100 30 L60 50 L60 85 L100 65 Z"
                            strokeWidth="2"
                            fill="rgba(27, 77, 62, 0.15)"
                          />
                          <text x="4" y="48" fontSize="8" fill="#64748b" fontFamily="sans-serif">
                            Alto
                          </text>
                          <text x="16" y="86" fontSize="8" fill="#64748b" fontFamily="sans-serif">
                            Ancho
                          </text>
                          <text x="74" y="86" fontSize="8" fill="#64748b" fontFamily="sans-serif">
                            Prof.
                          </text>
                        </svg>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1 min-w-0">
                        <label className="block text-xs font-semibold text-slate-700 truncate">
                          Profundidad
                        </label>
                        <div className="flex rounded-xl overflow-hidden border border-slate-300 bg-white">
                          <input
                            type="text"
                            value={depth}
                            onChange={(e) => {
                              setDepth(e.target.value);
                              setIsDirty(true);
                            }}
                            placeholder="10"
                            className="w-full min-w-0 px-2 py-2 text-sm text-slate-900 outline-none"
                          />
                          <span className="bg-[#1b4d3e] text-white px-2 py-2 font-bold text-xs flex items-center shrink-0">
                            Cm
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <label className="block text-xs font-semibold text-slate-700 truncate">
                          Altura
                        </label>
                        <div className="flex rounded-xl overflow-hidden border border-slate-300 bg-white">
                          <input
                            type="text"
                            value={height}
                            onChange={(e) => {
                              setHeight(e.target.value);
                              setIsDirty(true);
                            }}
                            placeholder="30"
                            className="w-full min-w-0 px-2 py-2 text-sm text-slate-900 outline-none"
                          />
                          <span className="bg-[#1b4d3e] text-white px-2 py-2 font-bold text-xs flex items-center shrink-0">
                            Cm
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <label className="block text-xs font-semibold text-slate-700 truncate">
                          Ancho
                        </label>
                        <div className="flex rounded-xl overflow-hidden border border-slate-300 bg-white">
                          <input
                            type="text"
                            value={width}
                            onChange={(e) => {
                              setWidth(e.target.value);
                              setIsDirty(true);
                            }}
                            placeholder="20"
                            className="w-full min-w-0 px-2 py-2 text-sm text-slate-900 outline-none"
                          />
                          <span className="bg-[#1b4d3e] text-white px-2 py-2 font-bold text-xs flex items-center shrink-0">
                            Cm
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {moreOptionsPage === 'codes' && (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-500">
                      El código de barras se genera automáticamente para que puedas escanear o buscar productos rápido en Caja POS.
                    </p>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-semibold text-slate-700">
                            Código de barras
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setBarcode(generateAutoBarcode());
                              setIsDirty(true);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer"
                          >
                            <IoRefreshOutline className="w-3.5 h-3.5" />
                            <span>Regenerar</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          value={barcode}
                          onChange={(e) => {
                            setBarcode(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Generado automáticamente"
                          className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300 focus:border-[#1b4d3e] text-sm text-slate-900 tabular-nums outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          SKU <span className="font-normal text-slate-400">(opcional)</span>
                        </label>
                        <input
                          type="text"
                          value={sku}
                          onChange={(e) => {
                            setSku(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Ej: POLO-NEG-M"
                          className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300 focus:border-[#1b4d3e] text-sm text-slate-900 outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end shrink-0 bg-white">
                <button
                  type="button"
                  onClick={() => setShowMoreOptionsModal(false)}
                  className="w-full md:w-auto px-6 py-2.5 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  Listo
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
