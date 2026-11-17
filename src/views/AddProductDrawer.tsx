import React, { useState, useEffect, useRef } from 'react';
import { Product, ProductVariant } from '../types';
import { availableBadges } from '../mockData';
import { 
  IoCloseOutline, 
  IoAddOutline, 
  IoHelpCircleOutline, 
  IoEyeOutline, 
  IoEyeOffOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline, 
  IoTrashOutline,
  IoAlertCircleOutline
} from '../components/Icons';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { useUnsavedChanges, useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { AnchoredPopover } from '../components/AnchoredPopover';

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
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const categoryPickerRef = useRef<HTMLDivElement>(null);
  const [isAvailable, setIsAvailable] = useState('Disponible:');
  const [hasStock, setHasStock] = useState(false);
  const [stockQuantity, setStockQuantity] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [selectedBadges, setSelectedBadges] = useState<string[]>(
    initialProduct ? (initialProduct.badges || []) : ['Nuevo']
  );
  const [showDimensions, setShowDimensions] = useState(false);
  const [showCodes, setShowCodes] = useState(false);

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
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const pendingUploadedImagesRef = useRef<Set<string>>(new Set());
  
  // Variants state & collapse management (default collapsed when editing existing variants)
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [collapsedVariants, setCollapsedVariants] = useState<Record<string, boolean>>({});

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

  // Modal único de "Cambios sin guardar" (compartido con el resto de la app).
  useUnsavedGuard({
    isDirty,
    // "Aceptar" en el modal = guardar el producto (con la misma validación del formulario).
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

  // Load product if editing
  useEffect(() => {
    setSaveError(null);
    pendingUploadedImagesRef.current.clear();
    if (initialProduct) {
      setName(initialProduct.name || '');
      setDescription(initialProduct.description || '');
      setPrice(initialProduct.price !== undefined ? initialProduct.price.toString() : '');
      setPreviousPrice(initialProduct.previousPrice !== undefined ? initialProduct.previousPrice.toString() : '');
      setCategory(initialProduct.category || (existingCategories.length > 0 ? existingCategories[0] : ''));
      setIsAvailable(initialProduct.productType || (initialProduct.isAvailable ? 'Disponible:' : 'Sin stock:'));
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
      setShowDimensions(Boolean(initialProduct.weight || initialProduct.depth || initialProduct.height || initialProduct.width));
      setSku(initialProduct.sku || '');
      setBarcode(initialProduct.barcode || '');
      setShowCodes(Boolean(initialProduct.sku || initialProduct.barcode));
      const rawImgs = Array.isArray(initialProduct.images) ? initialProduct.images : [];
      const cleanImgs = rawImgs.filter(
        (img) => typeof img === 'string' && img.trim() && !img.startsWith('blob:') && !img.startsWith('data:')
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
        const clonedVariants = isDuplicating
          ? initialProduct.variants.map((v, vIdx) => ({
              ...v,
              id: `v-${now}-${vIdx}`,
              options: (v.options || []).map((o, oIdx) => ({
                ...o,
                id: `opt-${now}-${vIdx}-${oIdx}`,
              })),
            }))
          : initialProduct.variants;
        setVariants(clonedVariants);
        // Cuando volvemos a editar, las variantes agregadas previamente vienen colapsadas por defecto
        const defaultCollapsedMap: Record<string, boolean> = {};
        clonedVariants.forEach((v) => {
          defaultCollapsedMap[v.id] = true;
        });
        setCollapsedVariants(defaultCollapsedMap);
      } else {
        setVariants([]);
        setCollapsedVariants({});
      }
      setIsDirty(false);
    } else {
      // Default creation state: all deactivated, collapsed, or empty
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
      setShowDimensions(false);
      setWeight('');
      setDepth('');
      setHeight('');
      setWidth('');
      setShowCodes(false);
      setSku('');
      setBarcode('');
      setImages([]);
      setVariants([]);
      setCollapsedVariants({});
      setIsDirty(false);
    }
  }, [initialProduct, isDuplicating, isOpen]);

  if (!isOpen) return null;

  const handleRequestClose = () => requestLeave(onClose);

  const handleToggleBadge = (badgeLabel: string) => {
    setIsDirty(true);
    if (selectedBadges.includes(badgeLabel)) {
      setSelectedBadges(selectedBadges.filter((b) => b !== badgeLabel));
    } else {
      if (selectedBadges.length < 3) {
        setSelectedBadges([...selectedBadges, badgeLabel]);
      }
    }
  };

  const handleAddImage = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const uploadProductImageFile = async (readyFile: File) => {
    setIsDirty(true);
    setIsUploadingImage(true);
    try {
      const res = await uploadImageToR2(readyFile, 'products');
      if (res && res.success && res.url && !res.url.startsWith('blob:') && !res.url.startsWith('data:')) {
        pendingUploadedImagesRef.current.add(res.url);
        setImages((prev) => [...prev, res.url]);
      } else {
        alert('Error al subir la imagen a Cloudflare R2: ' + (res?.error || 'No se pudo completar la subida.'));
      }
    } catch (err: any) {
      console.error('Error subiendo imagen a R2:', err);
      alert('Error al subir imagen a Cloudflare R2: ' + (err?.message || 'Error de red'));
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 25 * 1024 * 1024) {
        alert('La imagen no debe superar los 25MB.');
        return;
      }
      await uploadProductImageFile(file);
    } finally {
      input.value = '';
    }
  };

  const handleRemoveImage = (index: number) => {
    setIsDirty(true);
    const targetImage = images[index];
    setImages(images.filter((_, i) => i !== index));
    // Solo borrar inmediatamente si fue subida en esta sesión y nunca se guardó en BD.
    // Si ya pertenecía al producto guardado, el servidor la limpiará tras confirmar Guardar.
    if (targetImage && pendingUploadedImagesRef.current.has(targetImage)) {
      pendingUploadedImagesRef.current.delete(targetImage);
      deleteImageFromR2(targetImage);
    }
  };

  const handleAddOption = (variantIndex: number) => {
    setIsDirty(true);
    const updated = [...variants];
    updated[variantIndex].options.push({
      id: `opt-${Date.now()}`,
      name: '',
      price: 0,
      hasStock: false,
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
    const newVariantId = `v-${Date.now()}`;
    setVariants([
      ...variants,
      {
        id: newVariantId,
        title: '',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: `opt-${Date.now()}-1`, name: '', price: 0, hasStock: false, stockQuantity: undefined, visible: true },
        ],
      },
    ]);
    // The newly created variant is expanded by default so user can edit it immediately
    setCollapsedVariants((prev) => ({
      ...prev,
      [newVariantId]: false,
    }));
  };

  const performSave = async (): Promise<boolean> => {
    if (isSaving) return false;
    setSaveError(null);
    if (isCreatingNew && isLimitReached) {
      setSaveError(`Has alcanzado el límite de ${effectiveLimit || ''} productos de tu plan. No puedes agregar más productos sin ampliar tu plan.`);
      return false;
    }

    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const cleanedVariants = variants
      .map((v, vIdx) => ({
        ...v,
        id: isDuplicating ? `v-${now}-${rand}-${vIdx}` : v.id,
        title: v.title.trim(),
        options: v.options
          .filter((o) => o.name.trim().length > 0 || o.price > 0)
          .map((o, oIdx) => ({
            ...o,
            id: isDuplicating ? `opt-${now}-${rand}-${vIdx}-${oIdx}` : o.id,
            name: o.name.trim(),
            stockQuantity: o.hasStock && o.stockQuantity !== undefined && o.stockQuantity !== null ? Number(o.stockQuantity) : undefined,
          })),
      }))
      .filter((v) => v.title.length > 0 || v.options.length > 0);

    const cleanImgs = images.filter(
      (img) => typeof img === 'string' && img.trim() && !img.startsWith('blob:') && !img.startsWith('data:')
    );

    const isConsult = isAvailable === 'A consultar:';
    const isOutOfStock = isAvailable === 'Sin stock:';
    const hideStockControl = isConsult || isOutOfStock;
    const parsedPrice = parseFloat(price);
    const parsedPrevPrice = previousPrice.trim() !== '' ? parseFloat(previousPrice) : undefined;

    const newProduct: Product = {
      id: !isCreatingNew && initialProduct?.id ? initialProduct.id : `prod-${now}-${rand}`,
      name: name.trim() || 'Nuevo Producto',
      price: isConsult ? 0 : (Number.isFinite(parsedPrice) ? parsedPrice : 0),
      previousPrice:
        isAvailable === 'Promocional:' && parsedPrevPrice !== undefined && Number.isFinite(parsedPrevPrice)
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
      // Con cantidad => el producto CONTROLA stock (se descuenta por pedido). Sin cantidad => ilimitado.
      hasStock: hideStockControl ? false : (hasStock && !(stockQuantity !== '' && parseInt(stockQuantity, 10) === 0)),
      stockQuantity: hideStockControl
        ? undefined
        : (hasStock && stockQuantity !== '' && !isNaN(parseInt(stockQuantity, 10)) ? parseInt(stockQuantity, 10) : undefined),
      manageStock: hideStockControl ? false : (hasStock && stockQuantity !== '' && !isNaN(parseInt(stockQuantity, 10))),
      isFeatured,
      badges: selectedBadges,
      variants: cleanedVariants,
      weight,
      depth,
      height,
      width,
      sku: sku.trim() || undefined,
      barcode: barcode.trim() || undefined,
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
      setSaveError(err?.message || 'No se pudo guardar el producto. Verifica tu sesión o conexión e intenta nuevamente.');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSave();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in">
        <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden">
          
          {/* Header */}
          <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-20">
            <h2 className="text-lg md:text-xl font-bold text-slate-900">
              {isDuplicating ? 'Duplicar producto' : (initialProduct ? 'Editar producto' : 'Agregar producto')}
            </h2>
            <button
              onClick={handleRequestClose}
              className="text-slate-400 hover:text-slate-700 cursor-pointer p-1 rounded-md hover:bg-slate-100 transition-colors"
            >
              <IoCloseOutline className="w-6 h-6" />
            </button>
          </div>

          {/* Form Body */}
          <form ref={formRef} onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 sm:space-y-6 flex-1 text-xs overflow-x-hidden">
            
            {/* Limit Reached Warning banner */}
            {!initialProduct && isLimitReached && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 text-amber-900 animate-fade-in">
                <IoAlertCircleOutline className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-xs">Límite de productos alcanzado</p>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Tu plan actual permite hasta {effectiveLimit} productos y ya has alcanzado la capacidad máxima. Para agregar nuevos productos a tu catálogo, debes mejorar tu plan.
                  </p>
                </div>
              </div>
            )}

            {/* 1. Imágenes con soporte multi-imagen */}
            <div>
              <label className="block font-bold text-slate-800 mb-2">Imagen</label>
              <div className="flex items-center gap-3 flex-wrap">
                {images.map((imgUrl, idx) => (
                  <div key={idx} className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-slate-200 group bg-white">
                    <img 
                      src={imgUrl} 
                      alt={`Product ${idx + 1}`} 
                      className="w-full h-full object-contain" 
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" fill="%2394a3b8" viewBox="0 0 24 24"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      className="absolute inset-0 bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      title="Eliminar imagen"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                {/* Botón '+' para agregar más imágenes */}
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleImageFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleAddImage}
                  disabled={isUploadingImage}
                  className="w-16 h-16 sm:w-20 sm:h-20 bg-[#edf2f7] border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200 hover:border-slate-400 cursor-pointer transition-colors disabled:opacity-60"
                  title="Subir imagen"
                >
                  {isUploadingImage ? (
                    <div className="w-5 h-5 border-2 border-slate-400 border-t-[#1b4d3e] rounded-full animate-spin" />
                  ) : (
                    <IoAddOutline className="w-6 h-6 text-slate-400" />
                  )}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Tamaño recomendado 600x600
              </p>
            </div>

            {/* 2. Nombre */}
            <div>
              <label className="block font-bold text-slate-800 mb-1.5">
                Nombre <span className="text-emerald-600 font-bold">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Nombre del producto"
                className="w-full px-3 py-2 bg-white rounded-md border border-emerald-600/70 focus:border-emerald-600 text-slate-900 outline-none shadow-2xs"
                required
              />
            </div>

            {/* 3. Descripción */}
            <div>
              <label className="block font-bold text-slate-800 mb-1.5">Descripción</label>
              <textarea
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Descripción del producto..."
                rows={3}
                maxLength={1400}
                className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:border-slate-300 focus:bg-white text-slate-900 outline-none resize-y"
              />
              <p className="mt-1 text-xs text-slate-500">Máximo 1400 caracteres</p>
            </div>

            {/* 4. Tipo & Stock con lista completa de opciones */}
            <div className="space-y-3">
              <div>
                <label className="flex items-center gap-1 font-bold text-slate-800 mb-1.5">
                  Tipo <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" /> <span className="text-emerald-600 font-bold">*</span>
                </label>
                <select
                  value={isAvailable}
                  onChange={(e) => {
                    setIsAvailable(e.target.value);
                    setIsDirty(true);
                  }}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-md text-slate-800 border border-transparent focus:border-slate-300 outline-none cursor-pointer"
                >
                  <option value="Disponible:">Disponible:</option>
                  <option value="Sin stock:">Sin stock:</option>
                  <option value="Promocional:">Promocional:</option>
                  <option value="A consultar:">A consultar:</option>
                  <option value="Variante:">Variante:</option>
                  <option value="Oculto:">Oculto:</option>
                </select>
              </div>

              {/* Incluir stock disponible Toggle (oculto en tipo "A consultar:" y "Sin stock:") */}
              {isAvailable !== 'A consultar:' && isAvailable !== 'Sin stock:' && (
                <>
                  <div className="flex items-center gap-3 pt-1">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasStock}
                        onChange={(e) => {
                          setHasStock(e.target.checked);
                          setIsDirty(true);
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                    </label>
                    <span className="text-xs text-slate-700 font-medium">Incluir stock disponible</span>
                  </div>

                  {/* Cantidad en stock (aparece cuando hasStock está activado) */}
                  {hasStock && (
                    <div className="space-y-1.5 animate-fade-in pl-1 pt-1 bg-slate-50/70 p-3 rounded-lg border border-slate-200">
                      <label className="block font-bold text-slate-800 text-xs">
                        Cantidad en stock <span className="text-emerald-600 font-bold">*</span>
                      </label>
                      <input
                        type="number"
                        value={stockQuantity}
                        onChange={(e) => {
                          setStockQuantity(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="0"
                        className="w-32 px-3 py-1.5 bg-white rounded-md font-semibold text-slate-800 outline-none border border-slate-300 focus:border-[#1b4d3e]"
                        min="0"
                      />
                      <p className="text-xs text-slate-500 leading-tight">
                        Se descontará luego de cada pedido. Si no lo completás vamos a considerar que el stock es ilimitado.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 5. Precio & Precio original si es promocional (oculto en tipo "A consultar:") */}
            {isAvailable !== 'A consultar:' && (
              <div className={isAvailable === 'Promocional:' ? 'grid grid-cols-2 gap-3' : ''}>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Precio <span className="text-emerald-600 font-bold">*</span>
                  </label>
                  <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                    <span className="text-xs font-medium text-slate-500 mr-2">S/</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={price}
                      onChange={(e) => {
                        setPrice(e.target.value);
                        setIsDirty(true);
                      }}
                      className="w-full bg-transparent text-slate-900 outline-none"
                      placeholder="0"
                      required
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Precio base</p>
                </div>

                {/* Precio original para tipo Promocional */}
                {isAvailable === 'Promocional:' && (
                  <div className="animate-fade-in">
                    <label className="block font-bold text-slate-800 mb-1.5">
                      Precio original <span className="text-emerald-600 font-bold">*</span>
                    </label>
                    <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                      <span className="text-xs font-medium text-slate-500 mr-2">S/</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={previousPrice}
                        onChange={(e) => {
                          setPreviousPrice(e.target.value);
                          setIsDirty(true);
                        }}
                        className="w-full bg-transparent text-slate-900 outline-none"
                        placeholder="0"
                        required
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Valor sin promoción
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 6. Peso y dimensiones con cubo 3D */}
            <div className="border border-slate-200 rounded-xl p-4 bg-[#fbfdfc] space-y-3.5">
              <button
                type="button"
                onClick={() => setShowDimensions(!showDimensions)}
                className="w-full flex items-center justify-between font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-1.5 text-sm">
                  Peso y dimensiones <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                </span>
                <span className="p-1 rounded-md border border-slate-200 bg-white">
                  {showDimensions ? <IoChevronUpOutline className="w-3.5 h-3.5 text-slate-600" /> : <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-600" />}
                </span>
              </button>

              {showDimensions && (
                <div className="space-y-4 pt-1 animate-fade-in">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Las dimensiones y el peso son campos obligatorios para activar la opción de envío a través de terceros. Permiten calcular el costo y la disponibilidad de las empresas para hacer el envío. Asegúrate de brindar la información correcta.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    {/* Left: Peso */}
                    <div className="md:col-span-7 space-y-1">
                      <label className="block font-bold text-slate-700">Peso</label>
                      <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                        <input
                          type="text"
                          value={weight}
                          onChange={(e) => {
                            setWeight(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="0,500"
                          className="flex-1 px-3 py-2 bg-transparent text-slate-900 outline-none"
                        />
                        <span className="bg-[#1e5144] text-white px-3 py-2 font-bold text-xs flex items-center justify-center shrink-0">
                          Kg.
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 block pt-0.5">Ej: 0,500 Kg</span>
                    </div>

                    {/* Right: 3D Box Cube Diagram */}
                    <div className="md:col-span-5 flex justify-center py-1">
                      <svg className="w-28 h-20 text-[#1e5144]" viewBox="0 0 120 90" fill="none" stroke="currentColor">
                        <path d="M60 10 L100 30 L60 50 L20 30 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.05)" />
                        <path d="M20 30 L60 50 L60 85 L20 65 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.1)" />
                        <path d="M100 30 L60 50 L60 85 L100 65 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.15)" />
                        <line x1="12" y1="35" x2="12" y2="60" stroke="#64748b" strokeDasharray="2 2" strokeWidth="1" />
                        <text x="5" y="48" fontSize="8" fill="#64748b" fontFamily="sans-serif">Alto</text>
                        <line x1="22" y1="72" x2="52" y2="88" stroke="#64748b" strokeDasharray="2 2" strokeWidth="1" />
                        <text x="18" y="86" fontSize="8" fill="#64748b" fontFamily="sans-serif">Ancho</text>
                        <line x1="68" y1="88" x2="98" y2="72" stroke="#64748b" strokeDasharray="2 2" strokeWidth="1" />
                        <text x="75" y="86" fontSize="8" fill="#64748b" fontFamily="sans-serif">Profundidad</text>
                      </svg>
                    </div>
                  </div>

                  {/* Profundidad, Altura, Ancho */}
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <label className="block font-bold text-slate-700 text-xs truncate">Profundidad</label>
                      <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                        <input
                          type="text"
                          value={depth}
                          onChange={(e) => {
                            setDepth(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="10"
                          className="w-full min-w-0 px-1.5 sm:px-2 py-2 bg-transparent text-slate-900 outline-none"
                        />
                        <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-2 font-bold text-xs flex items-center justify-center shrink-0">
                          Cm.
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 block pt-0.5">Ej: 10 cm</span>
                    </div>

                    <div className="space-y-1 min-w-0">
                      <label className="block font-bold text-slate-700 text-xs truncate">Altura</label>
                      <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                        <input
                          type="text"
                          value={height}
                          onChange={(e) => {
                            setHeight(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="30"
                          className="w-full min-w-0 px-1.5 sm:px-2 py-2 bg-transparent text-slate-900 outline-none"
                        />
                        <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-2 font-bold text-xs flex items-center justify-center shrink-0">
                          Cm.
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 block pt-0.5">Ej: 30 cm</span>
                    </div>

                    <div className="space-y-1 min-w-0">
                      <label className="block font-bold text-slate-700 text-xs truncate">Ancho</label>
                      <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-[#edf2f7]">
                        <input
                          type="text"
                          value={width}
                          onChange={(e) => {
                            setWidth(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="20"
                          className="w-full min-w-0 px-1.5 sm:px-2 py-2 bg-transparent text-slate-900 outline-none"
                        />
                        <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-2 font-bold text-xs flex items-center justify-center shrink-0">
                          Cm.
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 block pt-0.5">Ej: 20 cm</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 6b. Código de barras y SKU (para Caja POS) */}
            <div className="border border-slate-200 rounded-xl p-4 bg-[#fbfdfc] space-y-3.5">
              <button
                type="button"
                onClick={() => setShowCodes(!showCodes)}
                className="w-full flex items-center justify-between font-bold text-slate-800 hover:text-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-1.5 text-sm">
                  Código de barras y SKU <span className="text-[11px] font-medium text-slate-400">(Caja)</span>
                </span>
                <span className="p-1 rounded-md border border-slate-200 bg-white">
                  {showCodes ? <IoChevronUpOutline className="w-3.5 h-3.5 text-slate-600" /> : <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-600" />}
                </span>
              </button>

              {showCodes && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 animate-fade-in">
                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700 text-xs">Código de barras</label>
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => {
                        setBarcode(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Ej: 7751234567890"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:bg-white focus:border-slate-300 text-slate-900 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700 text-xs">SKU</label>
                    <input
                      type="text"
                      value={sku}
                      onChange={(e) => {
                        setSku(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Ej: POLO-NEG-M"
                      className="w-full px-3 py-2 bg-[#edf2f7] rounded-md border border-transparent focus:bg-white focus:border-slate-300 text-slate-900 outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 7. Categoría con Input + 'Elegir' Dropdown */}
            <div className="relative">
              <label className="block font-bold text-slate-800 mb-1.5">
                Categoría <span className="text-emerald-600 font-bold">*</span>
              </label>
              <div className="relative">
                <div
                  ref={categoryPickerRef}
                  className="flex rounded-lg border border-emerald-600/70 overflow-hidden bg-white shadow-2xs"
                >
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="01. Nombre de la categoría"
                    className="flex-1 min-w-0 px-3 py-2 text-slate-900 outline-none bg-transparent"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setIsCategoryDropdownOpen((v) => !v)}
                    className="bg-[#edf2f7] hover:bg-slate-200 text-slate-700 px-3 py-2 font-semibold text-xs border-l border-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <span>Elegir</span>
                    <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500" />
                  </button>
                </div>

                <AnchoredPopover
                  open={isCategoryDropdownOpen}
                  anchorRef={categoryPickerRef}
                  onClose={() => setIsCategoryDropdownOpen(false)}
                  placement="bottom-end"
                  zIndex={10010}
                  className="w-52 bg-white border border-slate-200 rounded-lg shadow-2xl py-1 animate-scale-in"
                >
                  <div className="px-3 py-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                    Categorías
                  </div>
                  {existingCategories.map((catItem) => (
                    <button
                      key={catItem}
                      type="button"
                      onClick={() => {
                        setCategory(catItem);
                        setIsCategoryDropdownOpen(false);
                        setIsDirty(true);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 font-medium cursor-pointer"
                    >
                      {catItem}
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              <p className="mt-1 text-xs text-slate-500">
                Numera tus categorías para ordenarlas como quieras
              </p>

              <div className="flex items-center gap-3 mt-3">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => {
                      setIsFeatured(e.target.checked);
                      setIsDirty(true);
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                </label>
                <span className="text-xs text-slate-700 font-medium">Destacar</span>
              </div>
            </div>

            {/* 8. Insignias */}
            <div>
              <label className="block font-bold text-slate-800 mb-1.5">Insignias</label>
              <div className="flex flex-wrap gap-1.5">
                {availableBadges.map((badge) => {
                  const isSelected = selectedBadges.includes(badge.label);
                  return (
                    <button
                      key={badge.id}
                      type="button"
                      onClick={() => handleToggleBadge(badge.label)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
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
              <p className="mt-2 text-xs text-slate-500">
                Se muestran sobre el nombre del producto en tu tienda. Puedes elegir hasta 3.
              </p>
            </div>

            {/* 9. Variantes con 'Definir' Min/Max y Stock */}
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 font-bold text-slate-800 text-sm">
                  Variantes <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                </span>
              </div>

              {variants.map((v, vIdx) => {
                const isCollapsed = Boolean(collapsedVariants[v.id]);

                return (
                  <div key={v.id} className="border border-slate-200 rounded-xl p-3 sm:p-4 bg-[#f8fafc] space-y-3 overflow-hidden transition-all duration-200">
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
                        className="font-bold bg-white px-2.5 py-1.5 rounded border border-slate-300 text-slate-800 flex-1 min-w-0 placeholder:font-normal placeholder:text-slate-400"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const updated = variants.filter((_, idx) => idx !== vIdx);
                            setVariants(updated);
                            setIsDirty(true);
                          }}
                          className="text-slate-400 hover:text-red-500 cursor-pointer p-1 shrink-0 rounded hover:bg-slate-200/50"
                          title="Eliminar variante"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Collapsed summary preview */}
                    {isCollapsed ? (
                      <div
                        onClick={() => handleToggleVariantCollapse(v.id)}
                        className="flex items-center justify-between text-xs text-slate-500 cursor-pointer hover:bg-slate-100/80 -mx-1 px-2 py-1.5 rounded-lg transition-colors border-t border-slate-200/50 pt-2"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 bg-slate-200/80 rounded font-medium text-slate-700">
                            {v.options.length} {v.options.length === 1 ? 'opción' : 'opciones'}
                          </span>
                          <span className={`px-2 py-0.5 rounded font-medium ${v.isRequired ? 'bg-emerald-100 text-[#1b4d3e]' : 'bg-slate-200/50 text-slate-600'}`}>
                            {v.isRequired ? 'Obligatorio' : 'Opcional'}
                          </span>
                          <span className="capitalize text-slate-600">
                            Elección: {v.selectionType}
                          </span>
                        </div>
                        <span className="text-[#1b4d3e] font-semibold text-xs hover:underline shrink-0 flex items-center gap-0.5">
                          <span>Editar</span>
                          <IoChevronDownOutline className="w-3 h-3" />
                        </span>
                      </div>
                    ) : (
                      /* Expanded full variant details (matching image_63427ecd.png) */
                      <div className="space-y-3 pt-1 border-t border-slate-200/60 animate-fade-in">
                        <p className="text-xs text-slate-500">
                          Recomendamos utilizar solo 1 palabra. Ej.: Elegir color
                        </p>

                        {/* Obligatorio toggle */}
                        <div className="flex items-center gap-3">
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
                            <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                          </label>
                          <span className="text-xs text-slate-700 font-semibold">Obligatorio</span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Al activarlo, el usuario deberá indicar su elección para continuar.
                        </p>

                        {/* Cuántas opciones podrá elegir */}
                        <div className="pt-2">
                          <span className="block font-bold text-slate-800 mb-2">
                            ¿Cuántas opciones podrá elegir? <span className="text-emerald-600 font-bold">*</span>
                          </span>
                          <div className="flex gap-2">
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
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer border ${
                                  v.selectionType === opt
                                    ? 'bg-white border-[#1b4d3e] text-[#1b4d3e] shadow-xs'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>

                          {/* Definir Mínimo y Máximo */}
                          {v.selectionType === 'definir' && (
                            <div className="grid grid-cols-2 gap-3 pt-3 animate-fade-in bg-white p-3 rounded-lg border border-slate-200 mt-2">
                              <div>
                                <label className="block font-bold text-slate-700 text-xs mb-1">
                                  Mínimo de opciones <span className="text-emerald-600">*</span>
                                </label>
                                <input
                                  type="number"
                                  value={v.minSelections ?? 1}
                                  onChange={(e) => {
                                    const updated = [...variants];
                                    updated[vIdx].minSelections = parseInt(e.target.value) || 1;
                                    setVariants(updated);
                                    setIsDirty(true);
                                  }}
                                  min="1"
                                  className="w-full px-2.5 py-1.5 bg-[#edf2f7] border border-slate-200 rounded outline-none"
                                />
                              </div>
                              <div>
                                <label className="block font-bold text-slate-700 text-xs mb-1">
                                  Máximo de opciones <span className="text-emerald-600">*</span>
                                </label>
                                <input
                                  type="number"
                                  value={v.maxSelections ?? 3}
                                  onChange={(e) => {
                                    const updated = [...variants];
                                    updated[vIdx].maxSelections = parseInt(e.target.value) || 1;
                                    setVariants(updated);
                                    setIsDirty(true);
                                  }}
                                  min="1"
                                  className="w-full px-2.5 py-1.5 bg-[#edf2f7] border border-slate-200 rounded outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Opciones list con 'Incluir stock disponible' */}
                        <div className="space-y-3 pt-2">
                          <span className="block font-bold text-slate-800">Opciones</span>
                          {v.options.map((opt, oIdx) => (
                            <div key={opt.id} className="bg-white p-2.5 sm:p-3 rounded-lg border border-slate-200 space-y-2.5 overflow-hidden">
                              <div className="flex items-center gap-1.5 sm:gap-2">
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
                                  className="flex-1 min-w-0 px-2 sm:px-2.5 py-1.5 bg-[#edf2f7] rounded border border-transparent focus:bg-white focus:border-slate-300 outline-none placeholder:text-slate-400"
                                />
                                <div className="flex items-center bg-[#edf2f7] rounded px-1.5 sm:px-2 py-1.5 shrink-0">
                                  <span className="text-slate-400 mr-1 text-xs font-medium">S/</span>
                                  <input
                                    type="number"
                                    step="any"
                                    value={opt.price === 0 ? '' : opt.price}
                                    placeholder="0"
                                    onChange={(e) => {
                                      const updated = [...variants];
                                      const val = e.target.value;
                                      updated[vIdx].options[oIdx].price = val === '' ? 0 : parseFloat(val) || 0;
                                      setVariants(updated);
                                      setIsDirty(true);
                                    }}
                                    className="w-10 sm:w-14 bg-transparent text-slate-800 outline-none"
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
                                  title="Visibilidad"
                                >
                                  {opt.visible ? <IoEyeOutline className="w-4 h-4 text-emerald-700" /> : <IoEyeOffOutline className="w-4 h-4 text-slate-400" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOption(vIdx, oIdx)}
                                  className="text-slate-400 hover:text-red-500 cursor-pointer p-1 shrink-0"
                                  title="Eliminar opción"
                                >
                                  <IoCloseOutline className="w-4 h-4" />
                                </button>
                              </div>

                              {/* Stock disponible Toggle + Input */}
                              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                                <div className="flex items-center gap-2">
                                  <label className="relative inline-flex items-center cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={opt.hasStock}
                                      onChange={(e) => {
                                        const updated = [...variants];
                                        updated[vIdx].options[oIdx].hasStock = e.target.checked;
                                        setVariants(updated);
                                        setIsDirty(true);
                                      }}
                                      className="sr-only peer"
                                    />
                                    <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#1b4d3e]"></div>
                                  </label>
                                  <span className="text-xs text-slate-700 font-medium">Incluir stock disponible</span>
                                </div>

                                {opt.hasStock && (
                                  <div className="space-y-1 animate-fade-in pl-1">
                                    <input
                                      type="number"
                                      value={opt.stockQuantity ?? ''}
                                      placeholder="Ilimitado"
                                      onChange={(e) => {
                                        const updated = [...variants];
                                        const raw = e.target.value.trim();
                                        updated[vIdx].options[oIdx].stockQuantity = raw === '' ? undefined : Math.max(0, parseInt(raw, 10) || 0);
                                        setVariants(updated);
                                        setIsDirty(true);
                                      }}
                                      className="w-24 px-2.5 py-1 bg-[#edf2f7] rounded border border-slate-200 font-semibold text-slate-800 outline-none"
                                      min="0"
                                    />
                                    <p className="text-xs text-slate-500 leading-tight">
                                      Se descontará luego de cada pedido. Si no lo completás vamos a considerar que el stock es ilimitado.
                                    </p>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}

                          <p className="text-xs text-slate-500">
                            El precio que ingreses se sumará al valor base del producto.
                          </p>

                          <button
                            type="button"
                            onClick={() => handleAddOption(vIdx)}
                            className="flex items-center gap-1 text-xs font-bold text-[#1b4d3e] hover:underline cursor-pointer pt-1"
                          >
                            <IoAddOutline className="w-4 h-4 stroke-[3]" />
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
                className="w-full py-2.5 border-2 border-[#1b4d3e] text-[#1b4d3e] font-bold rounded-lg hover:bg-emerald-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <IoAddOutline className="w-4 h-4 stroke-[3]" />
                <span>Agregar variante</span>
              </button>
            </div>

            {/* Submit button inside drawer */}
            <div className="pt-6 pb-6 border-t border-slate-100 mt-6 space-y-3">
              {saveError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-rose-800 text-xs">
                  <IoAlertCircleOutline className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={isSaving || (isCreatingNew && isLimitReached)}
                className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md transition-colors shadow-sm cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
              >
                {isSaving ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  isDuplicating
                    ? (isLimitReached ? 'Límite de productos alcanzado' : 'Guardar producto')
                    : (initialProduct ? 'Guardar cambios' : (isLimitReached ? 'Límite de productos alcanzado' : 'Agregar producto'))
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

    </>
  );
};
