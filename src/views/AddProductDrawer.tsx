import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Product, ProductSku, ProductVariant, ProductWholesaleTier, StoreCategoryItem, StoreBrandItem } from '../types';
import { availableBadges, sanitizeProductBadges } from '../mockData';
import {
  MAX_VARIANT_OPTION_IMAGES,
  resolveProductFallbackVariantCover,
  resolveVariantOptionImages,
} from '../../lib/variantImages';
import {
  MAX_HYBRID_SKU_COMBINATIONS,
  buildSkuCombinationKey,
  estimateHybridCombinationCount,
  generateHybridProductSkus,
  getCombinableVariants,
  isCombinableVariantAxis,
  resolveSkuImages,
} from '../../lib/variantCombinations';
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
  IoPencilOutline,
} from '../components/Icons';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { useUnsavedChanges, useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { notifyAction } from '../components/ActionToast';
import { formatPriceNumber } from '../utils/formatMoney';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Field, FieldLabel } from '../components/ui/field';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '../components/ui/input-group';
import { Label } from '../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Switch } from '../components/ui/switch';
import { Textarea } from '../components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Spinner } from '../components/ui/spinner';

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
  categoriesFull?: StoreCategoryItem[];
  onCreateCategory?: (params: {
    name: string;
    parentId?: string | null;
    imageUrl?: string | null;
  }) => Promise<{ success: boolean; category?: StoreCategoryItem | null; error?: string } | void>;
  brandsFull?: StoreBrandItem[];
  onCreateBrand?: (params: {
    name: string;
    imageUrl?: string | null;
  }) => Promise<{ success: boolean; brand?: StoreBrandItem | null; error?: string } | void>;
  initialProduct?: Product | null;
  isDuplicating?: boolean;
  isLimitReached?: boolean;
  effectiveLimit?: number | null;
  moduleMayoristas?: boolean;
  currency?: string;
  readOnly?: boolean;
}

type MoreOptionsPage = 'menu' | 'minOrder' | 'variants' | 'dimensions' | 'codes';

