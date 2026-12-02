import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Plus, Minus, Check, AlertCircle, MessageCircle, ChevronDown, ChevronUp } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import { EdgeBackButton } from '@/components/ui/edge-nav-button';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { SpinningNumber } from '@/components/motion/spinning-number';
import { Product, SelectedOptionDetail, VariantOption } from '../types/store';
import {
  formatMoney,
  isProductOutOfStock,
  isOptionOutOfStock,
  isProductConsultation,
  isProductUnavailable,
  buildWhatsAppUrl,
  getWholesaleMinQuantity,
  getSortedWholesaleTiers,
  getEffectiveProductBasePrice,
  stripDescriptionLinks,
} from '../utils/formatters';
import { useTheme } from '../context/ThemeContext';
import { useCart } from '../context/CartContext';
import { useLenisModalLock } from '@/lib/use-lenis-lock';

interface VirtualizedVariantOptionsProps {
  options: VariantOption[];
  renderOption: (opt: VariantOption) => React.ReactNode;
}

const VirtualizedVariantOptions: React.FC<VirtualizedVariantOptionsProps> = ({
  options,
  renderOption,
}) => {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: options.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => 52,
    overscan: 5,
    getItemKey: (index) => options[index]?.id ?? index,
  });

  return (
    <div
      ref={setScrollEl}
      data-lenis-prevent=""
      className="max-h-72 overflow-y-auto pr-1"
    >
      <div
        className="relative w-full"
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const opt = options[virtualRow.index];
          if (!opt) return null;
          return (
            <div
              key={opt.id}
              data-index={virtualRow.index}
              ref={rowVirtualizer.measureElement}
              className="absolute top-0 left-0 w-full pb-1.5"
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              {renderOption(opt)}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  hideDecimals: boolean;
  currencySymbol?: string;
  storeSlug?: string;
  whatsappNumber?: string;
  storeName?: string;
  isWholesaleEnabled?: boolean;
}

export const ProductModal: React.FC<ProductModalProps> = React.memo(({
  product: incomingProduct,
  onClose,
  hideDecimals,
  currencySymbol = 'S/',
  storeSlug = '',
  whatsappNumber,
  storeName,
  isWholesaleEnabled = true,
}) => {
  const { primaryColor } = useTheme();
  const { addItem, items: cartItems } = useCart();

  const [retainedProduct, setRetainedProduct] = useState<Product | null>(incomingProduct);
  if (incomingProduct && incomingProduct !== retainedProduct) {
    setRetainedProduct(incomingProduct);
  }
  const isModalOpen = Boolean(incomingProduct);
  const product = incomingProduct ?? retainedProduct;

  useLenisModalLock(isModalOpen);

  const [quantity, setQuantity] = useState(1);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isImageExpanded, setIsImageExpanded] = useState(false);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [isDescriptionTruncated, setIsDescriptionTruncated] = useState(false);
  const [descriptionEl, setDescriptionEl] = useState<HTMLParagraphElement | null>(null);

  // Carousel touch swipe and drag state
  const carouselRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const hasDragged = useRef(false);
  const startX = useRef(0);
  const scrollLeftStart = useRef(0);

  // Map of variantId -> selected optionId (for 'una') or optionId[] (for 'multiple')
  const [singleSelections, setSingleSelections] = useState<Record<string, string>>({});
  const [multiSelections, setMultiSelections] = useState<Record<string, string[]>>({});
  const [validationError, setValidationError] = useState<string | null>(null);

  const images = useMemo(() => {
    const base = product?.images && product.images.length > 0 ? [...product.images] : [];
    const seen = new Set(base);
    (product?.variants || []).forEach((v) => {
      (v.options || []).forEach((opt) => {
        if (opt.visible !== false && opt.imageUrl && !seen.has(opt.imageUrl)) {
          seen.add(opt.imageUrl);
          base.push(opt.imageUrl);
        }
      });
    });
    return base;
  }, [product?.images, product?.variants]);
  const thumbWidth =
    images.length > 1 ? Math.max(15, Math.min(60, 100 / images.length)) : 100;

  const handleScroll = () => {
    if (!carouselRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
    const maxScroll = scrollWidth - clientWidth;
    if (maxScroll > 0) {
      setScrollProgress(Math.min(100, Math.max(0, (scrollLeft / maxScroll) * 100)));
    } else {
      setScrollProgress(0);
    }
    if (clientWidth > 0 && images.length > 0) {
      const newIndex = Math.round(scrollLeft / clientWidth);
      if (newIndex !== selectedImageIndex && newIndex >= 0 && newIndex < images.length) {
        setSelectedImageIndex(newIndex);
      }
    }
  };

  const scrollToImage = (index: number) => {
    if (!carouselRef.current) return;
    const width = carouselRef.current.clientWidth;
    carouselRef.current.scrollTo({
      left: index * width,
      behavior: 'smooth',
    });
    setSelectedImageIndex(index);
    if (images.length > 1) {
      setScrollProgress((index / (images.length - 1)) * 100);
    }
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!carouselRef.current || images.length <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(1, clickX / rect.width));
    const targetIndex = Math.min(
      images.length - 1,
      Math.max(0, Math.floor(percentage * images.length))
    );
    scrollToImage(targetIndex);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!carouselRef.current) return;
    isDragging.current = true;
    hasDragged.current = false;
    startX.current = e.pageX - carouselRef.current.offsetLeft;
    scrollLeftStart.current = carouselRef.current.scrollLeft;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current || !carouselRef.current || images.length <= 1) return;
    const x = e.pageX - carouselRef.current.offsetLeft;
    const walk = x - startX.current;
    if (Math.abs(walk) > 5) {
      hasDragged.current = true;
      e.preventDefault();
      carouselRef.current.scrollLeft = scrollLeftStart.current - walk * 1.2;
    }
  };

  const handleMouseUp = () => {
    if (!isDragging.current || !carouselRef.current) return;
    isDragging.current = false;
    if (hasDragged.current && images.length > 1) {
      const { scrollLeft, clientWidth } = carouselRef.current;
      if (clientWidth > 0) {
        const targetIndex = Math.round(scrollLeft / clientWidth);
        scrollToImage(Math.max(0, Math.min(targetIndex, images.length - 1)));
      }
    }
  };

  const handleImageClick = () => {
    if (hasDragged.current) {
      hasDragged.current = false;
      return;
    }
    if (images.length > 0) {
      setIsImageExpanded((prev) => !prev);
    }
  };

  const wholesaleMinQty = useMemo(
    () => (product ? getWholesaleMinQuantity(product, isWholesaleEnabled) : 1),
    [product, isWholesaleEnabled]
  );
  const sumWholesaleVariants = product?.wholesaleSumVariants !== false;
  const existingCartQtyForProduct = useMemo(() => {
    if (!product) return 0;
    return cartItems
      .filter((it) => it.productId === product.id)
      .reduce((sum, it) => sum + it.quantity, 0);
  }, [cartItems, product?.id]);

  const modalMinQty = useMemo(() => {
    if (!product || wholesaleMinQty <= 1) return 1;
    if (!sumWholesaleVariants) return wholesaleMinQty;
    return Math.max(1, wholesaleMinQty - existingCartQtyForProduct);
  }, [product, wholesaleMinQty, sumWholesaleVariants, existingCartQtyForProduct]);

  // Reset state only when opening a different product (preserve edits during real-time updates)
  useEffect(() => {
    if (!incomingProduct) return;
    const initMin =
      getWholesaleMinQuantity(incomingProduct, isWholesaleEnabled) > 1
        ? incomingProduct.wholesaleSumVariants === false
          ? getWholesaleMinQuantity(incomingProduct, isWholesaleEnabled)
          : Math.max(
              1,
              getWholesaleMinQuantity(incomingProduct, isWholesaleEnabled) -
                cartItems
                  .filter((it) => it.productId === incomingProduct.id)
                  .reduce((sum, it) => sum + it.quantity, 0)
            )
        : 1;
    setQuantity(initMin);
    setSelectedImageIndex(0);
    setScrollProgress(0);
    setIsImageExpanded(false);
    setIsDescriptionExpanded(false);
    setIsDescriptionTruncated(false);
    setValidationError(null);
    if (carouselRef.current) {
      carouselRef.current.scrollLeft = 0;
    }

    const initSingle: Record<string, string> = {};
    const initMulti: Record<string, string[]> = {};

    (incomingProduct.variants || []).forEach((v) => {
      if (v.selectionType === 'una') {
        const firstAvailable = v.options.find(
          (opt) => opt.visible !== false && !isOptionOutOfStock(opt)
        );
        if (firstAvailable && v.isRequired) {
          initSingle[v.id] = firstAvailable.id;
        }
      } else {
        initMulti[v.id] = [];
      }
    });

    setSingleSelections(initSingle);
    setMultiSelections(initMulti);
  }, [incomingProduct?.id]);

  // Reconcile variant selections if options/stock change in real time
  useEffect(() => {
    if (!product) return;

    setSingleSelections((prev) => {
      const next: Record<string, string> = {};
      (product.variants || []).forEach((v) => {
        if (v.selectionType !== 'una') return;
        const availableOpts = v.options.filter(
          (opt) => opt.visible !== false && !isOptionOutOfStock(opt)
        );
        const currentId = prev[v.id];
        if (currentId && availableOpts.some((opt) => opt.id === currentId)) {
          next[v.id] = currentId;
        } else if (v.isRequired && availableOpts[0]) {
          next[v.id] = availableOpts[0].id;
        }
      });
      return next;
    });

    setMultiSelections((prev) => {
      const next: Record<string, string[]> = {};
      (product.variants || []).forEach((v) => {
        if (v.selectionType === 'una') return;
        const availableIds = new Set(
          v.options
            .filter((opt) => opt.visible !== false && !isOptionOutOfStock(opt))
            .map((opt) => opt.id)
        );
        next[v.id] = (prev[v.id] || []).filter((id) => availableIds.has(id));
      });
      return next;
    });
  }, [product?.variants]);

  // Calculate selected options list & total price (Unconditional hook)
  const { selectedOptionsList, optionsTotalExtra } = useMemo(() => {
    if (!product) {
      return { selectedOptionsList: [], optionsTotalExtra: 0 };
    }

    const list: SelectedOptionDetail[] = [];
    let extra = 0;

    (product.variants || []).forEach((variant) => {
      if (variant.selectionType === 'una') {
        const chosenId = singleSelections[variant.id];
        if (chosenId) {
          const opt = variant.options.find((o) => o.id === chosenId);
          if (opt) {
            const optPrice = typeof opt.price === 'string' ? parseFloat(opt.price) : opt.price || 0;
            extra += optPrice;
            list.push({
              variantId: variant.id,
              variantTitle: variant.title,
              optionId: opt.id,
              optionName: opt.name,
              price: optPrice,
              imageUrl: opt.imageUrl || null,
            });
          }
        }
      } else {
        const chosenIds = multiSelections[variant.id] || [];
        chosenIds.forEach((id) => {
          const opt = variant.options.find((o) => o.id === id);
          if (opt) {
            const optPrice = typeof opt.price === 'string' ? parseFloat(opt.price) : opt.price || 0;
            extra += optPrice;
            list.push({
              variantId: variant.id,
              variantTitle: variant.title,
              optionId: opt.id,
              optionName: opt.name,
              price: optPrice,
              imageUrl: opt.imageUrl || null,
            });
          }
        });
      }
    });

    return { selectedOptionsList: list, optionsTotalExtra: extra };
  }, [product, singleSelections, multiSelections]);

  const sortedWholesaleTiers = useMemo(
    () => (product ? getSortedWholesaleTiers(product, isWholesaleEnabled) : []),
    [product, isWholesaleEnabled]
  );

  const effectiveTierQuantity = sumWholesaleVariants
    ? existingCartQtyForProduct + quantity
    : quantity;

  const {
    basePrice: effectiveBasePrice,
    retailPrice,
    activeTier,
  } = useMemo(
    () => getEffectiveProductBasePrice(product, effectiveTierQuantity, isWholesaleEnabled),
    [product, effectiveTierQuantity, isWholesaleEnabled]
  );

  const isAvailable = product ? !isProductUnavailable(product) : false;
  const isOutOfStock = product ? isProductOutOfStock(product) : false;
  const isConsultation = product ? isProductConsultation(product.productType) : false;

  const hasInventory = product ? product.manageStock !== false && product.stockQuantity !== null && product.stockQuantity !== undefined : false;
  const baseAvailableStock = product && hasInventory ? Math.max(0, product.stockQuantity!) : 999;
  const availableStock = useMemo(() => {
    if (!product) return 999;
    let maxAllowed = baseAvailableStock;
    const selectedIds = new Set(selectedOptionsList.map((o) => o.optionId));
    (product.variants || []).forEach((v) => {
      v.options.forEach((opt) => {
        if (
          selectedIds.has(opt.id) &&
          opt.manageStock !== false &&
          opt.stockQuantity !== null &&
          opt.stockQuantity !== undefined
        ) {
          maxAllowed = Math.min(maxAllowed, Math.max(0, opt.stockQuantity));
        }
      });
    });
    return maxAllowed;
  }, [product, baseAvailableStock, selectedOptionsList]);

  useEffect(() => {
    if (availableStock > 0 && quantity > availableStock) {
      setQuantity(availableStock);
    } else if (quantity < modalMinQty && availableStock >= modalMinQty) {
      setQuantity(modalMinQty);
    }
  }, [availableStock, quantity, modalMinQty]);

  const cleanDescription = useMemo(
    () => stripDescriptionLinks(product?.description),
    [product?.description]
  );

  useLayoutEffect(() => {
    if (!isModalOpen || !cleanDescription || !descriptionEl) {
      if (!cleanDescription || !isModalOpen) {
        setIsDescriptionTruncated(false);
      }
      return;
    }
    if (isDescriptionExpanded) return;

    const checkOverflow = () => {
      setIsDescriptionTruncated(descriptionEl.scrollHeight > descriptionEl.clientHeight + 2);
    };

    checkOverflow();
    const rafId = requestAnimationFrame(checkOverflow);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(checkOverflow) : null;
    ro?.observe(descriptionEl);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [isModalOpen, product?.id, cleanDescription, isDescriptionExpanded, descriptionEl]);
  const hasWeightOrDimensions = Boolean(
    product && (
      (product.weight && String(product.weight).trim()) ||
      (product.width && String(product.width).trim()) ||
      (product.height && String(product.height).trim()) ||
      (product.depth && String(product.depth).trim())
    )
  );

  const handleConsultWhatsApp = () => {
    if (!whatsappNumber || !product) return;
    const storeInfo = storeName ? ` de la tienda ${storeName}` : '';
    const msg = `¡Hola! Quisiera consultar precio y disponibilidad del producto "${product.name}"${storeInfo}.`;
    const url = buildWhatsAppUrl(whatsappNumber, msg);
    window.open(url, '_blank');
  };

  const unitTotal = effectiveBasePrice + optionsTotalExtra;
  const grandTotal = unitTotal * quantity;

  const focusOptionImage = (imageUrl?: string | null) => {
    if (!imageUrl) return;
    const idx = images.indexOf(imageUrl);
    if (idx >= 0) {
      scrollToImage(idx);
    }
  };

  const handleSingleSelect = (
    variantId: string,
    optionId: string,
    isRequired?: boolean,
    optionImageUrl?: string | null
  ) => {
    setSingleSelections((prev) => {
      if (!isRequired && prev[variantId] === optionId) {
        const next = { ...prev };
        delete next[variantId];
        return next;
      }
      focusOptionImage(optionImageUrl);
      return { ...prev, [variantId]: optionId };
    });
    setValidationError(null);
  };

  const handleMultiToggle = (
    variantId: string,
    optionId: string,
    maxSelections?: number | null,
    optionImageUrl?: string | null
  ) => {
    setMultiSelections((prev) => {
      const current = prev[variantId] || [];
      if (current.includes(optionId)) {
        return { ...prev, [variantId]: current.filter((id) => id !== optionId) };
      } else {
        if (maxSelections && current.length >= maxSelections) {
          return prev;
        }
        focusOptionImage(optionImageUrl);
        return { ...prev, [variantId]: [...current, optionId] };
      }
    });
    setValidationError(null);
  };

  const handleAddToCart = () => {
    if (!product || !isAvailable || isOutOfStock || isConsultation) return;

    if (quantity < modalMinQty) {
      setValidationError(
        product.wholesaleMinMessage?.trim() ||
          `El pedido mínimo para este producto es de ${wholesaleMinQty} unidades.`
      );
      return;
    }

    for (const v of product.variants || []) {
      if (v.selectionType === 'una') {
        if (v.isRequired && !singleSelections[v.id]) {
          setValidationError(`Por favor selecciona una opción para "${v.title}".`);
          return;
        }
      } else {
        const count = (multiSelections[v.id] || []).length;
        const enforceLimits = v.selectionType !== 'ilimitadas';
        if (v.isRequired && count === 0) {
          setValidationError(`Por favor selecciona al menos una opción para "${v.title}".`);
          return;
        }
        if (enforceLimits && v.minSelections && count < v.minSelections) {
          setValidationError(`Selecciona al menos ${v.minSelections} opciones en "${v.title}".`);
          return;
        }
        if (enforceLimits && v.maxSelections && count > v.maxSelections) {
          setValidationError(`Puedes seleccionar como máximo ${v.maxSelections} opciones en "${v.title}".`);
          return;
        }
      }
    }

    if (!product) return;
    addItem(product, quantity, selectedOptionsList);
    onClose();
  };

  return (
    <Sheet open={isModalOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-md lg:max-w-lg p-0 gap-0 bg-white dark:bg-[#212121] text-slate-900 dark:text-white flex flex-col shadow-2xl border-l-0 sm:border-l border-slate-200 dark:border-neutral-700/70 h-full max-h-screen overscroll-y-contain"
      >
        <SheetTitle className="sr-only">{product?.name || 'Detalle del producto'}</SheetTitle>
        <SheetDescription className="sr-only">
          Selecciona cantidad y variantes para agregar este producto al pedido.
        </SheetDescription>

        {product && (
          <>
            {/* Entire Content is Scrollable (Image + Details scroll together) */}
            <div data-lenis-prevent="" className="flex-1 overflow-y-auto">
              {/* Top Image Carousel Area */}
              <div
                className={`relative w-full bg-slate-100 dark:bg-[#161616] overflow-hidden select-none transition-all duration-300 ease-out ${
                  images.length === 0
                  ? 'h-44 sm:h-40'
                  : isImageExpanded
                  ? 'h-[46vh] min-h-[300px] max-h-[420px] sm:h-auto sm:min-h-[320px] sm:max-h-[72vh]'
                  : 'h-52 sm:h-44 md:h-48'
              }`}
            >
              {images.length > 0 ? (
                <div
                  ref={carouselRef}
                  onScroll={handleScroll}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  onClick={handleImageClick}
                  title={isImageExpanded ? 'Reducir imagen' : 'Ver imagen completa'}
                  className={`w-full flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar touch-pan-x ${
                    isImageExpanded ? 'h-full sm:h-auto items-center cursor-zoom-out' : 'h-full cursor-zoom-in'
                  }`}
                >
                  {images.map((img, idx) => (
                    <div
                      key={`${img}-${idx}`}
                      className={`w-full shrink-0 snap-center flex items-center justify-center ${
                        isImageExpanded ? 'h-full sm:h-auto' : 'h-full'
                      }`}
                    >
                      <img
                        key={img}
                        src={img}
                        alt={`${product.name} - ${idx + 1}`}
                        loading={idx === 0 ? 'eager' : 'lazy'}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className={`w-full pointer-events-none select-none ${
                          isImageExpanded
                            ? 'h-full sm:h-auto sm:max-h-[72vh] object-contain'
                            : 'h-full object-cover object-center'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-neutral-400 text-sm">
                  Sin imagen
                </div>
              )}

              {/* Back edge button */}
              <EdgeBackButton
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="absolute top-3 left-0 z-20 backdrop-blur-xs shadow-lg transition-transform active:scale-95"
                aria-label="Volver"
              />

              {/* Image Counter */}
              {images.length > 1 && (
                <Badge className="absolute bottom-3 right-3 z-20 px-2.5 py-1 h-auto bg-black/70 text-white text-xs font-bold rounded-md shadow-md backdrop-blur-xs pointer-events-none border-0 tabular-nums">
                  {selectedImageIndex + 1}/{images.length}
                </Badge>
              )}
            </div>

            {/* Thin Horizontal Carousel Scroll Bar (matching CatalogView carousel style) */}
            {images.length > 1 && (
              <div className="px-5 sm:px-6 pt-3">
                <div
                  onClick={handleTrackClick}
                  className="h-1 sm:h-1.5 w-full bg-slate-200/80 dark:bg-neutral-800 rounded-full relative overflow-hidden cursor-pointer group/track"
                  title="Haz clic para cambiar de imagen"
                  role="slider"
                  aria-label="Progreso de imágenes del producto"
                  aria-valuemin={1}
                  aria-valuemax={images.length}
                  aria-valuenow={selectedImageIndex + 1}
                >
                  <div
                    className="h-full rounded-full transition-all duration-150 absolute top-0 group-hover/track:brightness-110"
                    style={{
                      backgroundColor: primaryColor,
                      width: `${thumbWidth}%`,
                      left: `${(scrollProgress / 100) * (100 - thumbWidth)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Content Body */}
            <div className={`p-5 sm:p-6 space-y-5 pb-8 ${images.length > 1 ? 'pt-3.5 sm:pt-4' : ''}`}>
              {/* Title & Price */}
              <div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white uppercase tracking-wide">
                    {product.name}
                  </h2>
                </div>

              {cleanDescription && (
                <div className="mt-3">
                  <p
                    ref={setDescriptionEl}
                    className={`text-xs sm:text-sm text-slate-600 dark:text-neutral-300 leading-relaxed whitespace-pre-line ${
                      isDescriptionExpanded ? '' : 'line-clamp-6'
                    }`}
                  >
                    {cleanDescription}
                  </p>
                  {(isDescriptionTruncated || isDescriptionExpanded) && (
                    <button
                      type="button"
                      onClick={() => setIsDescriptionExpanded((prev) => !prev)}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs sm:text-sm font-semibold hover:underline cursor-pointer"
                      style={{ color: primaryColor }}
                    >
                      <span>{isDescriptionExpanded ? 'Ver menos' : 'Ver más'}</span>
                      {isDescriptionExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              )}

              {hasWeightOrDimensions && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-neutral-300">
                  {product.weight && String(product.weight).trim() && (
                    <Badge variant="outline" className="h-auto px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#262626] border-slate-200 dark:border-neutral-700 font-normal">
                      <strong className="font-semibold text-slate-800 dark:text-neutral-100">Peso:</strong>{' '}
                      {product.weight}
                    </Badge>
                  )}
                  {product.width && String(product.width).trim() && (
                    <Badge variant="outline" className="h-auto px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#262626] border-slate-200 dark:border-neutral-700 font-normal">
                      <strong className="font-semibold text-slate-800 dark:text-neutral-100">Ancho:</strong>{' '}
                      {product.width}
                    </Badge>
                  )}
                  {product.height && String(product.height).trim() && (
                    <Badge variant="outline" className="h-auto px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#262626] border-slate-200 dark:border-neutral-700 font-normal">
                      <strong className="font-semibold text-slate-800 dark:text-neutral-100">Alto:</strong>{' '}
                      {product.height}
                    </Badge>
                  )}
                  {product.depth && String(product.depth).trim() && (
                    <Badge variant="outline" className="h-auto px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#262626] border-slate-200 dark:border-neutral-700 font-normal">
                      <strong className="font-semibold text-slate-800 dark:text-neutral-100">Profundidad:</strong>{' '}
                      {product.depth}
                    </Badge>
                  )}
                </div>
              )}

              {/* Wholesale Pricing Tiers & Minimum Notice (shown only when configured) */}
              {!isConsultation && (sortedWholesaleTiers.length > 0 || wholesaleMinQty > 1) && (
                <div className="mt-4 rounded-xl border border-slate-200 dark:border-neutral-700/80 bg-slate-50/80 dark:bg-[#262626]/70 p-3 space-y-2">
                  {wholesaleMinQty > 1 && (
                    <p className="text-xs font-semibold text-slate-700 dark:text-neutral-200">
                      {product.wholesaleMinMessage?.trim() ||
                        `Pedido mínimo: ${wholesaleMinQty} unidades${
                          sumWholesaleVariants && (product.variants?.length || 0) > 0
                            ? ' (puedes combinar variantes)'
                            : ''
                        }`}
                    </p>
                  )}
                  {sortedWholesaleTiers.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                        Precios por mayor
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {sortedWholesaleTiers.map((tier) => {
                          const isCurrentTier = activeTier?.id === tier.id;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              disabled={!isAvailable || isOutOfStock || tier.minQuantity > availableStock}
                              onClick={() => {
                                const targetQty =
                                  sumWholesaleVariants && existingCartQtyForProduct > 0
                                    ? Math.max(modalMinQty, tier.minQuantity - existingCartQtyForProduct)
                                    : Math.max(modalMinQty, tier.minQuantity);
                                if (targetQty <= availableStock) {
                                  setQuantity(targetQty);
                                }
                              }}
                              className={`px-2.5 py-2 rounded-lg border text-left transition-all ${
                                isCurrentTier
                                  ? 'bg-white dark:bg-[#303030] shadow-xs'
                                  : 'bg-white/70 dark:bg-[#1f1f1f] border-slate-200 dark:border-neutral-700 hover:border-slate-300 dark:hover:border-neutral-600'
                              }`}
                              style={isCurrentTier ? { borderColor: primaryColor } : {}}
                            >
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400">
                                Desde {tier.minQuantity} u.
                              </div>
                              <div
                                className="text-xs sm:text-sm font-extrabold tabular-nums"
                                style={isCurrentTier ? { color: primaryColor } : {}}
                              >
                                {formatMoney(tier.unitPrice, hideDecimals, currencySymbol)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      {activeTier && effectiveBasePrice < retailPrice && (
                        <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          Precio mayorista aplicado ({formatMoney(effectiveBasePrice, hideDecimals, currencySymbol)} c/u vs. {formatMoney(retailPrice, hideDecimals, currencySymbol)}).
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quantity Stepper Row */}
            {!isConsultation && (
              <>
                <Separator className="bg-slate-200 dark:bg-neutral-700/70" />
                <div className="flex items-center justify-between py-2">
                  <span className="text-sm font-semibold text-slate-700 dark:text-neutral-200">
                    Cantidad
                  </span>

                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      size="icon-sm"
                      onClick={() => setQuantity((q) => Math.max(modalMinQty, q - 1))}
                      disabled={quantity <= modalMinQty || isOutOfStock || !isAvailable}
                      style={{ backgroundColor: primaryColor }}
                      className="rounded-full text-white font-bold disabled:opacity-40 hover:brightness-110 active:scale-95 transition-all shadow-xs border-0"
                      aria-label="Restar una unidad"
                    >
                      <Minus className="w-3.5 h-3.5 stroke-[3]" />
                    </Button>
                    <SpinningNumber
                      value={String(quantity)}
                      className="w-6 justify-center font-bold text-base text-slate-900 dark:text-white"
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      onClick={() => setQuantity((q) => Math.min(availableStock, q + 1))}
                      disabled={isOutOfStock || !isAvailable || quantity >= availableStock}
                      style={{ backgroundColor: primaryColor }}
                      className="rounded-full text-white font-bold disabled:opacity-40 hover:brightness-110 active:scale-95 transition-all shadow-xs border-0"
                      aria-label="Sumar una unidad"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    </Button>
                  </div>
                </div>
              </>
            )}

            {/* Product Variants (if configured) */}
            {product.variants && product.variants.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-neutral-700/70">
                {product.variants.map((variant) => {
                  const isSingle = variant.selectionType === 'una';

                  return (
                    <div key={variant.id} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-300">
                          {variant.title}{' '}
                          {variant.isRequired && <span className="text-rose-500">*</span>}
                        </span>
                        <span className="text-[13px] text-slate-400 dark:text-neutral-400">
                          {isSingle
                            ? variant.isRequired
                              ? 'Selecciona 1'
                              : 'Opcional (máx. 1)'
                            : variant.selectionType === 'ilimitadas'
                            ? variant.isRequired
                              ? 'Selecciona al menos 1'
                              : 'Opcional'
                            : variant.minSelections && variant.maxSelections
                            ? variant.minSelections === variant.maxSelections
                              ? `Elige ${variant.minSelections}`
                              : `Mín. ${variant.minSelections} · Máx. ${variant.maxSelections}`
                            : variant.minSelections
                            ? `Mínimo ${variant.minSelections}`
                            : variant.maxSelections
                            ? `Máximo ${variant.maxSelections}`
                            : variant.isRequired
                            ? 'Selecciona al menos 1'
                            : 'Opcional'}
                        </span>
                      </div>

                      {(() => {
                        const visibleOptions = variant.options.filter(
                          (opt) => opt.visible !== false
                        );
                        const renderOptionButton = (opt: VariantOption) => {
                          const isOptOutOfStock = isOptionOutOfStock(opt);
                          const isSelected = isSingle
                            ? singleSelections[variant.id] === opt.id
                            : (multiSelections[variant.id] || []).includes(opt.id);

                          const optPrice =
                            typeof opt.price === 'string' ? parseFloat(opt.price) : opt.price || 0;

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isOptOutOfStock}
                              onClick={() => {
                                if (isOptOutOfStock) return;
                                if (isSingle) {
                                  handleSingleSelect(
                                    variant.id,
                                    opt.id,
                                    variant.isRequired,
                                    opt.imageUrl
                                  );
                                } else {
                                  handleMultiToggle(
                                    variant.id,
                                    opt.id,
                                    variant.selectionType === 'ilimitadas'
                                      ? null
                                      : variant.maxSelections,
                                    opt.imageUrl
                                  );
                                }
                              }}
                              className={`w-full flex items-center justify-between p-3 rounded-lg text-left text-xs sm:text-sm font-medium transition-colors border ${
                                isOptOutOfStock
                                  ? 'bg-slate-50 dark:bg-[#1d1d1d] text-slate-400 dark:text-neutral-500 border-slate-200 dark:border-neutral-700/50 cursor-not-allowed opacity-60'
                                  : isSelected
                                  ? 'bg-slate-100 dark:bg-[#303030] text-slate-900 dark:text-white shadow-xs'
                                  : 'bg-white dark:bg-[#262626] border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 hover:border-slate-300 dark:hover:border-neutral-600'
                              }`}
                              style={isSelected && !isOptOutOfStock ? { borderColor: primaryColor } : {}}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`w-4 h-4 rounded-full flex items-center justify-center border shrink-0 transition-all ${
                                    isSelected && !isOptOutOfStock
                                      ? 'text-white'
                                      : 'border-slate-300 dark:border-neutral-600'
                                  }`}
                                  style={
                                    isSelected && !isOptOutOfStock
                                      ? { backgroundColor: primaryColor, borderColor: primaryColor }
                                      : {}
                                  }
                                >
                                  {isSelected && !isOptOutOfStock && (
                                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  )}
                                </div>
                                {opt.imageUrl && (
                                  <img
                                    src={opt.imageUrl}
                                    alt={opt.name}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    className="w-9 h-9 rounded-md object-cover shrink-0 border border-slate-200/80 dark:border-neutral-700 bg-slate-100 dark:bg-[#1b1b1b]"
                                  />
                                )}
                                <span className="truncate">{opt.name}</span>
                                {isOptOutOfStock && (
                                  <span className="text-[12px] font-bold text-rose-500 bg-rose-50 dark:bg-rose-950/50 px-1.5 py-0.5 rounded shrink-0">
                                    Sin stock
                                  </span>
                                )}
                              </div>

                              {optPrice > 0 && !isOptOutOfStock && (
                                <span
                                  className="font-bold ml-2 shrink-0"
                                  style={{ color: primaryColor }}
                                >
                                  +{formatMoney(optPrice, hideDecimals, currencySymbol)}
                                </span>
                              )}
                            </button>
                          );
                        };

                        if (visibleOptions.length > 20) {
                          return (
                            <VirtualizedVariantOptions
                              options={visibleOptions}
                              renderOption={renderOptionButton}
                            />
                          );
                        }

                        return (
                          <div className="grid grid-cols-1 gap-1.5">
                            {visibleOptions.map(renderOptionButton)}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Validation Error */}
            {validationError && (
              <Alert
                variant="destructive"
                className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <AlertDescription className="text-xs text-rose-700 dark:text-rose-300">
                  {validationError}
                </AlertDescription>
              </Alert>
            )}
          </div>
        </div>

        {/* Bottom Pinned Add to Cart CTA */}
        <div className="p-4 sm:p-5 bg-slate-50 dark:bg-[#1b1b1b] border-t border-slate-200 dark:border-neutral-700/70 shrink-0 z-20">
          {isConsultation ? (
            <Button
              type="button"
              onClick={handleConsultWhatsApp}
              className="w-full h-auto text-white py-3.5 px-4 rounded-lg font-bold flex items-center justify-center gap-2 shadow-xl hover:brightness-105 active:scale-98 transition-all bg-emerald-600 hover:bg-emerald-700 border-0"
            >
              <MessageCircle className="w-5 h-5" />
              <span className="text-sm sm:text-base font-bold">Consultar por WhatsApp</span>
            </Button>
          ) : !isAvailable ? (
            <Button
              type="button"
              disabled
              variant="secondary"
              className="w-full h-auto text-slate-400 dark:text-neutral-500 bg-slate-200 dark:bg-neutral-800 py-3.5 px-4 rounded-xl font-bold flex items-center justify-center shadow-none cursor-not-allowed text-sm sm:text-base select-none"
            >
              No disponible
            </Button>
          ) : isOutOfStock ? (
            <Button
              type="button"
              disabled
              variant="secondary"
              className="w-full h-auto text-slate-400 dark:text-neutral-500 bg-slate-200 dark:bg-neutral-800 py-3.5 px-4 rounded-xl font-bold flex items-center justify-center shadow-none cursor-not-allowed text-sm sm:text-base select-none"
            >
              Sin stock
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleAddToCart}
              style={{ backgroundColor: primaryColor }}
              className="w-full h-auto text-white py-3.5 px-4 rounded-lg font-bold flex items-center justify-between shadow-xl hover:brightness-105 active:scale-98 transition-all border-0"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-wide">Agregar</span>
                <Badge
                  variant="secondary"
                  className="bg-black/25 hover:bg-black/25 text-white border-0 px-2.5 py-0.5 rounded text-xs font-semibold tabular-nums h-auto"
                >
                  {quantity} {quantity === 1 ? 'item' : 'items'}
                </Badge>
              </div>
              <SpinningNumber
                value={formatMoney(grandTotal, hideDecimals, currencySymbol)}
                className="text-sm sm:text-base font-bold"
              />
            </Button>
          )}
        </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
});