export const AddProductDrawer: React.FC<AddProductDrawerProps> = ({
  isOpen,
  onClose,
  onAddProduct,
  existingCategories = [],
  categoriesFull = [],
  onCreateCategory,
  brandsFull = [],
  onCreateBrand,
  initialProduct,
  isDuplicating = false,
  isLimitReached = false,
  effectiveLimit,
  moduleMayoristas = false,
  currency = 'PEN',
  readOnly = false,
}) => {
  const isCreatingNew = !initialProduct || isDuplicating;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const variantPhotoInputRef = useRef<HTMLInputElement>(null);
  const skuPhotoInputRef = useRef<HTMLInputElement>(null);
  const currencyCode = (currency || 'PEN').toUpperCase();
  const currencySymbol =
    currencyCode === 'USD' ? '$' : currencyCode === 'EUR' ? '€' : 'S/';

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [previousPrice, setPreviousPrice] = useState('');
  const [category, setCategory] = useState(
    initialProduct?.category || (existingCategories.length > 0 ? existingCategories[0] : '')
  );
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() => {
    const raw = initialProduct
      ? [initialProduct.category || '', ...(Array.isArray(initialProduct.categories) ? initialProduct.categories : [])]
      : existingCategories.length > 0
        ? [existingCategories[0]]
        : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of raw) {
      const clean = (c || '').trim();
      if (!clean) continue;
      const low = clean.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        out.push(clean);
      }
    }
    return out;
  });
  const [createdInlineCategories, setCreatedInlineCategories] = useState<string[]>([]);
  const [brandName, setBrandName] = useState<string>(initialProduct?.brand || '');
  const [brandId, setBrandId] = useState<string | null>(initialProduct?.brandId || null);
  const [createdInlineBrands, setCreatedInlineBrands] = useState<StoreBrandItem[]>([]);
  const [isAvailable, setIsAvailable] = useState('Disponible:');
  const [hasStock, setHasStock] = useState(false);
  const [stockQuantity, setStockQuantity] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [selectedBadges, setSelectedBadges] = useState<string[]>(
    initialProduct ? sanitizeProductBadges(initialProduct.badges) : ['Nuevo']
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
  const photoStripRef = useRef<HTMLDivElement>(null);

  // Variants state & toggle
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [skus, setSkus] = useState<ProductSku[]>([]);
  const [variantsEnabled, setVariantsEnabled] = useState(false);
  const [priceByVariant, setPriceByVariant] = useState(false);
  const [collapsedVariants, setCollapsedVariants] = useState<Record<string, boolean>>({});
  const [activeVariantPhotoTarget, setActiveVariantPhotoTarget] = useState<{
    vIdx: number;
    oIdx: number;
  } | null>(null);
  const [uploadingOptionKey, setUploadingOptionKey] = useState<string | null>(null);
  const [variantPhotoPopoverKey, setVariantPhotoPopoverKey] = useState<string | null>(null);
  const [activeSkuPhotoTargetKey, setActiveSkuPhotoTargetKey] = useState<string | null>(null);
  const [uploadingSkuKey, setUploadingSkuKey] = useState<string | null>(null);
  const [skuPhotoPopoverKey, setSkuPhotoPopoverKey] = useState<string | null>(null);
  const [expandedSkuCodeKeys, setExpandedSkuCodeKeys] = useState<Record<string, boolean>>({});

  // Wholesale (Mayoristas) state
  const [wholesaleMinQuantity, setWholesaleMinQuantity] = useState<number>(1);
  const [wholesaleMinMessage, setWholesaleMinMessage] = useState<string>('');
  const [wholesaleSumVariants, setWholesaleSumVariants] = useState<boolean>(true);
  const [wholesaleTiers, setWholesaleTiers] = useState<ProductWholesaleTier[]>([]);
  const [isWholesaleExpanded, setIsWholesaleExpanded] = useState<boolean>(false);
  const [isAddingTierRow, setIsAddingTierRow] = useState<boolean>(false);
  const [draftTierQty, setDraftTierQty] = useState<string>('');
  const [draftTierPrice, setDraftTierPrice] = useState<string>('');

  // Inline Categoría combobox state
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const categoryComboboxRef = useRef<HTMLDivElement>(null);
  const categoryInputRef = useRef<HTMLInputElement>(null);

  // Inline Marca combobox state
  const [isBrandMenuOpen, setIsBrandMenuOpen] = useState(false);
  const [brandSearchQuery, setBrandSearchQuery] = useState('');
  const brandComboboxRef = useRef<HTMLDivElement>(null);
  const brandInputRef = useRef<HTMLInputElement>(null);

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
    const savedVariantImgs = (initialProduct?.variants || []).flatMap((v) =>
      (v.options || []).flatMap((o) => resolveVariantOptionImages(o))
    );
    const savedSkuImgs = (initialProduct?.skus || []).flatMap((s) => resolveSkuImages(s));
    const savedSet = new Set([
      ...(initialProduct?.images || []),
      ...(initialProduct?.imageUrl ? [initialProduct.imageUrl] : []),
      ...savedVariantImgs,
      ...savedSkuImgs,
    ]);
    for (const url of pendingUploadedImagesRef.current) {
      if (url && !savedSet.has(url)) {
        deleteImageFromR2(url);
      }
    }
    pendingUploadedImagesRef.current.clear();
  };

  useUnsavedGuard({
    isDirty: !readOnly && isDirty,
    save: async () => {
      if (readOnly) return false;
      const form = formRef.current;
      if (!form) return false;
      if (!form.reportValidity()) return false;
      return await performSave({ closeAfterSave: false });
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
    setIsBrandMenuOpen(false);
    setBrandSearchQuery('');
    setCreatedInlineBrands([]);
    setActivePreviewIdx(0);
    pendingUploadedImagesRef.current.clear();

    if (initialProduct) {
      setName(initialProduct.name || '');
      setDescription(initialProduct.description || '');
      setPrice(initialProduct.price !== undefined ? initialProduct.price.toString() : '');
      setPreviousPrice(
        initialProduct.previousPrice !== undefined ? initialProduct.previousPrice.toString() : ''
      );
      const initCatsRaw = [
        initialProduct.category || '',
        ...(Array.isArray(initialProduct.categories) ? initialProduct.categories : []),
      ];
      const initSeen = new Set<string>();
      const initCats: string[] = [];
      for (const c of initCatsRaw) {
        const clean = (c || '').trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (!initSeen.has(low)) {
          initSeen.add(low);
          initCats.push(clean);
        }
      }
      if (initCats.length === 0 && existingCategories.length > 0) {
        initCats.push(existingCategories[0]);
      }
      setSelectedCategories(initCats);
      setCategory(initCats[0] || '');
      setCreatedInlineCategories([]);
      const initBrandName = (initialProduct.brand || '').trim();
      setBrandName(initBrandName);
      setBrandId(initialProduct.brandId || null);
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
      setSelectedBadges(sanitizeProductBadges(initialProduct.badges));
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
        const optIdRemap = new Map<string, string>();
        const normalizedVariants = initialProduct.variants.map((v, vIdx) => {
          const selType = v.selectionType || 'una';
          return {
            ...v,
            ...(isDuplicating ? { id: `v-${now}-${vIdx}` } : {}),
            isCombinable: Boolean(v.isCombinable) && selType === 'una',
            options: (v.options || []).map((o, oIdx) => {
              const tracksOpt =
                o.manageStock !== undefined
                  ? Boolean(o.manageStock)
                  : Boolean(o.hasStock) && typeof o.stockQuantity === 'number';
              const normalizedOptImages = resolveVariantOptionImages(o);
              const nextOptId = isDuplicating ? `opt-${now}-${vIdx}-${oIdx}` : o.id;
              if (isDuplicating && o.id) {
                optIdRemap.set(o.id, nextOptId);
              }
              return {
                ...o,
                id: nextOptId,
                images: normalizedOptImages,
                imageUrl: normalizedOptImages[0] || undefined,
                manageStock: tracksOpt,
                hasStock: tracksOpt ? (typeof o.stockQuantity === 'number' ? o.stockQuantity > 0 : true) : true,
              };
            }),
          };
        });
        setVariants(normalizedVariants);
        setVariantsEnabled(true);
        const normalizedSkus: ProductSku[] = Array.isArray(initialProduct.skus)
          ? initialProduct.skus.map((s, sIdx) => {
              const nextOptIds = (Array.isArray(s.optionIds) ? s.optionIds : []).map((id) =>
                isDuplicating ? optIdRemap.get(id) || id : id
              );
              const skuImgs = resolveSkuImages(s);
              const tracksSku =
                s.manageStock !== undefined
                  ? Boolean(s.manageStock)
                  : Boolean(s.hasStock) && typeof s.stockQuantity === 'number';
              const skuQty =
                tracksSku && s.stockQuantity !== undefined && s.stockQuantity !== null
                  ? Number(s.stockQuantity)
                  : undefined;
              return {
                ...s,
                id: isDuplicating ? `sku-${now}-${sIdx}` : s.id,
                optionIds: nextOptIds,
                combinationKey: isDuplicating
                  ? buildSkuCombinationKey(nextOptIds)
                  : s.combinationKey || buildSkuCombinationKey(nextOptIds),
                manageStock: tracksSku,
                stockQuantity: skuQty,
                hasStock: tracksSku ? (skuQty !== undefined ? skuQty > 0 : s.hasStock !== false) : true,
                visible: s.visible !== false,
                ...(isDuplicating ? { barcode: undefined } : {}),
                images: skuImgs,
                imageUrl: skuImgs[0] || undefined,
              };
            })
          : [];
        setSkus(normalizedSkus);
        const hasOptPrices = normalizedVariants.some((v) =>
          (v.options || []).some((o) => Number(o.price || 0) > 0)
        );
        setPriceByVariant(hasOptPrices);
        const defaultCollapsedMap: Record<string, boolean> = {};
        normalizedVariants.forEach((v) => {
          defaultCollapsedMap[v.id] = true;
        });
        setCollapsedVariants(defaultCollapsedMap);
      } else {
        setVariants([]);
        setSkus([]);
        setVariantsEnabled(false);
        setPriceByVariant(false);
        setCollapsedVariants({});
      }

      const initMinQty =
        typeof initialProduct.wholesaleMinQuantity === 'number' &&
        initialProduct.wholesaleMinQuantity >= 1
          ? Math.trunc(initialProduct.wholesaleMinQuantity)
          : 1;
      const initMinMsg = initialProduct.wholesaleMinMessage || '';
      const initSumVar = initialProduct.wholesaleSumVariants !== false;
      const initTiers = Array.isArray(initialProduct.wholesaleTiers)
        ? initialProduct.wholesaleTiers
            .map((t, idx) => ({
              id: isDuplicating ? `wt-${Date.now()}-${idx}` : t.id || `wt-${Date.now()}-${idx}`,
              minQuantity: Math.max(2, Math.trunc(Number(t.minQuantity) || 2)),
              unitPrice: Math.max(0, Number(t.unitPrice) || 0),
              sortOrder: typeof t.sortOrder === 'number' ? t.sortOrder : idx,
            }))
            .sort((a, b) => a.minQuantity - b.minQuantity)
        : [];
      setWholesaleMinQuantity(initMinQty);
      setWholesaleMinMessage(initMinMsg);
      setWholesaleSumVariants(initSumVar);
      setWholesaleTiers(initTiers);
      setIsWholesaleExpanded(initMinQty > 1 || initTiers.length > 0 || Boolean(initMinMsg.trim()));
      setIsAddingTierRow(false);
      setDraftTierQty('');
      setDraftTierPrice('');
      setVariantPhotoPopoverKey(null);
      setSkuPhotoPopoverKey(null);
      setExpandedSkuCodeKeys({});
      setIsDirty(false);
    } else {
      setName('');
      setDescription('');
      setPrice('');
      setPreviousPrice('');
      const defaultNewCat = existingCategories.length > 0 ? [existingCategories[0]] : [];
      setSelectedCategories(defaultNewCat);
      setCategory(defaultNewCat[0] || '');
      setCreatedInlineCategories([]);
      setBrandName('');
      setBrandId(null);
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
      setSkus([]);
      setVariantsEnabled(false);
      setPriceByVariant(false);
      setCollapsedVariants({});
      setWholesaleMinQuantity(1);
      setWholesaleMinMessage('');
      setWholesaleSumVariants(true);
      setWholesaleTiers([]);
      setIsWholesaleExpanded(false);
      setIsAddingTierRow(false);
      setDraftTierQty('');
      setDraftTierPrice('');
      setVariantPhotoPopoverKey(null);
      setSkuPhotoPopoverKey(null);
      setExpandedSkuCodeKeys({});
      setIsDirty(false);
    }
  }, [initialProduct?.id, isDuplicating, isOpen]);

  useEffect(() => {
    const strip = photoStripRef.current;
    if (!strip) return;
    const activeThumb = strip.querySelector<HTMLElement>(`[data-photo-idx="${activePreviewIdx}"]`);
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [activePreviewIdx, images.length]);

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

  useEffect(() => {
    if (!isBrandMenuOpen) return;
    const raf = window.requestAnimationFrame(() => {
      brandInputRef.current?.focus();
    });
    const handleClickOutside = (event: MouseEvent) => {
      if (
        brandComboboxRef.current &&
        !brandComboboxRef.current.contains(event.target as Node)
      ) {
        setIsBrandMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isBrandMenuOpen]);

  type CategoryOptionNode = {
    id: string;
    name: string;
    depth: number;
    parentName: string | null;
  };

  const categoryOptionTree = useMemo<CategoryOptionNode[]>(() => {
    const byLower = new Map<string, StoreCategoryItem>();
    const items: StoreCategoryItem[] = [];
    (categoriesFull || []).forEach((c, idx) => {
      const cleanName = (c?.name || '').trim();
      if (!cleanName) return;
      const low = cleanName.toLowerCase();
      if (byLower.has(low)) return;
      const item: StoreCategoryItem = {
        id: String(c.id || `cat_${idx}`),
        name: cleanName,
        sortOrder: typeof c.sortOrder === 'number' ? c.sortOrder : idx,
        isVisible: c.isVisible !== false,
        imageUrl: c.imageUrl || null,
        parentId: c.parentId ? String(c.parentId) : null,
      };
      byLower.set(low, item);
      items.push(item);
    });
    const appendName = (rawName: string) => {
      const clean = (rawName || '').trim();
      if (!clean) return;
      const low = clean.toLowerCase();
      if (byLower.has(low)) return;
      const item: StoreCategoryItem = {
        id: `cat_name_${low}`,
        name: clean,
        sortOrder: items.length,
        isVisible: true,
        imageUrl: null,
        parentId: null,
      };
      byLower.set(low, item);
      items.push(item);
    };
    existingCategories.forEach(appendName);
    createdInlineCategories.forEach(appendName);
    selectedCategories.forEach(appendName);

    const byId = new Map(items.map((i) => [i.id, i]));
    const childrenMap = new Map<string, StoreCategoryItem[]>();
    const roots: StoreCategoryItem[] = [];
    for (const item of items) {
      const validParent =
        item.parentId && item.parentId !== item.id && byId.has(item.parentId)
          ? item.parentId
          : null;
      if (!validParent) {
        roots.push(item);
      } else {
        const list = childrenMap.get(validParent) || [];
        list.push(item);
        childrenMap.set(validParent, list);
      }
    }
    const sortFn = (a: StoreCategoryItem, b: StoreCategoryItem) =>
      a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    roots.sort(sortFn);
    childrenMap.forEach((list) => list.sort(sortFn));

    const flat: CategoryOptionNode[] = [];
    const visited = new Set<string>();
    const walk = (item: StoreCategoryItem, depth: number, parentName: string | null) => {
      if (visited.has(item.id)) return;
      visited.add(item.id);
      flat.push({ id: item.id, name: item.name, depth, parentName });
      for (const kid of childrenMap.get(item.id) || []) {
        walk(kid, depth + 1, item.name);
      }
    };
    for (const r of roots) walk(r, 0, null);
    for (const item of items) {
      if (!visited.has(item.id)) walk(item, 0, null);
    }
    return flat;
  }, [categoriesFull, existingCategories, createdInlineCategories, selectedCategories]);

  const trimmedCategoryQuery = categorySearchQuery.trim();
  const hasExactSavedCategory = categoryOptionTree.some(
    (c) => c.name.toLowerCase() === trimmedCategoryQuery.toLowerCase()
  );
  const filteredCategoryOptions = useMemo(() => {
    const q = trimmedCategoryQuery.toLowerCase();
    if (!q) return categoryOptionTree;
    return categoryOptionTree.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.parentName && c.parentName.toLowerCase().includes(q))
    );
  }, [categoryOptionTree, trimmedCategoryQuery]);

  const toggleProductCategorySelection = (catName: string) => {
    const clean = catName.trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    setSelectedCategories((prev) => {
      const exists = prev.some((c) => c.trim().toLowerCase() === low);
      const next = exists
        ? prev.filter((c) => c.trim().toLowerCase() !== low)
        : [...prev, clean];
      setCategory(next[0] || '');
      return next;
    });
    setIsDirty(true);
  };

  const setPrimaryProductCategory = (catName: string) => {
    const clean = catName.trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    setSelectedCategories((prev) => {
      const rest = prev.filter((c) => c.trim().toLowerCase() !== low);
      const next = [clean, ...rest];
      setCategory(next[0] || '');
      return next;
    });
    setIsDirty(true);
  };

  const handleInlineCreateCategory = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    setCreatedInlineCategories((prev) =>
      prev.some((c) => c.toLowerCase() === low) ? prev : [...prev, clean]
    );
    setSelectedCategories((prev) => {
      if (prev.some((c) => c.trim().toLowerCase() === low)) return prev;
      const next = [...prev, clean];
      setCategory(next[0] || clean);
      return next;
    });
    setCategorySearchQuery('');
    setIsDirty(true);
    if (onCreateCategory && !categoryOptionTree.some((c) => c.name.toLowerCase() === low)) {
      void onCreateCategory({ name: clean });
    }
  };

  const categoryOptionsScrollRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualizeCategories =
    isOpen && isCategoryMenuOpen && filteredCategoryOptions.length > 20;
  const categoryOptionsVirtualizer = useVirtualizer({
    count: shouldVirtualizeCategories ? filteredCategoryOptions.length : 0,
    getScrollElement: () => categoryOptionsScrollRef.current,
    estimateSize: () => 38,
    overscan: 6,
    getItemKey: (idx) => filteredCategoryOptions[idx]?.id ?? idx,
  });
  const categoryOptionVirtualItems = shouldVirtualizeCategories
    ? categoryOptionsVirtualizer.getVirtualItems()
    : [];

  useEffect(() => {
    if (!shouldVirtualizeCategories) return;
    const raf = window.requestAnimationFrame(() => categoryOptionsVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [shouldVirtualizeCategories, filteredCategoryOptions.length, categoryOptionsVirtualizer]);

  const brandOptions = useMemo<StoreBrandItem[]>(() => {
    const byLower = new Map<string, StoreBrandItem>();
    const items: StoreBrandItem[] = [];
    const appendBrand = (b: Partial<StoreBrandItem> | null | undefined, idx: number) => {
      const cleanName = (b?.name || '').trim();
      if (!cleanName) return;
      const low = cleanName.toLowerCase();
      if (byLower.has(low)) {
        const existing = byLower.get(low)!;
        if (existing.id.startsWith('brand_name_') && b?.id && !String(b.id).startsWith('brand_name_')) {
          existing.id = String(b.id);
        }
        if (!existing.imageUrl && b?.imageUrl) {
          existing.imageUrl = b.imageUrl;
        }
        return;
      }
      const normalized: StoreBrandItem = {
        id: String(b?.id || `brand_${idx}`),
        name: cleanName,
        sortOrder: typeof b?.sortOrder === 'number' ? b.sortOrder : idx,
        isVisible: b?.isVisible !== false,
        imageUrl: b?.imageUrl || null,
      };
      byLower.set(low, normalized);
      items.push(normalized);
    };

    (brandsFull || []).forEach((b, idx) => appendBrand(b, idx));
    createdInlineBrands.forEach((b, idx) => appendBrand(b, items.length + idx));
    if (brandName.trim()) {
      appendBrand(
        {
          id: brandId || `brand_name_${brandName.trim().toLowerCase()}`,
          name: brandName.trim(),
          sortOrder: items.length,
          isVisible: true,
          imageUrl: null,
        },
        items.length
      );
    }

    items.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
    );
    return items;
  }, [brandsFull, createdInlineBrands, brandName, brandId]);

  const trimmedBrandQuery = brandSearchQuery.trim();
  const hasExactSavedBrand = brandOptions.some(
    (b) => b.name.toLowerCase() === trimmedBrandQuery.toLowerCase()
  );
  const filteredBrandOptions = useMemo(() => {
    const q = trimmedBrandQuery.toLowerCase();
    if (!q) return brandOptions;
    return brandOptions.filter((b) => b.name.toLowerCase().includes(q));
  }, [brandOptions, trimmedBrandQuery]);

  const handleSelectBrandOption = (opt: StoreBrandItem) => {
    setBrandName(opt.name);
    setBrandId(opt.id && !opt.id.startsWith('brand_name_') ? opt.id : null);
    setBrandSearchQuery('');
    setIsBrandMenuOpen(false);
    setIsDirty(true);
  };

  const handleClearBrand = () => {
    setBrandName('');
    setBrandId(null);
    setIsDirty(true);
  };

  const handleInlineCreateBrand = async (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    const existing = brandOptions.find((b) => b.name.toLowerCase() === low);
    if (existing) {
      handleSelectBrandOption(existing);
      return;
    }

    const tempBrand: StoreBrandItem = {
      id: `brand_name_${low}`,
      name: clean,
      sortOrder: brandOptions.length,
      isVisible: true,
      imageUrl: null,
    };
    setCreatedInlineBrands((prev) =>
      prev.some((b) => b.name.toLowerCase() === low) ? prev : [...prev, tempBrand]
    );
    setBrandName(clean);
    setBrandId(null);
    setBrandSearchQuery('');
    setIsBrandMenuOpen(false);
    setIsDirty(true);

    if (onCreateBrand) {
      const res = await onCreateBrand({ name: clean });
      if (res?.success && res.brand) {
        const persisted = res.brand;
        setCreatedInlineBrands((prev) => {
          const rest = prev.filter((b) => b.name.toLowerCase() !== persisted.name.toLowerCase());
          return [...rest, persisted];
        });
        setBrandName((curr) =>
          curr.trim().toLowerCase() === persisted.name.toLowerCase() ? persisted.name : curr
        );
        setBrandId((currId) => currId || persisted.id);
      }
    }
  };

  const fallbackVariantCover = useMemo(
    () =>
      images.length === 0 && variantsEnabled
        ? resolveProductFallbackVariantCover(variants)
        : null,
    [images.length, variantsEnabled, variants]
  );

  const effectiveSkus = useMemo(() => {
    if (!variantsEnabled || getCombinableVariants(variants).length === 0) return [];
    return generateHybridProductSkus(variants, skus);
  }, [variantsEnabled, variants, skus]);

  const estimatedSkuComboCount = useMemo(
    () => (variantsEnabled ? estimateHybridCombinationCount(variants) : 0),
    [variantsEnabled, variants]
  );

  if (!isOpen) return null;

  const handleRequestClose = () => requestLeave(onClose);

  const handleToggleBadge = (badgeLabel: string) => {
    if (readOnly) return;
    setIsDirty(true);
    if (selectedBadges.includes(badgeLabel)) {
      setSelectedBadges(selectedBadges.filter((b) => b !== badgeLabel));
    } else if (selectedBadges.length < 3) {
      setSelectedBadges([...selectedBadges, badgeLabel]);
    }
  };

  const handleAddImage = () => {
    if (readOnly) return;
    fileInputRef.current?.click();
  };

  const uploadProductImageFile = async (readyFile: File) => {
    if (readOnly) return;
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
    if (readOnly) {
      input.value = '';
      return;
    }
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
    if (readOnly) return;
    const files = Array.from(e.dataTransfer.files || []).filter(
      (f) => f.type.startsWith('image/') || (!f.type && /\.(png|jpe?g|webp|gif|avif)$/i.test(f.name))
    );
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        notifyAction(`"${file.name}" supera los 25MB permitidos.`, 'error');
        continue;
      }
      await uploadProductImageFile(file);
    }
  };

  const handleRemoveImage = (index: number) => {
    if (readOnly) return;
    setIsDirty(true);
    const targetImage = images[index];
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setActivePreviewIdx((curr) => {
        if (next.length === 0) return 0;
        if (index < curr) return Math.max(0, curr - 1);
        return Math.max(0, Math.min(curr, next.length - 1));
      });
      return next;
    });
    if (targetImage && pendingUploadedImagesRef.current.has(targetImage)) {
      pendingUploadedImagesRef.current.delete(targetImage);
      deleteImageFromR2(targetImage);
    }
  };

  const handleSetAsCoverImage = () => {
    if (readOnly) return;
    if (activePreviewIdx <= 0 || activePreviewIdx >= images.length) return;
    setIsDirty(true);
    setImages((prev) => {
      const selected = prev[activePreviewIdx];
      if (!selected) return prev;
      const next = [selected, ...prev.filter((_, idx) => idx !== activePreviewIdx)];
      return next;
    });
    setActivePreviewIdx(0);
    notifyAction('Foto principal actualizada', 'success');
  };

  const cleanupPendingImageIfUnused = (
    url: string,
    nextImages: string[],
    nextVariants: ProductVariant[],
    nextSkus: ProductSku[] = skus
  ) => {
    if (!url || !pendingUploadedImagesRef.current.has(url)) return;
    const stillInProduct = nextImages.includes(url);
    const stillInVariants = nextVariants.some((v) =>
      (v.options || []).some((o) => resolveVariantOptionImages(o).includes(url))
    );
    const stillInSkus = nextSkus.some((s) => resolveSkuImages(s).includes(url));
    if (!stillInProduct && !stillInVariants && !stillInSkus) {
      pendingUploadedImagesRef.current.delete(url);
      deleteImageFromR2(url);
    }
  };

  const handleTriggerVariantOptionUpload = (vIdx: number, oIdx: number) => {
    if (readOnly) return;
    setActiveVariantPhotoTarget({ vIdx, oIdx });
    variantPhotoInputRef.current?.click();
  };

  const handleVariantPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (readOnly) {
      input.value = '';
      return;
    }
    const files = Array.from(input.files || []);
    const target = activeVariantPhotoTarget;
    input.value = '';
    if (files.length === 0 || !target) return;

    const currentOpt = variants[target.vIdx]?.options[target.oIdx];
    const existingCount = resolveVariantOptionImages(currentOpt).length;
    const remainingSlots = Math.max(0, MAX_VARIANT_OPTION_IMAGES - existingCount);
    if (remainingSlots <= 0) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por opción.`, 'error');
      setActiveVariantPhotoTarget(null);
      return;
    }

    const opKey = `${target.vIdx}-${target.oIdx}`;
    setUploadingOptionKey(opKey);
    const uploadedUrls: string[] = [];
    try {
      for (const file of files.slice(0, remainingSlots)) {
        if (file.size > 25 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera los 25MB permitidos.`, 'error');
          continue;
        }
        const res = await uploadImageToR2(file, 'products');
        if (
          res &&
          res.success &&
          res.url &&
          !res.url.startsWith('blob:') &&
          !res.url.startsWith('data:')
        ) {
          pendingUploadedImagesRef.current.add(res.url);
          uploadedUrls.push(res.url);
        } else {
          notifyAction(res?.error || `No se pudo subir "${file.name}".`, 'error');
        }
      }

      if (files.length > remainingSlots) {
        notifyAction(
          `Solo se agregaron ${remainingSlots} foto(s) (máximo ${MAX_VARIANT_OPTION_IMAGES} por opción).`,
          'info'
        );
      }

      if (uploadedUrls.length > 0) {
        setVariants((prev) => {
          const next = [...prev];
          const group = next[target.vIdx];
          const opt = group?.options[target.oIdx];
          if (!group || !opt) return prev;
          const prevImgs = resolveVariantOptionImages(opt);
          const nextImgs = resolveVariantOptionImages({
            images: [...prevImgs, ...uploadedUrls],
          });
          const nextOptions = [...group.options];
          nextOptions[target.oIdx] = {
            ...opt,
            images: nextImgs,
            imageUrl: nextImgs[0] || undefined,
          };
          next[target.vIdx] = { ...group, options: nextOptions };
          return next;
        });
        setIsDirty(true);
      }
    } catch (err: any) {
      notifyAction(err?.message || 'Error al subir la foto de la variante.', 'error');
    } finally {
      setUploadingOptionKey(null);
      setActiveVariantPhotoTarget(null);
    }
  };

  const handleAssignExistingProductImageToOption = (
    vIdx: number,
    oIdx: number,
    imgUrl: string
  ) => {
    if (readOnly) return;
    let reachedLimit = false;
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      const currentImgs = resolveVariantOptionImages(opt);
      const exists = currentImgs.includes(imgUrl);
      if (!exists && currentImgs.length >= MAX_VARIANT_OPTION_IMAGES) {
        reachedLimit = true;
        return prev;
      }
      const nextImgs = exists
        ? currentImgs.filter((u) => u !== imgUrl)
        : resolveVariantOptionImages({ images: [...currentImgs, imgUrl] });
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: nextImgs,
        imageUrl: nextImgs[0] || undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      return next;
    });
    if (reachedLimit) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por opción.`, 'error');
      return;
    }
    setIsDirty(true);
  };

  const handleSetVariantOptionCoverPhoto = (vIdx: number, oIdx: number, imgIdx: number) => {
    if (readOnly || imgIdx <= 0) return;
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      const currentImgs = resolveVariantOptionImages(opt);
      const selected = currentImgs[imgIdx];
      if (!selected) return prev;
      const nextImgs = [selected, ...currentImgs.filter((_, idx) => idx !== imgIdx)];
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: nextImgs,
        imageUrl: nextImgs[0] || undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      return next;
    });
    setIsDirty(true);
    notifyAction('Foto principal de la opción actualizada', 'success');
  };

  const handleRemoveVariantOptionPhoto = (vIdx: number, oIdx: number, imgIdx: number) => {
    if (readOnly) return;
    let removedUrl: string | undefined;
    let nextSnapshot: ProductVariant[] = [];
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      const currentImgs = resolveVariantOptionImages(opt);
      removedUrl = currentImgs[imgIdx];
      const nextImgs = currentImgs.filter((_, idx) => idx !== imgIdx);
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: nextImgs,
        imageUrl: nextImgs[0] || undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      nextSnapshot = next;
      return next;
    });
    if (removedUrl) {
      cleanupPendingImageIfUnused(removedUrl, images, nextSnapshot);
    }
    setIsDirty(true);
  };

  const updateSkuByCombinationKey = (
    combinationKey: string,
    updater: (skuItem: ProductSku) => ProductSku
  ) => {
    if (readOnly) return;
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      return synced.map((s) => (s.combinationKey === combinationKey ? updater(s) : s));
    });
    setIsDirty(true);
  };

  const handleTriggerSkuPhotoUpload = (combinationKey: string) => {
    if (readOnly) return;
    setActiveSkuPhotoTargetKey(combinationKey);
    skuPhotoInputRef.current?.click();
  };

  const handleSkuPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (readOnly) {
      input.value = '';
      return;
    }
    const files = Array.from(input.files || []);
    const targetKey = activeSkuPhotoTargetKey;
    input.value = '';
    if (files.length === 0 || !targetKey) return;

    const currentSku = effectiveSkus.find((s) => s.combinationKey === targetKey);
    const existingCount = resolveSkuImages(currentSku).length;
    const remainingSlots = Math.max(0, MAX_VARIANT_OPTION_IMAGES - existingCount);
    if (remainingSlots <= 0) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por combinación.`, 'error');
      setActiveSkuPhotoTargetKey(null);
      return;
    }

    setUploadingSkuKey(targetKey);
    const uploadedUrls: string[] = [];
    try {
      for (const file of files.slice(0, remainingSlots)) {
        if (file.size > 25 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera los 25MB permitidos.`, 'error');
          continue;
        }
        const res = await uploadImageToR2(file, 'products');
        if (
          res &&
          res.success &&
          res.url &&
          !res.url.startsWith('blob:') &&
          !res.url.startsWith('data:')
        ) {
          pendingUploadedImagesRef.current.add(res.url);
          uploadedUrls.push(res.url);
        } else {
          notifyAction(res?.error || `No se pudo subir "${file.name}".`, 'error');
        }
      }
      if (uploadedUrls.length > 0) {
        updateSkuByCombinationKey(targetKey, (s) => {
          const prevImgs = resolveSkuImages(s);
          const nextImgs = resolveVariantOptionImages({
            images: [...prevImgs, ...uploadedUrls],
          });
          return {
            ...s,
            images: nextImgs,
            imageUrl: nextImgs[0] || undefined,
          };
        });
      }
    } catch (err: any) {
      notifyAction(err?.message || 'Error al subir la foto de la combinación.', 'error');
    } finally {
      setUploadingSkuKey(null);
      setActiveSkuPhotoTargetKey(null);
    }
  };

  const handleAssignExistingProductImageToSku = (combinationKey: string, imgUrl: string) => {
    if (readOnly) return;
    let reachedLimit = false;
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      return synced.map((s) => {
        if (s.combinationKey !== combinationKey) return s;
        const currentImgs = resolveSkuImages(s);
        const exists = currentImgs.includes(imgUrl);
        if (!exists && currentImgs.length >= MAX_VARIANT_OPTION_IMAGES) {
          reachedLimit = true;
          return s;
        }
        const nextImgs = exists
          ? currentImgs.filter((u) => u !== imgUrl)
          : resolveVariantOptionImages({ images: [...currentImgs, imgUrl] });
        return {
          ...s,
          images: nextImgs,
          imageUrl: nextImgs[0] || undefined,
        };
      });
    });
    if (reachedLimit) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por combinación.`, 'error');
      return;
    }
    setIsDirty(true);
  };

  const handleRemoveSkuPhoto = (combinationKey: string, imgIdx: number) => {
    if (readOnly) return;
    let removedUrl: string | undefined;
    let nextSkusSnapshot: ProductSku[] = [];
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      const mapped = synced.map((s) => {
        if (s.combinationKey !== combinationKey) return s;
        const currentImgs = resolveSkuImages(s);
        removedUrl = currentImgs[imgIdx];
        const nextImgs = currentImgs.filter((_, idx) => idx !== imgIdx);
        return {
          ...s,
          images: nextImgs,
          imageUrl: nextImgs[0] || undefined,
        };
      });
      nextSkusSnapshot = mapped;
      return mapped;
    });
    if (removedUrl) {
      cleanupPendingImageIfUnused(removedUrl, images, variants, nextSkusSnapshot);
    }
    setIsDirty(true);
  };

  const handleClearSkuPhotos = (combinationKey: string) => {
    if (readOnly) return;
    let removedUrls: string[] = [];
    let nextSkusSnapshot: ProductSku[] = [];
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      const mapped = synced.map((s) => {
        if (s.combinationKey !== combinationKey) return s;
        removedUrls = resolveSkuImages(s);
        return { ...s, images: [], imageUrl: undefined };
      });
      nextSkusSnapshot = mapped;
      return mapped;
    });
    for (const oldUrl of removedUrls) {
      cleanupPendingImageIfUnused(oldUrl, images, variants, nextSkusSnapshot);
    }
    setIsDirty(true);
    setSkuPhotoPopoverKey(null);
  };

  const handleClearVariantOptionPhoto = (vIdx: number, oIdx: number) => {
    if (readOnly) return;
    let removedUrls: string[] = [];
    let nextSnapshot: ProductVariant[] = [];
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      removedUrls = resolveVariantOptionImages(opt);
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: [],
        imageUrl: undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      nextSnapshot = next;
      return next;
    });
    for (const oldUrl of removedUrls) {
      cleanupPendingImageIfUnused(oldUrl, images, nextSnapshot);
    }
    setIsDirty(true);
    setVariantPhotoPopoverKey(null);
  };

  const parsedDraftTierQty = Math.trunc(Number(draftTierQty));
  const parsedDraftTierPrice = Number(draftTierPrice);
  const isDraftTierValid =
    draftTierQty.trim() !== '' &&
    draftTierPrice.trim() !== '' &&
    Number.isFinite(parsedDraftTierQty) &&
    parsedDraftTierQty >= 2 &&
    Number.isFinite(parsedDraftTierPrice) &&
    parsedDraftTierPrice >= 0;

  const handleConfirmDraftTier = () => {
    if (readOnly || !isDraftTierValid) return;
    const newTier: ProductWholesaleTier = {
      id: `wt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      minQuantity: parsedDraftTierQty,
      unitPrice: Number(parsedDraftTierPrice.toFixed(2)),
    };
    setWholesaleTiers((prev) => {
      const filtered = prev.filter((t) => t.minQuantity !== newTier.minQuantity);
      return [...filtered, newTier]
        .sort((a, b) => a.minQuantity - b.minQuantity)
        .map((t, idx) => ({ ...t, sortOrder: idx }));
    });
    setDraftTierQty('');
    setDraftTierPrice('');
    setIsAddingTierRow(false);
    setIsDirty(true);
  };

  const handleRemoveWholesaleTier = (tierId: string) => {
    if (readOnly) return;
    setWholesaleTiers((prev) =>
      prev.filter((t) => t.id !== tierId).map((t, idx) => ({ ...t, sortOrder: idx }))
    );
    setIsDirty(true);
  };

  const handleAddOption = (variantIndex: number) => {
    if (readOnly) return;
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
    if (readOnly) return;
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
    if (readOnly) return;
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
    if (readOnly) return;
    setVariantsEnabled(nextChecked);
    setIsDirty(true);
    if (nextChecked && variants.length === 0) {
      handleAddVariant();
    }
  };

  const parsedQty = stockQuantity === '' ? 0 : Math.max(0, parseInt(stockQuantity, 10) || 0);
  const handleStepStock = (delta: number) => {
    if (readOnly) return;
    const next = Math.max(0, parsedQty + delta);
    setStockQuantity(String(next));
    setIsDirty(true);
  };

  const performSave = async (options?: { closeAfterSave?: boolean }): Promise<boolean> => {
    const closeAfterSave = options?.closeAfterSave ?? true;
    if (readOnly || isSaving) return false;
    setSaveError(null);
    if (isCreatingNew && isLimitReached) {
      setSaveError(
        `Has alcanzado el límite de ${effectiveLimit || ''} productos de tu plan. No puedes agregar más productos sin ampliar tu plan.`
      );
      return false;
    }

    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const dupOptIdRemap = new Map<string, string>();
    const cleanedVariants = variantsEnabled
      ? variants
          .map((v, vIdx) => {
            const selType = v.selectionType || 'una';
            const isComb = Boolean(v.isCombinable) && selType === 'una';
            return {
              ...v,
              id: isDuplicating ? `v-${now}-${rand}-${vIdx}` : v.id,
              title: v.title.trim(),
              isCombinable: isComb,
              isRequired: isComb ? true : v.isRequired,
              options: v.options
                .filter((o) => o.name.trim().length > 0 || o.price > 0)
                .map((o, oIdx) => {
                  const tracksOpt = Boolean(o.manageStock);
                  const optQty =
                    tracksOpt && o.stockQuantity !== undefined && o.stockQuantity !== null
                      ? Number(o.stockQuantity)
                      : undefined;
                  const cleanOptImgs = resolveVariantOptionImages(o);
                  const nextOptId = isDuplicating ? `opt-${now}-${rand}-${vIdx}-${oIdx}` : o.id;
                  if (isDuplicating && o.id) {
                    dupOptIdRemap.set(o.id, nextOptId);
                  }
                  return {
                    ...o,
                    id: nextOptId,
                    name: o.name.trim(),
                    price: priceByVariant ? Number(o.price) || 0 : 0,
                    manageStock: tracksOpt,
                    stockQuantity: optQty,
                    hasStock: tracksOpt ? (optQty !== undefined ? optQty > 0 : true) : true,
                    images: cleanOptImgs,
                    imageUrl: cleanOptImgs[0] || undefined,
                  };
                }),
            };
          })
          .filter((v) => v.title.length > 0 || v.options.length > 0)
      : [];

    const remappedSourceSkus = skus.map((s) => {
      if (!isDuplicating) return s;
      const nextOptIds = (Array.isArray(s.optionIds) ? s.optionIds : []).map(
        (id) => dupOptIdRemap.get(id) || id
      );
      return {
        ...s,
        optionIds: nextOptIds,
        combinationKey: buildSkuCombinationKey(nextOptIds),
        barcode: undefined,
      };
    });
    const finalSkus: ProductSku[] =
      variantsEnabled && getCombinableVariants(cleanedVariants).length > 0
        ? generateHybridProductSkus(cleanedVariants, remappedSourceSkus, {
            idPrefix: `sku-${now}-${rand}`,
          })
        : [];

    const cleanImgs = images.filter(
      (img) =>
        typeof img === 'string' &&
        img.trim() &&
        !img.startsWith('blob:') &&
        !img.startsWith('data:')
    );
    const keptVariantOptionImgs = cleanedVariants.flatMap((v) =>
      v.options.flatMap((o) => resolveVariantOptionImages(o))
    );
    const keptSkuImgs = finalSkus.flatMap((s) => resolveSkuImages(s));

    const isConsult = isAvailable === 'A consultar:';
    const isOutOfStock = isAvailable === 'Sin stock:';
    const hideStockControl = isConsult || isOutOfStock;
    const parsedPrice = parseFloat(price);
    const parsedPrevPrice = previousPrice.trim() !== '' ? parseFloat(previousPrice) : undefined;

    const normalizedWholesaleTiers = wholesaleTiers
      .filter((t) => Number(t.minQuantity) >= 2 && Number(t.unitPrice) >= 0)
      .sort((a, b) => a.minQuantity - b.minQuantity)
      .map((t, idx) => ({
        ...t,
        id: isDuplicating ? `wt-${now}-${rand}-${idx}` : t.id,
        minQuantity: Math.trunc(Number(t.minQuantity)),
        unitPrice: Number(Number(t.unitPrice).toFixed(2)),
        sortOrder: idx,
      }));

    const finalSelectedCats = (() => {
      const base =
        selectedCategories.length > 0
          ? selectedCategories
          : category.trim()
            ? [category.trim()]
            : ['General'];
      const seen = new Set<string>();
      const out: string[] = [];
      for (const c of base) {
        const clean = (c || '').trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (!seen.has(low)) {
          seen.add(low);
          out.push(clean);
        }
      }
      return out.length > 0 ? out : ['General'];
    })();
    const catIdByLower = new Map<string, string>();
    for (const c of categoriesFull || []) {
      if (c?.id && !c.id.startsWith('cat_name_') && c.name) {
        catIdByLower.set(c.name.trim().toLowerCase(), c.id);
      }
    }
    const resolvedCategoryIds = finalSelectedCats
      .map((nameItem) => catIdByLower.get(nameItem.toLowerCase()))
      .filter((id): id is string => Boolean(id));

    const cleanBrandName = brandName.trim();
    const matchedBrandOpt = cleanBrandName
      ? brandOptions.find((b) => b.name.toLowerCase() === cleanBrandName.toLowerCase())
      : undefined;
    const resolvedBrandId = cleanBrandName
      ? (brandId && !brandId.startsWith('brand_name_')
          ? brandId
          : matchedBrandOpt?.id && !matchedBrandOpt.id.startsWith('brand_name_')
            ? matchedBrandOpt.id
            : null)
      : null;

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
      category: finalSelectedCats[0] || 'General',
      categoryId: resolvedCategoryIds[0] || null,
      categoryIds: resolvedCategoryIds,
      categories: finalSelectedCats,
      brand: cleanBrandName || '',
      brandId: resolvedBrandId,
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
      badges: sanitizeProductBadges(selectedBadges),
      variants: cleanedVariants,
      skus: finalSkus,
      wholesaleMinQuantity: moduleMayoristas
        ? Math.max(1, Math.trunc(Number(wholesaleMinQuantity) || 1))
        : initialProduct?.wholesaleMinQuantity ?? 1,
      wholesaleMinMessage: moduleMayoristas
        ? wholesaleMinMessage.trim() || undefined
        : initialProduct?.wholesaleMinMessage,
      wholesaleSumVariants: moduleMayoristas
        ? wholesaleSumVariants
        : initialProduct?.wholesaleSumVariants ?? true,
      wholesaleTiers: moduleMayoristas
        ? normalizedWholesaleTiers
        : initialProduct?.wholesaleTiers,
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
      const keptSet = new Set([...cleanImgs, ...keptVariantOptionImgs, ...keptSkuImgs]);
      for (const pendingUrl of pendingUploadedImagesRef.current) {
        if (!keptSet.has(pendingUrl)) {
          deleteImageFromR2(pendingUrl);
        }
      }
      pendingUploadedImagesRef.current.clear();
      setIsDirty(false);
      if (closeAfterSave) {
        onClose();
      }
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
  const viewTitle = readOnly
    ? 'Detalle del producto'
    : isDuplicating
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

  const minOrderSummary =
    wholesaleMinQuantity > 1
      ? `Desde ${wholesaleMinQuantity} unidades`
      : 'Desde 1 unidad';

  const moreOptionsSummary = [
    ...(moduleMayoristas ? [wholesaleMinQuantity > 1 ? `Pedido mínimo (${wholesaleMinQuantity})` : 'Pedido mínimo'] : []),
    variantsEnabled && variants.length > 0
      ? `${variants.length} ${variants.length === 1 ? 'variante' : 'variantes'}`
      : 'Variantes',
    weight || depth || height || width ? 'Dimensiones' : 'Peso y dimensiones',
    barcode.trim() ? `Cód.: ${barcode.trim()}` : 'Código automático',
  ].join(' · ');

  const previewImageUrl = images[activePreviewIdx] || images[0] || '';

  return (
    <div
      data-product-drawer="true"
      className="fixed inset-0 z-[105] bg-white flex flex-col overflow-hidden md:static md:inset-auto md:z-auto md:flex-1 md:min-h-0 md:bg-white md:rounded-2xl md:border md:border-slate-200/80 md:overflow-hidden animate-fade-in"
    >
      <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        {/* Top Action Header: Desktop (Title + Cancelar / Guardar) & Mobile (<- Title | Guardar) */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200/80 shrink-0">
          {/* Mobile Header */}
          <div className="flex md:hidden items-center justify-between h-12 px-3">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleRequestClose}
                className="-ml-1 text-slate-700"
                aria-label="Volver"
              >
                <IoArrowBackOutline className="w-5 h-5" />
              </Button>
              <h2 className="text-sm font-bold text-slate-900 truncate">{viewTitle}</h2>
            </div>

            {readOnly ? (
              <Badge variant="secondary" appearance="light" size="xs" className="shrink-0">
                Solo lectura
              </Badge>
            ) : (
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                disabled={isSaving || (isCreatingNew && isLimitReached)}
                className="h-10 md:h-8 text-sm md:text-xs font-semibold text-[#1b4d3e] hover:text-[#153e32] hover:bg-[#ecfdf5]"
              >
                {isSaving ? 'Guardando...' : 'Guardar'}
              </Button>
            )}
          </div>

          {/* Desktop Header */}
          <div className="hidden md:flex items-center justify-between h-14 px-5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold tracking-tight text-slate-900">{viewTitle}</h2>
              {readOnly && (
                <Badge variant="secondary" appearance="light" size="sm">
                  Solo lectura · Rol Usuario
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRequestClose}
                className="rounded-lg font-medium"
              >
                {readOnly ? 'Cerrar' : 'Cancelar'}
              </Button>
              {!readOnly && (
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSaving || (isCreatingNew && isLimitReached)}
                  className="rounded-lg px-4"
                >
                  {isSaving ? (
                    <>
                      <Spinner />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    'Guardar'
                  )}
                </Button>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 pb-10 sm:px-5 sm:py-4">
          <div className="max-w-5xl mx-auto space-y-3.5">
            {/* Limit Reached Warning */}
            {!readOnly && !initialProduct && isLimitReached && (
              <Alert className="p-3 bg-amber-50 border-amber-200 rounded-xl text-amber-900">
                <IoAlertCircleOutline className="w-5 h-5 text-amber-600" />
                <AlertTitle className="font-bold text-xs sm:text-sm text-amber-900">
                  Límite de productos alcanzado
                </AlertTitle>
                <AlertDescription className="text-xs text-amber-800 leading-relaxed">
                  Tu plan actual permite hasta {effectiveLimit} productos y ya alcanzaste el máximo. Mejora tu plan para seguir publicando.
                </AlertDescription>
              </Alert>
            )}

            {/* Save Error Alert */}
            {saveError && (
              <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
                <IoAlertCircleOutline className="w-5 h-5 text-rose-600" />
                <AlertDescription className="text-xs sm:text-sm text-rose-800">
                  {saveError}
                </AlertDescription>
              </Alert>
            )}

            {/* 2-Column Split on Desktop, 1-Column Stack on Mobile */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
              {/* Left Column: Photo Uploader (aligned with Fotos / Portada / Usar de portada design) */}
              <div className="min-w-0 md:col-span-5 space-y-3">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*,.avif"
                  multiple
                  onChange={handleImageFileChange}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={variantPhotoInputRef}
                  accept="image/*,.avif"
                  multiple
                  onChange={handleVariantPhotoFileChange}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={skuPhotoInputRef}
                  accept="image/*,.avif"
                  multiple
                  onChange={handleSkuPhotoFileChange}
                  className="hidden"
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">Fotos</span>
                  {images.length > 0 ? (
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      {images.length} {images.length === 1 ? 'foto' : 'fotos'}
                    </span>
                  ) : fallbackVariantCover ? (
                    <span className="text-xs font-medium text-slate-500 truncate">
                      Portada automática
                    </span>
                  ) : null}
                </div>

                {images.length === 0 ? (
                  fallbackVariantCover ? (
                    <div className="space-y-2.5">
                      <div
                        onDragOver={(e) => {
                          if (readOnly) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingPhoto(true);
                        }}
                        onDragLeave={(e) => {
                          if (readOnly) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingPhoto(false);
                        }}
                        onDrop={readOnly ? undefined : handlePhotoDrop}
                        className={`relative w-full h-60 md:aspect-square md:h-auto rounded-2xl bg-[#f4f4f5] overflow-hidden flex items-center justify-center transition-colors ${
                          isDraggingPhoto
                            ? 'border-2 border-dashed border-[#1b4d3e] bg-[#ecfdf5]'
                            : 'border border-dashed border-slate-300'
                        }`}
                      >
                        <img
                          src={fallbackVariantCover.url}
                          alt={fallbackVariantCover.optionName || name || 'Portada automática'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                          <div className="min-w-0 px-3 py-1.5 rounded-xl bg-white/95 text-slate-900 shadow-xs">
                            <p className="text-xs font-semibold leading-tight">
                              Portada de variante
                            </p>
                            {fallbackVariantCover.optionName && (
                              <p className="text-[0.6875rem] text-slate-500 truncate mt-0.5">
                                {fallbackVariantCover.variantTitle
                                  ? `${fallbackVariantCover.variantTitle}: ${fallbackVariantCover.optionName}`
                                  : fallbackVariantCover.optionName}
                              </p>
                            )}
                          </div>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={handleAddImage}
                              disabled={isUploadingImage}
                              className="h-10 md:h-8 px-3 rounded-xl bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 transition-colors"
                            >
                              {isUploadingImage ? (
                                <Spinner className="size-3.5 text-[#1b4d3e]" />
                              ) : (
                                <CameraPlusIcon className="w-4 h-4 text-slate-800" />
                              )}
                              <span>{isUploadingImage ? 'Subiendo...' : 'Subir principal'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {!readOnly && (
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Se usa automáticamente la foto de tu variante. Si subes fotos principales, tendrán prioridad.
                        </p>
                      )}
                    </div>
                  ) : readOnly ? (
                    <div className="w-full h-52 md:aspect-square md:h-auto rounded-2xl flex flex-col items-center justify-center gap-2 bg-[#f4f4f5] border border-slate-200/70 text-slate-500">
                      <CameraPlusIcon className="w-7 h-7 text-slate-400" />
                      <span className="text-sm font-medium text-slate-500">Sin fotos</span>
                    </div>
                  ) : (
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
                      className={`w-full h-52 md:aspect-square md:h-auto rounded-2xl flex flex-col items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 border ${
                        isDraggingPhoto
                          ? 'bg-[#ecfdf5] border-[#1b4d3e] border-dashed'
                          : 'bg-[#f4f4f5] hover:bg-[#ececee] border-transparent hover:border-slate-200'
                      }`}
                    >
                      {isUploadingImage ? (
                        <Spinner className="size-7 text-[#1b4d3e]" />
                      ) : (
                        <CameraPlusIcon className="w-7 h-7 text-slate-800" />
                      )}
                      <span className="text-sm font-bold text-slate-900">
                        {isUploadingImage ? 'Subiendo foto...' : 'Agregar fotos'}
                      </span>
                    </button>
                  )
                ) : (
                  <div className="space-y-3">
                    <div
                      onDragOver={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingPhoto(true);
                      }}
                      onDragLeave={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingPhoto(false);
                      }}
                      onDrop={handlePhotoDrop}
                      className={`relative w-full h-60 md:aspect-square md:h-auto rounded-2xl bg-[#f4f4f5] overflow-hidden flex items-center justify-center transition-colors ${
                        isDraggingPhoto
                          ? 'border-2 border-dashed border-[#1b4d3e] bg-[#ecfdf5]'
                          : activePreviewIdx === 0
                            ? 'border-2 border-[#1b4d3e]'
                            : 'border border-slate-200/90'
                      }`}
                    >
                      <img
                        src={previewImageUrl}
                        alt={name || 'Foto del producto'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {activePreviewIdx === 0 && (
                        <span className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-white/95 text-slate-900 text-xs font-semibold shadow-xs">
                          Portada
                        </span>
                      )}
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(activePreviewIdx)}
                          className="absolute top-3 right-3 size-9 md:size-7 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center shadow-xs cursor-pointer transition-colors after:content-[''] after:absolute after:-inset-1.5 md:after:hidden"
                          title="Eliminar foto"
                          aria-label="Eliminar foto"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Multi-image Thumbnail Strip: + Agregar fotos first, then thumbnails */}
                    <div
                      ref={photoStripRef}
                      className="flex items-center gap-2.5 flex-nowrap overflow-x-auto mobile-photo-scrollbar px-0.5 pt-1 pb-2.5 -mx-0.5 -mt-1 md:p-0 md:m-0 md:flex-wrap md:overflow-visible"
                    >
                      {!readOnly && (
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
                          className="w-20 h-20 rounded-xl bg-[#f4f4f5] hover:bg-[#ececee] border border-slate-200/70 flex flex-col items-center justify-center gap-1 px-1.5 text-center cursor-pointer transition-colors disabled:opacity-60 shrink-0"
                          title="Agregar más fotos"
                          aria-label="Agregar más fotos"
                        >
                          {isUploadingImage ? (
                            <Spinner className="size-5 text-[#1b4d3e]" />
                          ) : (
                            <CameraPlusIcon className="w-5 h-5 text-slate-800" />
                          )}
                          <span className="text-xs md:text-[0.6875rem] font-semibold text-slate-800 leading-tight">
                            {isUploadingImage ? 'Subiendo...' : 'Agregar fotos'}
                          </span>
                        </button>
                      )}

                      {images.map((imgUrl, idx) => (
                        <div
                          key={`${imgUrl}-${idx}`}
                          data-photo-idx={idx}
                          onClick={() => setActivePreviewIdx(idx)}
                          className={`relative w-20 h-20 rounded-xl overflow-hidden bg-white cursor-pointer transition-all shrink-0 ${
                            idx === activePreviewIdx
                              ? 'border-2 border-[#1b4d3e] ring-2 ring-[#1b4d3e]/15'
                              : 'border border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <img
                            src={imgUrl}
                            alt={`Miniatura ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveImage(idx);
                              }}
                              className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer transition-colors"
                              title="Quitar imagen"
                              aria-label="Quitar imagen"
                            >
                              <IoCloseOutline className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Usar de portada + < > pagination arrows */}
                    <div className="flex items-center justify-between pt-0.5">
                      {!readOnly ? (
                        <button
                          type="button"
                          onClick={handleSetAsCoverImage}
                          disabled={activePreviewIdx === 0 || images.length <= 1}
                          className={`text-sm font-semibold transition-colors ${
                            activePreviewIdx === 0 || images.length <= 1
                              ? 'text-slate-400 cursor-default'
                              : 'text-[#1b4d3e] hover:text-[#153e32] cursor-pointer'
                          }`}
                        >
                          Usar de portada
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Foto {activePreviewIdx + 1} de {images.length}
                        </span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setActivePreviewIdx((curr) => Math.max(0, curr - 1))}
                          disabled={activePreviewIdx <= 0}
                          aria-label="Foto anterior"
                          className="relative w-10 h-10 md:w-8 md:h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default transition-colors after:content-[''] after:absolute after:-inset-1 md:after:hidden"
                        >
                          <IoChevronBackOutline className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePreviewIdx((curr) => Math.min(images.length - 1, curr + 1))
                          }
                          disabled={activePreviewIdx >= images.length - 1}
                          aria-label="Foto siguiente"
                          className="relative w-10 h-10 md:w-8 md:h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default transition-colors after:content-[''] after:absolute after:-inset-1 md:after:hidden"
                        >
                          <IoChevronForwardOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <p className="hidden md:block text-xs text-slate-400">
                  Tamaño recomendado 600x600 · Arrastra o sube varias fotos
                </p>
              </div>

              {/* Right Column: Main Product Form Fields */}
              <div className="md:col-span-7 space-y-2.5">
                {/* 1. Marca (primero arriba, antes del nombre del producto) */}
                {(() => {
                  const cleanSelectedBrand = brandName.trim();
                  const selectedBrandMeta = cleanSelectedBrand
                    ? brandOptions.find(
                        (b) => b.name.toLowerCase() === cleanSelectedBrand.toLowerCase()
                      )
                    : undefined;
                  return (
                    <div ref={brandComboboxRef} className="relative">
                      <div
                        role="combobox"
                        aria-expanded={isBrandMenuOpen}
                        aria-label="Marca del producto"
                        tabIndex={readOnly ? -1 : 0}
                        onClick={() => {
                          if (!readOnly) {
                            setIsBrandMenuOpen((prev) => !prev);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (readOnly) return;
                          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                            e.preventDefault();
                            setIsBrandMenuOpen(true);
                          } else if (e.key === 'Escape') {
                            setIsBrandMenuOpen(false);
                          }
                        }}
                        className={`flex items-center justify-between gap-2 h-11 px-4 rounded-xl border bg-white transition-all ${
                          readOnly ? 'cursor-default opacity-80' : 'cursor-pointer'
                        } ${
                          isBrandMenuOpen
                            ? 'border-[#1b4d3e] ring-2 ring-[#1b4d3e]/10'
                            : 'border-slate-300 hover:border-slate-400 focus:outline-none focus:border-[#1b4d3e] focus:ring-2 focus:ring-[#1b4d3e]/10'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="text-xs font-semibold text-slate-400 shrink-0">
                            Marca
                          </span>
                          {cleanSelectedBrand ? (
                            <span className="flex items-center gap-2 min-w-0">
                              {selectedBrandMeta?.imageUrl && (
                                <img
                                  src={selectedBrandMeta.imageUrl}
                                  alt={cleanSelectedBrand}
                                  className="w-5 h-5 rounded object-cover border border-slate-200 shrink-0"
                                />
                              )}
                              <span className="text-sm font-medium text-slate-900 truncate">
                                {cleanSelectedBrand}
                              </span>
                            </span>
                          ) : (
                            <span className="text-sm text-slate-400 truncate">
                              Sin marca (opcional)
                            </span>
                          )}
                        </div>

                        {!readOnly && (
                          <div className="flex items-center gap-1 shrink-0">
                            {cleanSelectedBrand && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleClearBrand();
                                }}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                title="Quitar marca"
                                aria-label="Quitar marca"
                              >
                                <IoCloseOutline className="w-4 h-4" />
                              </button>
                            )}
                            <IoChevronDownOutline
                              className={`w-4 h-4 text-slate-500 transition-transform ${
                                isBrandMenuOpen ? 'rotate-180 text-[#1b4d3e]' : ''
                              }`}
                            />
                          </div>
                        )}
                      </div>

                      {isBrandMenuOpen && !readOnly && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden animate-fade-in">
                          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
                            <Input
                              ref={brandInputRef}
                              type="text"
                              value={brandSearchQuery}
                              onChange={(e) => setBrandSearchQuery(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (trimmedBrandQuery && !hasExactSavedBrand) {
                                    e.preventDefault();
                                    void handleInlineCreateBrand(trimmedBrandQuery);
                                  } else if (trimmedBrandQuery && hasExactSavedBrand) {
                                    e.preventDefault();
                                    const exact = brandOptions.find(
                                      (b) => b.name.toLowerCase() === trimmedBrandQuery.toLowerCase()
                                    );
                                    if (exact) handleSelectBrandOption(exact);
                                  } else {
                                    e.preventDefault();
                                    setIsBrandMenuOpen(false);
                                  }
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setIsBrandMenuOpen(false);
                                }
                              }}
                              placeholder="Buscar o crear marca..."
                              aria-label="Buscar o crear marca"
                              className="h-9 rounded-lg border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-[#1b4d3e] focus-visible:ring-[#1b4d3e]/10"
                            />
                          </div>

                          {trimmedBrandQuery && !hasExactSavedBrand && (
                            <button
                              type="button"
                              onClick={() => void handleInlineCreateBrand(trimmedBrandQuery)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-sm font-semibold text-[#1b4d3e] bg-[#ecfdf5]/70 hover:bg-[#ecfdf5] border-b border-slate-100 text-left cursor-pointer transition-colors"
                            >
                              <IoAddOutline className="w-4 h-4 shrink-0" />
                              <span className="truncate">Crear marca “{trimmedBrandQuery}”</span>
                            </button>
                          )}

                          {filteredBrandOptions.length > 0 ? (
                            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                              {cleanSelectedBrand && !trimmedBrandQuery && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleClearBrand();
                                    setIsBrandMenuOpen(false);
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2 text-sm text-left text-slate-500 hover:bg-slate-50 cursor-pointer transition-colors"
                                >
                                  <span>Sin marca</span>
                                </button>
                              )}
                              {filteredBrandOptions.map((brandOpt) => {
                                const selected =
                                  cleanSelectedBrand.toLowerCase() === brandOpt.name.toLowerCase();
                                return (
                                  <button
                                    key={brandOpt.id}
                                    type="button"
                                    onClick={() => handleSelectBrandOption(brandOpt)}
                                    className={`w-full flex items-center justify-between px-3 py-2 text-sm text-left cursor-pointer transition-colors ${
                                      selected
                                        ? 'bg-[#ecfdf5]/70 text-[#1b4d3e] font-semibold'
                                        : 'hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      {brandOpt.imageUrl && (
                                        <img
                                          src={brandOpt.imageUrl}
                                          alt={brandOpt.name}
                                          className="w-5 h-5 rounded object-cover border border-slate-200 shrink-0"
                                        />
                                      )}
                                      <span className="truncate">{brandOpt.name}</span>
                                    </span>
                                    {selected && (
                                      <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e] shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            !trimmedBrandQuery && (
                              <div className="px-3 py-2.5 text-xs text-slate-500">
                                Aún no tienes marcas. Escribe arriba el nombre para crear la primera.
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* 2. Nombre del producto */}
                <div>
                  <Input
                    type="text"
                    value={name}
                    disabled={readOnly}
                    onChange={(e) => {
                      setName(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Nombre del producto"
                    className="h-9.5 px-3.5 rounded-xl border-slate-300"
                    required
                  />
                </div>

                {/* 3. Descripción */}
                <div>
                  <Textarea
                    value={description}
                    disabled={readOnly}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Descripción"
                    rows={2}
                    maxLength={1400}
                    className="px-3.5 py-2 rounded-xl border-slate-300 resize-y min-h-11"
                  />
                </div>

                {/* 4. Tipo y Precio por unidad (+ Precio original si Promocional) */}
                <div className="space-y-2">
                  <div
                    className={
                      isAvailable !== 'Promocional:' && isAvailable !== 'A consultar:'
                        ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                        : ''
                    }
                  >
                    <Select
                      value={isAvailable}
                      disabled={readOnly}
                      onValueChange={(val) => {
                        if (readOnly) return;
                        setIsAvailable(val);
                        setIsDirty(true);
                      }}
                    >
                      <SelectTrigger
                        aria-label="Tipo y disponibilidad del producto"
                        className="h-11 px-4 rounded-xl border-slate-300 text-sm font-medium text-slate-900"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold text-slate-400 shrink-0">Tipo</span>
                          <SelectValue />
                        </div>
                      </SelectTrigger>
                      <SelectContent className="z-[160]">
                        <SelectItem value="Disponible:">Disponible</SelectItem>
                        <SelectItem value="Promocional:">Promocional</SelectItem>
                        <SelectItem value="A consultar:">A consultar</SelectItem>
                        <SelectItem value="Sin stock:">Sin stock</SelectItem>
                        <SelectItem value="Variante:">Variante</SelectItem>
                        <SelectItem value="Oculto:">Oculto</SelectItem>
                      </SelectContent>
                    </Select>

                    {isAvailable !== 'Promocional:' && isAvailable !== 'A consultar:' && (
                      <InputGroup className="h-11 rounded-xl border-slate-300 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#1b4d3e] has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-[#1b4d3e]/10 shadow-none">
                        {price !== '' && (
                          <InputGroupAddon align="inline-start" className="pl-4">
                            <InputGroupText className="text-sm font-medium text-slate-500">S/</InputGroupText>
                          </InputGroupAddon>
                        )}
                        <InputGroupInput
                          type="number"
                          step="any"
                          min="0"
                          value={price}
                          disabled={readOnly}
                          onChange={(e) => {
                            setPrice(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Precio por unidad"
                          className={`h-full pr-4 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums ${price === '' ? 'pl-4' : 'pl-1.5'}`}
                          required
                        />
                      </InputGroup>
                    )}
                  </div>

                  {isAvailable === 'Promocional:' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-fade-in">
                      <InputGroup className="h-11 rounded-xl border-slate-300 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#1b4d3e] has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-[#1b4d3e]/10 shadow-none">
                        {price !== '' && (
                          <InputGroupAddon align="inline-start" className="pl-4">
                            <InputGroupText className="text-sm font-medium text-slate-500">S/</InputGroupText>
                          </InputGroupAddon>
                        )}
                        <InputGroupInput
                          type="number"
                          step="any"
                          min="0"
                          value={price}
                          disabled={readOnly}
                          onChange={(e) => {
                            setPrice(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Precio promocional"
                          className={`h-full pr-4 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums ${price === '' ? 'pl-4' : 'pl-1.5'}`}
                          required
                        />
                      </InputGroup>

                      <InputGroup className="h-11 rounded-xl border-slate-300 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#1b4d3e] has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-[#1b4d3e]/10 shadow-none">
                        {previousPrice !== '' && (
                          <InputGroupAddon align="inline-start" className="pl-4">
                            <InputGroupText className="text-sm font-medium text-slate-500">S/</InputGroupText>
                          </InputGroupAddon>
                        )}
                        <InputGroupInput
                          type="number"
                          step="any"
                          min="0"
                          value={previousPrice}
                          disabled={readOnly}
                          onChange={(e) => {
                            setPreviousPrice(e.target.value);
                            setIsDirty(true);
                          }}
                          placeholder="Precio original (tachado)"
                          className={`h-full pr-4 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums ${previousPrice === '' ? 'pl-4' : 'pl-1.5'}`}
                          required
                        />
                      </InputGroup>
                    </div>
                  )}

                  {isAvailable === 'A consultar:' && (
                    <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                      El precio se muestra como <strong>A consultar</strong> (se coordina con el cliente).
                    </div>
                  )}
                </div>

                {/* 5. Categorías (selector jerárquico multi-categoría limpio) */}
                <div ref={categoryComboboxRef} className="relative">
                  <div
                    onClick={() => {
                      if (!readOnly) {
                        setIsCategoryMenuOpen(true);
                        categoryInputRef.current?.focus();
                      }
                    }}
                    className={`flex flex-wrap items-center gap-1.5 bg-white rounded-xl border px-3 py-2 min-h-[42px] transition-all cursor-text ${
                      isCategoryMenuOpen
                        ? 'border-[#1b4d3e] ring-2 ring-[#1b4d3e]/10'
                        : 'border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10'
                    }`}
                  >
                    {selectedCategories.map((selCat, idx) => (
                      <span
                        key={selCat}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium border max-w-full ${
                          idx === 0
                            ? 'bg-[#ecfdf5] text-[#164e43] border-[#1b4d3e]/25'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!readOnly && idx > 0) {
                              setPrimaryProductCategory(selCat);
                            }
                          }}
                          title={
                            idx === 0
                              ? 'Categoría principal'
                              : 'Haz clic para marcar como categoría principal'
                          }
                          className={`truncate max-w-[160px] ${idx > 0 && !readOnly ? 'cursor-pointer hover:text-[#164e43]' : ''}`}
                        >
                          {selCat}
                        </button>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleProductCategorySelection(selCat);
                            }}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            aria-label={`Quitar categoría ${selCat}`}
                          >
                            <IoCloseOutline className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </span>
                    ))}

                    <div className="flex items-center gap-1 flex-1 min-w-[140px]">
                      <Input
                        ref={categoryInputRef}
                        type="text"
                        value={categorySearchQuery}
                        disabled={readOnly}
                        onFocus={() => {
                          if (!readOnly) setIsCategoryMenuOpen(true);
                        }}
                        onChange={(e) => {
                          if (readOnly) return;
                          setCategorySearchQuery(e.target.value);
                          setIsCategoryMenuOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (trimmedCategoryQuery && !hasExactSavedCategory) {
                              e.preventDefault();
                              handleInlineCreateCategory(trimmedCategoryQuery);
                            } else if (isCategoryMenuOpen) {
                              e.preventDefault();
                              setIsCategoryMenuOpen(false);
                            }
                          } else if (
                            e.key === 'Backspace' &&
                            !categorySearchQuery &&
                            selectedCategories.length > 0 &&
                            !readOnly
                          ) {
                            toggleProductCategorySelection(
                              selectedCategories[selectedCategories.length - 1]
                            );
                          } else if (e.key === 'Escape') {
                            setIsCategoryMenuOpen(false);
                          }
                        }}
                        placeholder={
                          selectedCategories.length > 0
                            ? 'Agregar otra categoría...'
                            : 'Categoría (elige una o varias)'
                        }
                        aria-label="Categorías del producto"
                        className="w-full min-w-0 h-auto border-0 shadow-none bg-transparent px-0.5 py-0.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:ring-0"
                      />

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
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
                      )}
                    </div>
                  </div>

                  {isCategoryMenuOpen && !readOnly && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden animate-fade-in">
                      {trimmedCategoryQuery && !hasExactSavedCategory && (
                        <button
                          type="button"
                          onClick={() => handleInlineCreateCategory(trimmedCategoryQuery)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm font-semibold text-[#1b4d3e] bg-[#ecfdf5]/70 hover:bg-[#ecfdf5] border-b border-slate-100 text-left cursor-pointer transition-colors"
                        >
                          <IoAddOutline className="w-4 h-4 shrink-0" />
                          <span className="truncate">Crear categoría “{trimmedCategoryQuery}”</span>
                        </button>
                      )}

                      {filteredCategoryOptions.length > 0 ? (
                        <div ref={categoryOptionsScrollRef} className="max-h-56 overflow-y-auto">
                          {shouldVirtualizeCategories && categoryOptionVirtualItems.length > 0 ? (
                            <div
                              style={{
                                height: `${categoryOptionsVirtualizer.getTotalSize()}px`,
                                width: '100%',
                                position: 'relative',
                              }}
                            >
                              {categoryOptionVirtualItems.map((vi) => {
                                const catOpt = filteredCategoryOptions[vi.index];
                                if (!catOpt) return null;
                                const selIdx = selectedCategories.findIndex(
                                  (c) => c.trim().toLowerCase() === catOpt.name.toLowerCase()
                                );
                                const selected = selIdx >= 0;
                                return (
                                  <button
                                    key={catOpt.id}
                                    type="button"
                                    data-index={vi.index}
                                    ref={categoryOptionsVirtualizer.measureElement}
                                    style={{
                                      position: 'absolute',
                                      top: 0,
                                      left: 0,
                                      width: '100%',
                                      transform: `translateY(${vi.start}px)`,
                                      paddingLeft: `${12 + Math.min(catOpt.depth, 3) * 14}px`,
                                    }}
                                    onClick={() => toggleProductCategorySelection(catOpt.name)}
                                    className={`w-full flex items-center justify-between pr-3 py-2 text-sm text-left cursor-pointer transition-colors border-b border-slate-100 ${
                                      selected
                                        ? 'bg-[#ecfdf5]/70 text-[#1b4d3e] font-semibold'
                                        : 'hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <Checkbox checked={selected} className="pointer-events-none" />
                                      {catOpt.depth > 0 && (
                                        <span className="text-slate-400 text-xs shrink-0">↳</span>
                                      )}
                                      <span className="truncate">{catOpt.name}</span>
                                    </span>
                                    {selIdx === 0 && selectedCategories.length > 1 && (
                                      <Badge variant="outline" size="xs" className="bg-white text-[#164e43] shrink-0">
                                        Principal
                                      </Badge>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {filteredCategoryOptions.map((catOpt) => {
                                const selIdx = selectedCategories.findIndex(
                                  (c) => c.trim().toLowerCase() === catOpt.name.toLowerCase()
                                );
                                const selected = selIdx >= 0;
                                return (
                                  <button
                                    key={catOpt.id}
                                    type="button"
                                    style={{
                                      paddingLeft: `${12 + Math.min(catOpt.depth, 3) * 14}px`,
                                    }}
                                    onClick={() => toggleProductCategorySelection(catOpt.name)}
                                    className={`w-full flex items-center justify-between pr-3 py-2 text-sm text-left cursor-pointer transition-colors ${
                                      selected
                                        ? 'bg-[#ecfdf5]/70 text-[#1b4d3e] font-semibold'
                                        : 'hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <Checkbox checked={selected} className="pointer-events-none" />
                                      {catOpt.depth > 0 && (
                                        <span className="text-slate-400 text-xs shrink-0">↳</span>
                                      )}
                                      <span className="truncate">{catOpt.name}</span>
                                    </span>
                                    {selIdx === 0 && selectedCategories.length > 1 && (
                                      <Badge variant="outline" size="xs" className="bg-white text-[#164e43] shrink-0">
                                        Principal
                                      </Badge>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        !trimmedCategoryQuery && (
                          <div className="px-3 py-2.5 text-xs text-slate-500">
                            Aún no tienes categorías. Escribe arriba el nombre para crear la primera.
                          </div>
                        )
                      )}

                      {selectedCategories.length > 1 && (
                        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
                          Toca cualquier etiqueta seleccionada para marcarla como principal.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 5. Precios al por mayor (solo cuando Módulo Mayoristas está activo) */}
                {moduleMayoristas && (
                  <div className="pt-0.5 space-y-2">
                    <button
                      type="button"
                      onClick={() => setIsWholesaleExpanded((prev) => !prev)}
                      className="w-full flex items-center justify-between gap-2 py-0.5 text-left cursor-pointer group"
                    >
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-sm font-bold text-slate-900 group-hover:text-[#1b4d3e] transition-colors">
                          Precios al por mayor
                        </span>
                        <span className="text-xs font-normal text-slate-400">opcional</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {!isWholesaleExpanded &&
                          (wholesaleMinQuantity > 1 || wholesaleTiers.length > 0) && (
                            <span className="text-xs font-medium text-[#1b4d3e] tabular-nums">
                              {[
                                wholesaleMinQuantity > 1 ? `Mín. ${wholesaleMinQuantity} uds` : '',
                                wholesaleTiers.length > 0
                                  ? `${wholesaleTiers.length} ${wholesaleTiers.length === 1 ? 'tramo' : 'tramos'}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        <IoChevronDownOutline
                          className={`w-4 h-4 text-slate-500 transition-transform ${
                            isWholesaleExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isWholesaleExpanded && (
                      <div className="space-y-2 animate-fade-in">
                        {/* Fila base fija (no editable): 1 unidad siempre usa el precio normal */}
                        <div className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900">
                              Desde 1 unidad
                            </div>
                            <div className="text-xs text-slate-500">
                              Tu pedido mínimo
                            </div>
                          </div>
                          <span
                            className="text-sm font-medium text-slate-600 select-none shrink-0 pr-1"
                            aria-hidden="true"
                          >
                            —
                          </span>
                        </div>

                        {/* Saved Wholesale Tiers */}
                        {wholesaleTiers.map((tier) => (
                          <div
                            key={tier.id}
                            className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 flex items-center justify-between gap-2.5"
                          >
                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                              Desde {tier.minQuantity} unidades
                            </span>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="text-sm font-bold text-slate-900 tabular-nums">
                                {currencySymbol} {formatPriceNumber(tier.unitPrice)}
                              </span>
                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveWholesaleTier(tier.id)}
                                  aria-label={`Eliminar tramo desde ${tier.minQuantity} unidades`}
                                  title="Eliminar tramo"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}

                        {/* Inline Draft Tier Row */}
                        {!readOnly && isAddingTierRow && (
                          <div className="rounded-2xl border border-slate-200/90 bg-white p-2 flex items-center gap-2 animate-fade-in">
                            <Input
                              type="number"
                              min="2"
                              max="100000"
                              value={draftTierQty}
                              onChange={(e) => setDraftTierQty(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleConfirmDraftTier();
                                }
                              }}
                              placeholder="Ej: 50"
                              aria-label="Cantidad mínima del tramo"
                              className="w-20 sm:w-24 h-10 rounded-xl bg-slate-100/80 border-transparent focus-visible:bg-white focus-visible:border-[#1b4d3e] text-center text-sm font-semibold tabular-nums"
                            />

                            <InputGroup className="flex-1 min-w-0 h-10 rounded-xl border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#1b4d3e] has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-[#1b4d3e]/15 shadow-none">
                              <InputGroupAddon align="inline-start" className="pl-3">
                                <InputGroupText className="text-xs font-semibold text-slate-400">
                                  {currencyCode}
                                </InputGroupText>
                              </InputGroupAddon>
                              <InputGroupInput
                                type="number"
                                step="any"
                                min="0"
                                value={draftTierPrice}
                                onChange={(e) => setDraftTierPrice(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleConfirmDraftTier();
                                  }
                                }}
                                placeholder="0,00"
                                aria-label="Precio por unidad del tramo"
                                className="h-full pr-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 tabular-nums"
                              />
                            </InputGroup>

                            <button
                              type="button"
                              onClick={handleConfirmDraftTier}
                              disabled={!isDraftTierValid}
                              aria-label="Confirmar tramo"
                              title="Confirmar tramo"
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                isDraftTierValid
                                  ? 'bg-[#1b4d3e] hover:bg-[#153e32] text-white cursor-pointer'
                                  : 'bg-[#1b4d3e]/35 text-white cursor-not-allowed'
                              }`}
                            >
                              <IoCheckmarkOutline className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingTierRow(false);
                                setDraftTierQty('');
                                setDraftTierPrice('');
                              }}
                              aria-label="Descartar tramo"
                              title="Descartar tramo"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors shrink-0"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {/* + Agregar tramo dashed button */}
                        <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingTierRow(true);
                              }}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-dashed border-slate-300 hover:border-[#1b4d3e] hover:bg-[#ecfdf5]/50 text-xs font-semibold text-[#1b4d3e] cursor-pointer transition-colors"
                            >
                              <IoAddOutline className="w-4 h-4" />
                              <span>Agregar tramo</span>
                            </button>
                          )}

                          {variantsEnabled && (
                            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                              <Switch
                                checked={wholesaleSumVariants}
                                disabled={readOnly}
                                aria-label="Sumar cantidades de las variantes"
                                onCheckedChange={(checked) => {
                                  if (readOnly) return;
                                  setWholesaleSumVariants(checked);
                                  setIsDirty(true);
                                }}
                              />
                              <span className="font-medium">Sumar variantes</span>
                            </label>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 6. Activar variantes */}
                <div className="border-t border-slate-200/80 pt-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        Activar variantes
                      </div>
                      <div className="hidden md:block text-xs text-slate-500">
                        Agrega tallas, colores, sabores u opciones personalizables
                      </div>
                    </div>
                    <Switch
                      checked={variantsEnabled}
                      disabled={readOnly}
                      aria-label="Activar variantes"
                      onCheckedChange={handleToggleVariantsSwitch}
                    />
                  </div>

                  {variantsEnabled && (
                    <div className="space-y-3 pt-1 animate-fade-in">
                      <div className="relative rounded-2xl border border-slate-300/90 bg-white px-4 py-3 flex items-center justify-between gap-3">
                        <span className="absolute -top-2 left-3 bg-white px-1.5 text-xs md:text-[0.6875rem] font-medium text-slate-500">
                          Variantes · opcional
                        </span>
                        <span className="text-sm font-medium text-slate-800 truncate">
                          {(() => {
                            const totalOpts = variants.reduce(
                              (acc, v) => acc + (v.options?.length || 0),
                              0
                            );
                            if (variants.length === 0) return 'Sin variantes configuradas';
                            return `${variants.length} ${variants.length === 1 ? 'variante' : 'variantes'} · ${totalOpts} ${totalOpts === 1 ? 'opción' : 'opciones'}`;
                          })()}
                        </span>
                        <Button
                          type="button"
                          variant="soft"
                          size="xs"
                          onClick={() => {
                            setMoreOptionsPage('variants');
                            setShowMoreOptionsModal(true);
                          }}
                          className="rounded-full px-3.5 h-10 md:h-8 text-sm md:text-xs font-semibold shrink-0"
                        >
                          {readOnly ? (
                            <span>Ver</span>
                          ) : (
                            <>
                              <IoPencilOutline className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 7. Destacar producto (primer plano) */}
                <div className="flex items-center justify-between gap-4 py-1 border-t border-slate-200/80 pt-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">Destacar producto</div>
                    <div className="hidden md:block text-xs text-slate-500">
                      Aparecerá primero en tu tienda pública
                    </div>
                  </div>
                  <Switch
                    checked={isFeatured}
                    disabled={readOnly}
                    aria-label="Destacar producto"
                    onCheckedChange={(checked) => {
                      if (readOnly) return;
                      setIsFeatured(checked);
                      setIsDirty(true);
                    }}
                  />
                </div>

                {/* 8. Insignias (primer plano - hasta 3) */}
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
                        <Button
                          key={badge.id}
                          type="button"
                          disabled={readOnly}
                          variant={isSelected ? 'default' : 'outline'}
                          size="xs"
                          onClick={() => handleToggleBadge(badge.label)}
                          className="rounded-full h-10 md:h-8 px-3.5 md:px-3 text-sm md:text-xs"
                        >
                          <span>{badge.emoji}</span>
                          <span>{badge.label}</span>
                        </Button>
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
                      <Button
                        type="button"
                        disabled={readOnly}
                        variant={!hasStock ? 'soft' : 'outline'}
                        onClick={() => {
                          if (readOnly) return;
                          setHasStock(false);
                          setIsDirty(true);
                        }}
                        className={`rounded-full h-11 text-sm ${
                          !hasStock ? 'border border-[#1b4d3e]' : 'border-slate-300 font-medium'
                        }`}
                      >
                        Sin cantidad
                      </Button>
                      <Button
                        type="button"
                        disabled={readOnly}
                        variant={hasStock ? 'soft' : 'outline'}
                        onClick={() => {
                          if (readOnly) return;
                          setHasStock(true);
                          if (stockQuantity === '') setStockQuantity('0');
                          setIsDirty(true);
                        }}
                        className={`rounded-full h-11 text-sm ${
                          hasStock ? 'border border-[#1b4d3e]' : 'border-slate-300 font-medium'
                        }`}
                      >
                        Con cantidad
                      </Button>
                    </div>

                    {hasStock && (
                      <div className="flex items-center justify-between gap-4 pt-1 animate-fade-in">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">Cantidad</div>
                          <div className="hidden md:block text-xs text-slate-400">
                            Se descuenta luego de cada pedido
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!readOnly && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() => handleStepStock(-1)}
                              disabled={parsedQty <= 0}
                              aria-label="Disminuir stock"
                              className="w-10 h-10 rounded-xl"
                            >
                              <IoRemoveOutline className="w-4 h-4" />
                            </Button>
                          )}
                          <Input
                            type="number"
                            min="0"
                            disabled={readOnly}
                            value={stockQuantity === '' ? '0' : stockQuantity}
                            onChange={(e) => {
                              if (readOnly) return;
                              const raw = e.target.value;
                              if (raw === '') {
                                setStockQuantity('');
                              } else {
                                setStockQuantity(String(Math.max(0, parseInt(raw, 10) || 0)));
                              }
                              setIsDirty(true);
                            }}
                            className="w-14 h-10 text-center text-sm font-semibold tabular-nums border-transparent bg-transparent shadow-none focus-visible:border-slate-300 rounded-xl px-1"
                          />
                          {!readOnly && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() => handleStepStock(1)}
                              aria-label="Aumentar stock"
                              className="w-10 h-10 rounded-xl"
                            >
                              <IoAddOutline className="w-4 h-4" />
                            </Button>
                          )}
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
          MODAL / BOTTOM SHEET: MÁS OPCIONES (Variantes, Peso/Dimensiones, Códigos POS)
          ==================================================================== */}
      <Dialog open={showMoreOptionsModal} onOpenChange={setShowMoreOptionsModal}>
        <DialogContent
          showCloseButton={false}
          className="z-[125] sm:max-w-lg max-h-[88dvh] p-0 gap-0 flex flex-col overflow-hidden max-sm:inset-x-0 max-sm:left-0 max-sm:right-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:max-h-[90dvh] max-sm:animate-fade-in"
        >
          <DialogHeader className="px-4 pt-2 sm:pt-3.5 pb-2.5 border-b border-slate-100 shrink-0 flex-row items-center justify-between space-y-0">
            <DialogTitle className="text-base font-bold text-slate-900">
              {moreOptionsPage === 'menu'
                ? 'Más opciones'
                : moreOptionsPage === 'minOrder'
                  ? 'Pedido mínimo'
                  : moreOptionsPage === 'variants'
                    ? 'Variantes'
                    : moreOptionsPage === 'dimensions'
                      ? 'Peso y dimensiones'
                      : 'Código de barras y SKU'}
            </DialogTitle>
            <button
              type="button"
              onClick={() => setShowMoreOptionsModal(false)}
              aria-label="Cerrar"
              className="rounded-lg p-1.5 -mr-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
            {moreOptionsPage !== 'menu' && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setMoreOptionsPage('menu')}
                className="h-auto p-0 mb-2.5"
              >
                <IoChevronBackOutline className="w-3.5 h-3.5" />
                <span>Más opciones</span>
              </Button>
            )}

            {moreOptionsPage === 'menu' && (
              <div className="divide-y divide-slate-100 -my-1">
                {moduleMayoristas && (
                  <button
                    type="button"
                    onClick={() => setMoreOptionsPage('minOrder')}
                    className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        Pedido mínimo
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {minOrderSummary}
                      </div>
                    </div>
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMoreOptionsPage('variants')}
                  className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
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
                  className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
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
                  className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/80 px-2 -mx-2 rounded-xl cursor-pointer transition-colors"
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

            {moreOptionsPage === 'minOrder' && (
              <div className="space-y-4">
                <p className="hidden md:block text-xs text-slate-500 leading-relaxed">
                  Define la cantidad mínima de compra para este producto y el mensaje que verá tu cliente si intenta pedir menos.
                </p>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Cantidad mínima de compra
                    </div>
                    <div className="text-xs text-slate-500">
                      Por defecto: 1 unidad
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!readOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        onClick={() => {
                          setWholesaleMinQuantity((q) => Math.max(1, q - 1));
                          setIsDirty(true);
                        }}
                        disabled={wholesaleMinQuantity <= 1}
                        aria-label="Disminuir pedido mínimo"
                        className="w-11 h-11 md:w-8 md:h-8 rounded-lg bg-white"
                      >
                        <IoRemoveOutline className="w-3.5 h-3.5" />
                      </Button>
                    )}
                    <Input
                      type="number"
                      min="1"
                      max="100000"
                      disabled={readOnly}
                      value={wholesaleMinQuantity}
                      onChange={(e) => {
                        if (readOnly) return;
                        const val = Math.max(
                          1,
                          Math.min(100000, parseInt(e.target.value, 10) || 1)
                        );
                        setWholesaleMinQuantity(val);
                        setIsDirty(true);
                      }}
                      className="w-16 h-11 md:h-8 text-center text-base md:text-sm font-semibold tabular-nums rounded-lg bg-white"
                    />
                    {!readOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        onClick={() => {
                          setWholesaleMinQuantity((q) => Math.min(100000, q + 1));
                          setIsDirty(true);
                        }}
                        aria-label="Aumentar pedido mínimo"
                        className="w-11 h-11 md:w-8 md:h-8 rounded-lg bg-white"
                      >
                        <IoAddOutline className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Mensaje para el cliente{' '}
                    <span className="font-normal text-slate-400">(opcional)</span>
                  </Label>
                  <Input
                    type="text"
                    disabled={readOnly}
                    value={wholesaleMinMessage}
                    maxLength={300}
                    onChange={(e) => {
                      if (readOnly) return;
                      setWholesaleMinMessage(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Ej: Nuestro pedido mínimo es 6 unidades por modelo."
                    className="h-10 rounded-xl border-slate-200 text-sm"
                  />
                </div>
              </div>
            )}

            {moreOptionsPage === 'variants' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 py-1">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Activar variantes
                    </div>
                    <div className="hidden md:block text-xs text-slate-500">
                      Agrega tallas, colores, sabores u opciones personalizables
                    </div>
                  </div>
                  <Switch
                    checked={variantsEnabled}
                    disabled={readOnly}
                    aria-label="Activar variantes"
                    onCheckedChange={handleToggleVariantsSwitch}
                  />
                </div>

                {variantsEnabled && (
                  <div className="space-y-3 animate-fade-in">
                    <div className="flex items-center justify-between gap-4 py-1.5 px-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Precio por variante
                        </div>
                        <div className="hidden md:block text-xs md:text-[0.6875rem] text-slate-500">
                          Define un precio final propio por cada opción (reemplaza al precio base)
                        </div>
                      </div>
                      <Switch
                        checked={priceByVariant}
                        disabled={readOnly}
                        aria-label="Precio por variante en modal"
                        onCheckedChange={(checked) => {
                          if (readOnly) return;
                          setPriceByVariant(checked);
                          setIsDirty(true);
                        }}
                      />
                    </div>
                    {variants.map((v, vIdx) => {
                      const isCollapsed = Boolean(collapsedVariants[v.id]);
                      return (
                        <Card
                          key={v.id}
                          className="rounded-2xl p-3.5 bg-slate-50/75 space-y-3 shadow-none"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Input
                              type="text"
                              disabled={readOnly}
                              value={v.title}
                              placeholder="Ej.: Talla, Color, Sabor"
                              onChange={(e) => {
                                if (readOnly) return;
                                const updated = [...variants];
                                updated[vIdx].title = e.target.value;
                                setVariants(updated);
                                setIsDirty(true);
                              }}
                              className="font-semibold text-sm rounded-xl flex-1 min-w-0 placeholder:font-normal"
                            />
                            {!readOnly && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => {
                                  const updated = variants.filter((_, idx) => idx !== vIdx);
                                  setVariants(updated);
                                  if (updated.length === 0) setVariantsEnabled(false);
                                  setIsDirty(true);
                                }}
                                className="text-slate-400 hover:text-rose-600 hover:bg-slate-200/60 shrink-0"
                                title="Eliminar variante"
                              >
                                <IoCloseOutline className="w-4 h-4" />
                              </Button>
                            )}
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
                                <span>{readOnly ? 'Ver' : 'Editar'}</span>
                                <IoChevronDownOutline className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          ) : (
                            <div className="space-y-3 pt-2 border-t border-slate-200/70 animate-fade-in text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                  <div className="flex items-center gap-2.5">
                                    <Switch
                                      checked={Boolean(v.isRequired) || isCombinableVariantAxis(v)}
                                      disabled={readOnly || isCombinableVariantAxis(v)}
                                      aria-label="Variante obligatoria"
                                      onCheckedChange={(checked) => {
                                        if (readOnly) return;
                                        const updated = [...variants];
                                        updated[vIdx].isRequired = checked;
                                        setVariants(updated);
                                        setIsDirty(true);
                                      }}
                                    />
                                    <span className="font-semibold text-slate-800">
                                      Obligatorio
                                    </span>
                                  </div>

                                  {v.selectionType === 'una' && (
                                    <div className="flex items-center gap-2.5">
                                      <Switch
                                        checked={Boolean(v.isCombinable)}
                                        disabled={readOnly}
                                        aria-label="Combinar stock y precio (SKU)"
                                        onCheckedChange={(checked) => {
                                          if (readOnly) return;
                                          const updated = [...variants];
                                          updated[vIdx].isCombinable = checked;
                                          if (checked) {
                                            updated[vIdx].isRequired = true;
                                          }
                                          setVariants(updated);
                                          setIsDirty(true);
                                        }}
                                      />
                                      <span className="font-semibold text-[#1b4d3e]">
                                        Combinar stock y precio (SKU)
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {variants.length > 1 && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => handleToggleVariantCollapse(v.id)}
                                    className="text-slate-500 hover:text-slate-800 shrink-0"
                                  >
                                    Contraer
                                  </Button>
                                )}
                              </div>

                              {isCombinableVariantAxis(v) && (
                                <div className="text-[11px] text-[#1b4d3e] bg-[#ecfdf5]/75 border border-[#1b4d3e]/15 rounded-xl px-2.5 py-1.5 leading-snug">
                                  Este grupo define combinaciones con precio, stock y fotos propias en{' '}
                                  <span className="font-semibold">Combinaciones / SKUs</span>.
                                </div>
                              )}

                              <div>
                                <span className="block font-semibold text-slate-800 mb-1.5">
                                  ¿Cuántas opciones podrá elegir?
                                </span>
                                <div className="flex gap-2 flex-wrap">
                                  {(['una', 'ilimitadas', 'definir'] as const).map((opt) => (
                                    <Button
                                      key={opt}
                                      type="button"
                                      disabled={readOnly}
                                      variant={v.selectionType === opt ? 'soft' : 'outline'}
                                      size="xs"
                                      onClick={() => {
                                        if (readOnly) return;
                                        const updated = [...variants];
                                        updated[vIdx].selectionType = opt;
                                        if (opt !== 'una') {
                                          updated[vIdx].isCombinable = false;
                                        }
                                        setVariants(updated);
                                        setIsDirty(true);
                                      }}
                                      className={`capitalize h-10 md:h-8 px-3 text-sm md:text-xs ${
                                        v.selectionType === opt
                                          ? 'border border-[#1b4d3e]'
                                          : 'text-slate-600'
                                      }`}
                                    >
                                      {opt}
                                    </Button>
                                  ))}
                                </div>

                                {v.selectionType === 'definir' && (
                                  <div className="grid grid-cols-2 gap-3 pt-2.5 mt-2 bg-white p-3 rounded-xl border border-slate-200">
                                    <div>
                                      <Label className="block font-semibold text-slate-700 mb-1 text-xs">
                                        Mínimo
                                      </Label>
                                      <Input
                                        type="number"
                                        min="1"
                                        disabled={readOnly}
                                        value={v.minSelections ?? 1}
                                        onChange={(e) => {
                                          if (readOnly) return;
                                          const updated = [...variants];
                                          updated[vIdx].minSelections =
                                            parseInt(e.target.value, 10) || 1;
                                          setVariants(updated);
                                          setIsDirty(true);
                                        }}
                                        className="h-10 md:h-8 bg-slate-50 text-base md:text-xs"
                                      />
                                    </div>
                                    <div>
                                      <Label className="block font-semibold text-slate-700 mb-1 text-xs">
                                        Máximo
                                      </Label>
                                      <Input
                                        type="number"
                                        min="1"
                                        disabled={readOnly}
                                        value={v.maxSelections ?? 3}
                                        onChange={(e) => {
                                          if (readOnly) return;
                                          const updated = [...variants];
                                          updated[vIdx].maxSelections =
                                            parseInt(e.target.value, 10) || 1;
                                          setVariants(updated);
                                          setIsDirty(true);
                                        }}
                                        className="h-10 md:h-8 bg-slate-50 text-base md:text-xs"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div className="space-y-2.5 pt-1">
                                <span className="block font-semibold text-slate-800">
                                  Opciones
                                </span>
                                {v.options.map((opt, oIdx) => {
                                  const modalPopKey = `modal-${v.id}-${opt.id}`;
                                  const opUploadKey = `${vIdx}-${oIdx}`;
                                  const isUploadingOpt = uploadingOptionKey === opUploadKey;
                                  const optImages = resolveVariantOptionImages(opt);
                                  const coverOptImg = optImages[0];
                                  return (
                                  <div
                                    key={opt.id}
                                    className="bg-white p-3 sm:p-2.5 rounded-xl border border-slate-200 space-y-2.5 sm:space-y-2"
                                  >
                                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-1.5">
                                      {!readOnly ? (
                                        <Popover
                                          open={variantPhotoPopoverKey === modalPopKey}
                                          onOpenChange={(open) =>
                                            setVariantPhotoPopoverKey(open ? modalPopKey : null)
                                          }
                                        >
                                          <PopoverTrigger asChild>
                                            <button
                                              type="button"
                                              title={
                                                optImages.length > 0
                                                  ? `Gestionar fotos (${optImages.length})`
                                                  : 'Agregar fotos opcionales'
                                              }
                                              className="order-1 relative w-10 h-10 md:w-8 md:h-8 rounded-lg border border-dashed border-slate-300 hover:border-[#1b4d3e] bg-slate-50 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                                            >
                                              {isUploadingOpt ? (
                                                <Spinner className="size-3.5 text-[#1b4d3e]" />
                                              ) : coverOptImg ? (
                                                <>
                                                  <img
                                                    src={coverOptImg}
                                                    alt={opt.name || 'Opción'}
                                                    referrerPolicy="no-referrer"
                                                    className="w-full h-full object-cover"
                                                  />
                                                  {optImages.length > 1 && (
                                                    <span className="absolute bottom-0.5 right-0.5 px-1 min-w-[16px] h-4 rounded bg-slate-900/80 text-white text-[10px] font-semibold flex items-center justify-center leading-none tabular-nums">
                                                      {optImages.length}
                                                    </span>
                                                  )}
                                                </>
                                              ) : (
                                                <CameraPlusIcon className="w-4 h-4 text-slate-400" />
                                              )}
                                            </button>
                                          </PopoverTrigger>
                                          <PopoverContent
                                            align="start"
                                            className="w-72 p-3 rounded-2xl space-y-2.5 z-[160]"
                                          >
                                            <div className="flex items-center justify-between gap-2 px-0.5">
                                              <span className="text-xs font-semibold text-slate-800 truncate">
                                                Fotos · {opt.name?.trim() || 'Opción'}
                                              </span>
                                              {optImages.length > 0 && (
                                                <span className="text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
                                                  {optImages.length} {optImages.length === 1 ? 'foto' : 'fotos'}
                                                </span>
                                              )}
                                            </div>

                                            {optImages.length > 0 && (
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  {optImages.map((oImg, imgIdx) => (
                                                    <div
                                                      key={`${oImg}-${imgIdx}`}
                                                      onClick={() => {
                                                        if (imgIdx > 0) {
                                                          handleSetVariantOptionCoverPhoto(vIdx, oIdx, imgIdx);
                                                        }
                                                      }}
                                                      title={
                                                        imgIdx === 0
                                                          ? 'Foto principal'
                                                          : 'Usar como foto principal'
                                                      }
                                                      className={`relative w-12 h-12 rounded-xl overflow-hidden bg-slate-100 shrink-0 ${
                                                        imgIdx === 0
                                                          ? 'border-2 border-[#1b4d3e]'
                                                          : 'border border-slate-200 hover:border-[#1b4d3e] cursor-pointer'
                                                      }`}
                                                    >
                                                      <img
                                                        src={oImg}
                                                        alt={`Foto ${imgIdx + 1}`}
                                                        referrerPolicy="no-referrer"
                                                        className="w-full h-full object-cover"
                                                      />
                                                      {imgIdx === 0 && (
                                                        <span className="absolute bottom-0 left-0 px-1 py-0.5 rounded-tr-md bg-[#1b4d3e] text-white text-[9px] font-semibold leading-none">
                                                          Principal
                                                        </span>
                                                      )}
                                                      <button
                                                        type="button"
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          handleRemoveVariantOptionPhoto(vIdx, oIdx, imgIdx);
                                                        }}
                                                        aria-label={`Quitar foto ${imgIdx + 1}`}
                                                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                                                      >
                                                        <IoCloseOutline className="w-3 h-3" />
                                                      </button>
                                                    </div>
                                                  ))}
                                                </div>
                                                {optImages.length > 1 && (
                                                  <p className="text-[11px] text-slate-400 leading-tight">
                                                    Toca una foto para ponerla como principal.
                                                  </p>
                                                )}
                                              </div>
                                            )}

                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="xs"
                                              disabled={
                                                isUploadingOpt ||
                                                optImages.length >= MAX_VARIANT_OPTION_IMAGES
                                              }
                                              onClick={() =>
                                                handleTriggerVariantOptionUpload(vIdx, oIdx)
                                              }
                                              className="w-full justify-start rounded-xl h-10 md:h-8 text-sm md:text-xs"
                                            >
                                              {isUploadingOpt ? (
                                                <Spinner className="size-3.5 text-[#1b4d3e]" />
                                              ) : (
                                                <CameraPlusIcon className="w-4 h-4 text-[#1b4d3e]" />
                                              )}
                                              <span>
                                                {optImages.length > 0 ? 'Agregar más fotos' : 'Subir fotos'}
                                              </span>
                                            </Button>

                                            {images.length > 0 && (
                                              <div className="space-y-1.5 pt-1.5 border-t border-slate-100">
                                                <span className="text-xs md:text-[0.6875rem] text-slate-500 px-0.5 block">
                                                  Elegir de fotos del producto:
                                                </span>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  {images.map((gImg, gIdx) => {
                                                    const isSelected = optImages.includes(gImg);
                                                    return (
                                                      <button
                                                        key={`${gImg}-${gIdx}`}
                                                        type="button"
                                                        onClick={() =>
                                                          handleAssignExistingProductImageToOption(
                                                            vIdx,
                                                            oIdx,
                                                            gImg
                                                          )
                                                        }
                                                        className={`relative w-10 h-10 md:w-9 md:h-9 rounded-lg overflow-hidden border cursor-pointer ${
                                                          isSelected
                                                            ? 'border-2 border-[#1b4d3e]'
                                                            : 'border-slate-200 hover:border-slate-400'
                                                        }`}
                                                      >
                                                        <img
                                                          src={gImg}
                                                          alt={`Foto ${gIdx + 1}`}
                                                          referrerPolicy="no-referrer"
                                                          className="w-full h-full object-cover"
                                                        />
                                                        {isSelected && (
                                                          <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center shadow-xs">
                                                            <IoCheckmarkOutline className="w-2.5 h-2.5" />
                                                          </span>
                                                        )}
                                                      </button>
                                                    );
                                                  })}
                                                </div>
                                              </div>
                                            )}

                                            {optImages.length > 0 && (
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="xs"
                                                onClick={() =>
                                                  handleClearVariantOptionPhoto(vIdx, oIdx)
                                                }
                                                className="w-full justify-start rounded-xl h-10 md:h-8 text-sm md:text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                              >
                                                <IoTrashOutline className="w-3.5 h-3.5" />
                                                <span>
                                                  {optImages.length > 1
                                                    ? 'Quitar todas las fotos'
                                                    : 'Quitar foto'}
                                                </span>
                                              </Button>
                                            )}
                                          </PopoverContent>
                                        </Popover>
                                      ) : coverOptImg ? (
                                        <div className="order-1 relative w-10 h-10 md:w-8 md:h-8 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                                          <img
                                            src={coverOptImg}
                                            alt={opt.name || 'Opción'}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                          />
                                          {optImages.length > 1 && (
                                            <span className="absolute bottom-0.5 right-0.5 px-1 min-w-[16px] h-4 rounded bg-slate-900/80 text-white text-[10px] font-semibold flex items-center justify-center leading-none tabular-nums">
                                              {optImages.length}
                                            </span>
                                          )}
                                        </div>
                                      ) : null}

                                      <Input
                                        type="text"
                                        disabled={readOnly}
                                        value={opt.name}
                                        placeholder="Ej.: M, Rojo, 250ml"
                                        onChange={(e) => {
                                          if (readOnly) return;
                                          const updated = [...variants];
                                          updated[vIdx].options[oIdx].name = e.target.value;
                                          setVariants(updated);
                                          setIsDirty(true);
                                        }}
                                        className="order-2 flex-1 min-w-0 h-10 md:h-8 bg-slate-50 text-base md:text-xs"
                                      />
                                      {(priceByVariant || Number(opt.price || 0) > 0) && (
                                        <div className="order-5 w-full flex items-center justify-between gap-3 pt-2 mt-0.5 border-t border-slate-100 sm:order-3 sm:w-auto sm:pt-0 sm:mt-0 sm:border-0 shrink-0">
                                          <span className="text-xs font-medium text-slate-600 sm:hidden">
                                            Precio final
                                          </span>
                                          <InputGroup className="w-32 sm:w-24 h-10 md:h-8 rounded-lg border-slate-200 bg-slate-50 shadow-none shrink-0">
                                            <InputGroupAddon align="inline-start" className="pl-2.5 sm:pl-2">
                                              <InputGroupText className="text-xs font-medium text-slate-400">
                                                {currencySymbol}
                                              </InputGroupText>
                                            </InputGroupAddon>
                                            <InputGroupInput
                                              type="number"
                                              step="any"
                                              min="0"
                                              disabled={readOnly}
                                              value={opt.price === 0 ? '' : opt.price}
                                              placeholder={price.trim() !== '' ? price.trim() : '0'}
                                              onChange={(e) => {
                                                if (readOnly) return;
                                                const updated = [...variants];
                                                const val = e.target.value;
                                                updated[vIdx].options[oIdx].price =
                                                  val === '' ? 0 : Math.max(0, parseFloat(val) || 0);
                                                setVariants(updated);
                                                setIsDirty(true);
                                              }}
                                              className="h-full px-1.5 sm:px-1 text-base md:text-xs text-slate-800 tabular-nums"
                                            />
                                          </InputGroup>
                                        </div>
                                      )}
                                      <div className="order-3 sm:order-4 flex items-center gap-1 sm:gap-0.5 shrink-0">
                                        <Button
                                          type="button"
                                          disabled={readOnly}
                                          variant="ghost"
                                          size="icon-xs"
                                          onClick={() => {
                                            if (readOnly) return;
                                            const updated = [...variants];
                                            updated[vIdx].options[oIdx].visible = !opt.visible;
                                            setVariants(updated);
                                            setIsDirty(true);
                                          }}
                                          className="size-9 sm:size-7 shrink-0"
                                          title={opt.visible ? 'Visible' : 'Oculta'}
                                        >
                                          {opt.visible ? (
                                            <IoEyeOutline className="w-4 h-4 text-[#1b4d3e]" />
                                          ) : (
                                            <IoEyeOffOutline className="w-4 h-4 text-slate-400" />
                                          )}
                                        </Button>
                                        {!readOnly && (
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-xs"
                                            onClick={() => handleRemoveOption(vIdx, oIdx)}
                                            className="size-9 sm:size-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                                            title="Eliminar opción"
                                          >
                                            <IoCloseOutline className="w-4 h-4" />
                                          </Button>
                                        )}
                                      </div>
                                    </div>

                                    {optImages.length > 1 && (
                                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                        {optImages.map((oImg, imgIdx) => (
                                          <div
                                            key={`${oImg}-${imgIdx}`}
                                            onClick={() => {
                                              if (!readOnly && imgIdx > 0) {
                                                handleSetVariantOptionCoverPhoto(vIdx, oIdx, imgIdx);
                                              }
                                            }}
                                            title={
                                              imgIdx === 0
                                                ? 'Foto principal'
                                                : !readOnly
                                                  ? 'Usar como foto principal'
                                                  : undefined
                                            }
                                            className={`relative w-10 h-10 md:w-9 md:h-9 rounded-lg overflow-hidden bg-slate-50 shrink-0 ${
                                              imgIdx === 0
                                                ? 'border-2 border-[#1b4d3e]'
                                                : !readOnly
                                                  ? 'border border-slate-200 hover:border-[#1b4d3e] cursor-pointer'
                                                  : 'border border-slate-200'
                                            }`}
                                          >
                                            <img
                                              src={oImg}
                                              alt={`${opt.name || 'Opción'} ${imgIdx + 1}`}
                                              referrerPolicy="no-referrer"
                                              className="w-full h-full object-cover"
                                            />
                                            {!readOnly && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleRemoveVariantOptionPhoto(vIdx, oIdx, imgIdx);
                                                }}
                                                aria-label={`Quitar foto ${imgIdx + 1}`}
                                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                                              >
                                                <IoCloseOutline className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        ))}
                                        {!readOnly && optImages.length < MAX_VARIANT_OPTION_IMAGES && (
                                          <button
                                            type="button"
                                            disabled={isUploadingOpt}
                                            onClick={() => handleTriggerVariantOptionUpload(vIdx, oIdx)}
                                            title="Agregar más fotos"
                                            aria-label="Agregar más fotos"
                                            className="w-10 h-10 md:w-9 md:h-9 rounded-lg border border-dashed border-slate-300 hover:border-[#1b4d3e] bg-slate-50 text-slate-500 hover:text-[#1b4d3e] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                                          >
                                            {isUploadingOpt ? (
                                              <Spinner className="size-3.5 text-[#1b4d3e]" />
                                            ) : (
                                              <IoAddOutline className="w-4 h-4" />
                                            )}
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 sm:pt-1.5 border-t border-slate-100">
                                      <div className="flex items-center gap-2">
                                        <Switch
                                          checked={Boolean(opt.manageStock)}
                                          disabled={readOnly}
                                          aria-label="Stock por opción"
                                          onCheckedChange={(checked) => {
                                            if (readOnly) return;
                                            const updated = [...variants];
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
                                        />
                                        <span className="text-xs text-slate-600 font-medium">
                                          Stock por opción
                                        </span>
                                      </div>

                                      {Boolean(opt.manageStock) && (
                                        <Input
                                          type="number"
                                          min="0"
                                          disabled={readOnly}
                                          value={opt.stockQuantity ?? ''}
                                          placeholder="Ilimitado"
                                          onChange={(e) => {
                                            if (readOnly) return;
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
                                          className="w-28 sm:w-24 h-10 md:h-7 px-2.5 bg-slate-50 font-semibold text-base md:text-xs tabular-nums"
                                        />
                                      )}
                                    </div>
                                  </div>
                                  );
                                })}

                                {!readOnly && (
                                  <Button
                                    type="button"
                                    variant="link"
                                    size="xs"
                                    onClick={() => handleAddOption(vIdx)}
                                    className="h-auto p-0 pt-1 font-bold"
                                  >
                                    <IoAddOutline className="w-4 h-4" />
                                    <span>Agregar opción</span>
                                  </Button>
                                )}
                              </div>
                            </div>
                          )}
                        </Card>
                      );
                    })}

                    {!readOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleAddVariant}
                        className="w-full rounded-xl border-[#1b4d3e] text-[#1b4d3e] hover:bg-[#ecfdf5]"
                      >
                        <IoAddOutline className="w-4 h-4" />
                        <span>Agregar otro grupo de variantes</span>
                      </Button>
                    )}

                    {effectiveSkus.length > 0 && (
                      <div className="pt-3 mt-2 border-t border-slate-200 space-y-3 animate-fade-in">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900">
                              Combinaciones / SKUs
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Desactiva combinaciones inexistentes o define precio y stock por combinación
                            </div>
                          </div>
                          <Badge
                            variant="secondary"
                            className="text-[11px] font-semibold bg-emerald-50 text-[#1b4d3e] border border-[#1b4d3e]/15 shrink-0 tabular-nums"
                          >
                            {effectiveSkus.filter((s) => s.visible !== false).length} de{' '}
                            {effectiveSkus.length} activas
                          </Badge>
                        </div>

                        {estimatedSkuComboCount > MAX_HYBRID_SKU_COMBINATIONS && (
                          <Alert className="rounded-xl border-amber-200 bg-amber-50 text-amber-900 py-2.5 px-3">
                            <IoAlertCircleOutline className="w-4 h-4 text-amber-600" />
                            <AlertTitle className="text-xs font-semibold">
                              Límite de combinaciones alcanzado
                            </AlertTitle>
                            <AlertDescription className="text-[11px] text-amber-800">
                              Tienes {estimatedSkuComboCount} combinaciones posibles; se administran las
                              primeras {MAX_HYBRID_SKU_COMBINATIONS}.
                            </AlertDescription>
                          </Alert>
                        )}

                        <div className="space-y-2">
                          {effectiveSkus.map((skuItem) => {
                            const skuPopKey = `sku-${skuItem.combinationKey}`;
                            const isUploadingSku = uploadingSkuKey === skuItem.combinationKey;
                            const skuImgs = resolveSkuImages(skuItem);
                            const coverSkuImg = skuImgs[0];
                            const isActive = skuItem.visible !== false;
                            const isCodesExpanded = Boolean(
                              expandedSkuCodeKeys[skuItem.combinationKey]
                            );

                            return (
                              <Card
                                key={skuItem.combinationKey}
                                className={`rounded-2xl p-3 space-y-2.5 shadow-none transition-colors ${
                                  isActive
                                    ? 'bg-white border-slate-200'
                                    : 'bg-slate-50/75 border-slate-200/70 opacity-75'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    {!readOnly ? (
                                      <Popover
                                        open={skuPhotoPopoverKey === skuPopKey}
                                        onOpenChange={(open) =>
                                          setSkuPhotoPopoverKey(open ? skuPopKey : null)
                                        }
                                      >
                                        <PopoverTrigger asChild>
                                          <button
                                            type="button"
                                            title={
                                              skuImgs.length > 0
                                                ? `Fotos de combinación (${skuImgs.length})`
                                                : 'Agregar foto opcional'
                                            }
                                            className="relative w-9 h-9 rounded-lg border border-dashed border-slate-300 hover:border-[#1b4d3e] bg-slate-50 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer"
                                          >
                                            {isUploadingSku ? (
                                              <Spinner className="size-3.5 text-[#1b4d3e]" />
                                            ) : coverSkuImg ? (
                                              <img
                                                src={coverSkuImg}
                                                alt={skuItem.label}
                                                referrerPolicy="no-referrer"
                                                className="w-full h-full object-cover"
                                              />
                                            ) : (
                                              <CameraPlusIcon className="w-4 h-4 text-slate-400" />
                                            )}
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent
                                          align="start"
                                          className="w-64 p-3 rounded-2xl space-y-2.5 z-[160]"
                                        >
                                          <div className="text-xs font-semibold text-slate-800 truncate">
                                            Fotos · {skuItem.label}
                                          </div>
                                          {skuImgs.length > 0 && (
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              {skuImgs.map((sImg, sImgIdx) => (
                                                <div
                                                  key={`${sImg}-${sImgIdx}`}
                                                  className="relative w-11 h-11 rounded-lg overflow-hidden border border-slate-200 shrink-0"
                                                >
                                                  <img
                                                    src={sImg}
                                                    alt={`${skuItem.label} ${sImgIdx + 1}`}
                                                    referrerPolicy="no-referrer"
                                                    className="w-full h-full object-cover"
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleRemoveSkuPhoto(
                                                        skuItem.combinationKey,
                                                        sImgIdx
                                                      )
                                                    }
                                                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 text-white flex items-center justify-center cursor-pointer"
                                                    aria-label="Quitar foto"
                                                  >
                                                    <IoCloseOutline className="w-3 h-3" />
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="xs"
                                            disabled={
                                              isUploadingSku ||
                                              skuImgs.length >= MAX_VARIANT_OPTION_IMAGES
                                            }
                                            onClick={() =>
                                              handleTriggerSkuPhotoUpload(skuItem.combinationKey)
                                            }
                                            className="w-full justify-start rounded-xl h-8 text-xs"
                                          >
                                            <CameraPlusIcon className="w-4 h-4 text-[#1b4d3e]" />
                                            <span>
                                              {skuImgs.length > 0 ? 'Agregar fotos' : 'Subir foto'}
                                            </span>
                                          </Button>
                                          {images.length > 0 && (
                                            <div className="space-y-1 pt-1 border-t border-slate-100">
                                              <span className="text-[11px] text-slate-500 block">
                                                Elegir de fotos del producto:
                                              </span>
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                {images.map((gImg, gIdx) => {
                                                  const isSelected = skuImgs.includes(gImg);
                                                  return (
                                                    <button
                                                      key={`${gImg}-${gIdx}`}
                                                      type="button"
                                                      onClick={() =>
                                                        handleAssignExistingProductImageToSku(
                                                          skuItem.combinationKey,
                                                          gImg
                                                        )
                                                      }
                                                      className={`relative w-9 h-9 rounded-lg overflow-hidden border cursor-pointer ${
                                                        isSelected
                                                          ? 'border-2 border-[#1b4d3e]'
                                                          : 'border-slate-200 hover:border-slate-400'
                                                      }`}
                                                    >
                                                      <img
                                                        src={gImg}
                                                        alt={`Foto ${gIdx + 1}`}
                                                        referrerPolicy="no-referrer"
                                                        className="w-full h-full object-cover"
                                                      />
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          )}
                                          {skuImgs.length > 0 && (
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="xs"
                                              onClick={() =>
                                                handleClearSkuPhotos(skuItem.combinationKey)
                                              }
                                              className="w-full justify-start rounded-xl h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                            >
                                              <IoTrashOutline className="w-3.5 h-3.5" />
                                              <span>Quitar fotos</span>
                                            </Button>
                                          )}
                                        </PopoverContent>
                                      </Popover>
                                    ) : coverSkuImg ? (
                                      <div className="w-9 h-9 rounded-lg border border-slate-200 overflow-hidden shrink-0">
                                        <img
                                          src={coverSkuImg}
                                          alt={skuItem.label}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      </div>
                                    ) : null}

                                    <div className="min-w-0">
                                      <div
                                        className={`text-xs font-semibold truncate ${
                                          isActive
                                            ? 'text-slate-900'
                                            : 'text-slate-400 line-through'
                                        }`}
                                      >
                                        {skuItem.label}
                                      </div>
                                      {(skuItem.sku || skuItem.barcode) && (
                                        <div className="text-[10px] text-slate-400 truncate">
                                          {[skuItem.sku ? `SKU: ${skuItem.sku}` : '', skuItem.barcode ? `Cód.: ${skuItem.barcode}` : '']
                                            .filter(Boolean)
                                            .join(' · ')}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    {isActive && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSkuCodeKeys((prev) => ({
                                            ...prev,
                                            [skuItem.combinationKey]: !prev[skuItem.combinationKey],
                                          }))
                                        }
                                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800 px-1.5 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                                      >
                                        {isCodesExpanded ? 'Ocultar SKU' : 'SKU/Cód.'}
                                      </button>
                                    )}
                                    <Switch
                                      checked={isActive}
                                      disabled={readOnly}
                                      aria-label={`Disponibilidad de ${skuItem.label}`}
                                      onCheckedChange={(checked) =>
                                        updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                          ...s,
                                          visible: checked,
                                        }))
                                      }
                                    />
                                  </div>
                                </div>

                                {isActive && (
                                  <div className="space-y-2 pt-1.5 border-t border-slate-100">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[11px] font-medium text-slate-500">
                                          Precio
                                        </span>
                                        <InputGroup className="w-28 h-8 rounded-lg border-slate-200 bg-slate-50 shadow-none">
                                          <InputGroupAddon align="inline-start" className="pl-2">
                                            <InputGroupText className="text-xs text-slate-400">
                                              {currencySymbol}
                                            </InputGroupText>
                                          </InputGroupAddon>
                                          <InputGroupInput
                                            type="number"
                                            step="any"
                                            min="0"
                                            disabled={readOnly}
                                            value={skuItem.price === 0 ? '' : skuItem.price}
                                            placeholder={price.trim() !== '' ? price.trim() : '0'}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              const parsed =
                                                val === '' ? 0 : Math.max(0, parseFloat(val) || 0);
                                              updateSkuByCombinationKey(
                                                skuItem.combinationKey,
                                                (s) => ({ ...s, price: parsed })
                                              );
                                            }}
                                            className="h-full px-1.5 text-xs text-slate-800 tabular-nums"
                                          />
                                        </InputGroup>
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <Switch
                                          checked={Boolean(skuItem.manageStock)}
                                          disabled={readOnly}
                                          aria-label={`Controlar stock de ${skuItem.label}`}
                                          onCheckedChange={(checked) =>
                                            updateSkuByCombinationKey(
                                              skuItem.combinationKey,
                                              (s) => ({
                                                ...s,
                                                manageStock: checked,
                                                hasStock: checked
                                                  ? typeof s.stockQuantity === 'number'
                                                    ? s.stockQuantity > 0
                                                    : true
                                                  : true,
                                              })
                                            )
                                          }
                                        />
                                        <span className="text-[11px] font-medium text-slate-600">
                                          Stock
                                        </span>
                                        {Boolean(skuItem.manageStock) && (
                                          <Input
                                            type="number"
                                            min="0"
                                            disabled={readOnly}
                                            value={skuItem.stockQuantity ?? ''}
                                            placeholder="0"
                                            onChange={(e) => {
                                              const raw = e.target.value.trim();
                                              const parsed =
                                                raw === ''
                                                  ? undefined
                                                  : Math.max(0, parseInt(raw, 10) || 0);
                                              updateSkuByCombinationKey(
                                                skuItem.combinationKey,
                                                (s) => ({
                                                  ...s,
                                                  stockQuantity: parsed,
                                                  hasStock:
                                                    parsed !== undefined ? parsed > 0 : true,
                                                })
                                              );
                                            }}
                                            className="w-20 h-8 px-2 bg-slate-50 font-semibold text-xs tabular-nums"
                                          />
                                        )}
                                      </div>
                                    </div>

                                    {isCodesExpanded && (
                                      <div className="grid grid-cols-2 gap-2 pt-1">
                                        <Input
                                          type="text"
                                          disabled={readOnly}
                                          value={skuItem.sku || ''}
                                          placeholder="SKU (opcional)"
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            updateSkuByCombinationKey(
                                              skuItem.combinationKey,
                                              (s) => ({ ...s, sku: val || undefined })
                                            );
                                          }}
                                          className="h-8 bg-slate-50 text-xs"
                                        />
                                        <Input
                                          type="text"
                                          disabled={readOnly}
                                          value={skuItem.barcode || ''}
                                          placeholder="Cód. barras (opcional)"
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            updateSkuByCombinationKey(
                                              skuItem.combinationKey,
                                              (s) => ({ ...s, barcode: val || undefined })
                                            );
                                          }}
                                          className="h-8 bg-slate-50 text-xs"
                                        />
                                      </div>
                                    )}
                                  </div>
                                )}
                              </Card>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {moreOptionsPage === 'dimensions' && (
              <div className="space-y-4">
                <p className="hidden md:block text-xs text-slate-500 leading-relaxed">
                  Las dimensiones y el peso permiten calcular el costo y la disponibilidad para envíos por terceros.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <Field className="sm:col-span-7 gap-1">
                    <FieldLabel className="text-xs font-semibold text-slate-700">Peso</FieldLabel>
                    <InputGroup className="h-auto rounded-xl overflow-hidden border-slate-300 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#1b4d3e] has-[[data-slot=input-group-control]:focus-visible]:ring-0 shadow-none">
                      <InputGroupInput
                        type="text"
                        disabled={readOnly}
                        value={weight}
                        onChange={(e) => {
                          if (readOnly) return;
                          setWeight(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="0,500"
                        className="h-auto px-3 py-2 text-sm text-slate-900"
                      />
                      <InputGroupAddon align="inline-end" className="self-stretch bg-[#1b4d3e] px-3">
                        <InputGroupText className="text-white font-bold text-xs">Kg.</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>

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
                  <Field className="gap-1 min-w-0">
                    <FieldLabel className="text-xs font-semibold text-slate-700 truncate">
                      Profundidad
                    </FieldLabel>
                    <InputGroup className="h-auto rounded-xl overflow-hidden border-slate-300 bg-white shadow-none">
                      <InputGroupInput
                        type="text"
                        disabled={readOnly}
                        value={depth}
                        onChange={(e) => {
                          if (readOnly) return;
                          setDepth(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="10"
                        className="h-auto px-2 py-2 text-sm text-slate-900"
                      />
                      <InputGroupAddon align="inline-end" className="self-stretch bg-[#1b4d3e] px-2">
                        <InputGroupText className="text-white font-bold text-xs">Cm</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>

                  <Field className="gap-1 min-w-0">
                    <FieldLabel className="text-xs font-semibold text-slate-700 truncate">
                      Altura
                    </FieldLabel>
                    <InputGroup className="h-auto rounded-xl overflow-hidden border-slate-300 bg-white shadow-none">
                      <InputGroupInput
                        type="text"
                        disabled={readOnly}
                        value={height}
                        onChange={(e) => {
                          if (readOnly) return;
                          setHeight(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="30"
                        className="h-auto px-2 py-2 text-sm text-slate-900"
                      />
                      <InputGroupAddon align="inline-end" className="self-stretch bg-[#1b4d3e] px-2">
                        <InputGroupText className="text-white font-bold text-xs">Cm</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>

                  <Field className="gap-1 min-w-0">
                    <FieldLabel className="text-xs font-semibold text-slate-700 truncate">
                      Ancho
                    </FieldLabel>
                    <InputGroup className="h-auto rounded-xl overflow-hidden border-slate-300 bg-white shadow-none">
                      <InputGroupInput
                        type="text"
                        disabled={readOnly}
                        value={width}
                        onChange={(e) => {
                          if (readOnly) return;
                          setWidth(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="20"
                        className="h-auto px-2 py-2 text-sm text-slate-900"
                      />
                      <InputGroupAddon align="inline-end" className="self-stretch bg-[#1b4d3e] px-2">
                        <InputGroupText className="text-white font-bold text-xs">Cm</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>
                </div>
              </div>
            )}

            {moreOptionsPage === 'codes' && (
              <div className="space-y-4">
                <p className="hidden md:block text-xs text-slate-500">
                  El código de barras se genera automáticamente para que puedas escanear o buscar productos rápido en Caja POS.
                </p>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="block text-xs font-semibold text-slate-700">
                        Código de barras
                      </Label>
                      {!readOnly && (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          onClick={() => {
                            setBarcode(generateAutoBarcode());
                            setIsDirty(true);
                          }}
                          className="h-auto p-0 text-xs"
                        >
                          <IoRefreshOutline className="w-3.5 h-3.5" />
                          <span>Regenerar</span>
                        </Button>
                      )}
                    </div>
                    <Input
                      type="text"
                      disabled={readOnly}
                      value={barcode}
                      onChange={(e) => {
                        if (readOnly) return;
                        setBarcode(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Generado automáticamente"
                      className="h-10 rounded-xl border-slate-300 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="block text-xs font-semibold text-slate-700">
                      SKU <span className="font-normal text-slate-400">(opcional)</span>
                    </Label>
                    <Input
                      type="text"
                      disabled={readOnly}
                      value={sku}
                      onChange={(e) => {
                        if (readOnly) return;
                        setSku(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Ej: POLO-NEG-M"
                      className="h-10 rounded-xl border-slate-300"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-100 shrink-0 bg-white">
            <Button
              type="button"
              onClick={() => setShowMoreOptionsModal(false)}
              className="w-full sm:w-auto h-11 sm:h-8.5 px-5 rounded-xl"
            >
              Listo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
