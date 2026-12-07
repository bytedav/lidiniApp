import React, { useState, useRef, useEffect, useMemo } from 'react';
import { flexRender, useTable } from '@tanstack/react-table';
import { useVirtualizer, useWindowVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Product, ProductWholesaleTier, StoreCategoryItem, StoreBrandItem, WholesaleDiscountType } from '../types';
import { sanitizeProductBadges } from '../mockData';
import { AddProductDrawer } from './AddProductDrawer';
import { ProductVariantsPage } from './ProductVariantsPage';
import { buildStorePublicChildUrl } from '@/lib/reserved';
import { resolveProductCoverImage, resolveProductEffectiveImages } from '@/lib/variantImages';
import { buildSkuCombinationKey } from '@/lib/variantCombinations';
import { getActiveSession } from '../services/storeService';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { usePrimaryStoreLink } from '../services/domainService';
import { notifyAction } from '../components/ActionToast';
import { ProductsTableSkeleton } from '../components/Skeleton';
import { generateProductsPlanillaXlsx, parseProductsPlanillaXlsx } from '../utils/planillaExcel';
import { resolveStorePermissions, type StoreAccessRole } from '../utils/rolePermissions';
import { getCanonicalPlanMeta } from '../utils/planMeta';
import { formatPriceNumber } from '../utils/formatMoney';
import {
  lidiniSortableTableFeatures,
  type LidiniSortableColumnDef,
} from '../components/ui/data-table';
import { Alert, AlertDescription } from '../components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../components/ui/empty';
import { FileUpload } from '../components/ui/file-upload';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from '../components/ui/input-group';
import { Label } from '../components/ui/label';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '../components/ui/pagination';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '../components/ui/sheet';
import { Spinner } from '../components/ui/spinner';
import { Switch } from '../components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import { 
  IoAddOutline, 
  IoSearchOutline, 
  IoPencilOutline, 
  IoDocumentTextOutline, 
  IoSwapVerticalOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoLinkOutline, 
  IoCopyOutline, 
  IoTrashOutline, 
  IoCubeOutline, 
  IoCheckmarkOutline,
  IoCheckboxOutline,
  IoCloseOutline,
  IoDownloadOutline,
  IoCheckmarkCircle,
  IoHelpCircleOutline,
  IoAlertCircleOutline,
  IoArchiveOutline,
  IoLockClosedOutline,
  IoStorefrontOutline,
  IoFunnelOutline,
  IoOpenOutline,
  IoBookOutline,
  IoStar,
  IoRemoveOutline,
  IoPricetagOutline,
  IoTableRowsOutline,
  IoImageOutline,
  IoLayersOutline
} from '../components/Icons';

// Custom icons matching pixel-perfect toolbar specification (image_dee2ad36.png)
export const SquarePenIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

export const TrayUploadIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);

export const SortDescendingIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="4" y1="6" x2="13" y2="6" />
    <line x1="4" y1="12" x2="10" y2="12" />
    <line x1="4" y1="18" x2="7" y2="18" />
    <path d="M18 6v12" />
    <path d="M15 15l3 3 3-3" />
  </svg>
);

export const BoldPlusIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

const MoreDotsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

const normalizeSearchText = (value?: string | null): string =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const matchesProductSearch = (product: Product, rawQuery: string): boolean => {
  const normalizedQuery = normalizeSearchText(rawQuery);
  if (!normalizedQuery) return true;
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const variantTexts = Array.isArray(product.variants)
    ? product.variants.flatMap((v) => [
        v?.title || '',
        ...(Array.isArray(v?.options)
          ? v.options.flatMap((o) => [o?.name || '', o?.sku || '', o?.barcode || ''])
          : []),
      ])
    : [];
  const skuTexts = Array.isArray(product.skus)
    ? product.skus.flatMap((s) => [s?.label || '', s?.sku || '', s?.barcode || ''])
    : [];

  const searchableText = normalizeSearchText(
    [
      product.name,
      product.description || '',
      product.category || '',
      ...(Array.isArray(product.categories) ? product.categories : []),
      product.brand || '',
      product.baseProduct || '',
      product.sku || '',
      product.barcode || '',
      ...variantTexts,
      ...skuTexts,
    ].join(' ')
  );

  return tokens.every((token) => searchableText.includes(token));
};

interface ProductsViewProps {
  products: Product[];
  categories?: string[];
  categoriesFull?: StoreCategoryItem[];
  storeSlug?: string;
  onAddProduct: (product: Product) => Promise<any> | void;
  onUpdateProduct?: (product: Product) => Promise<any> | void;
  onDeleteProduct: (id: string) => void | Promise<any>;
  onDeleteProducts?: (ids: string[]) => Promise<{ success?: boolean; error?: string } | void> | void;
  onUpdateProducts?: (products: Product[]) => Promise<any> | void;
  onUpdateCategory?: (params: {
    categoryId?: string | null;
    oldName: string;
    newName: string;
    imageUrl?: string | null;
    parentId?: string | null;
  }) => Promise<{ success: boolean; error?: string } | void>;
  onCreateCategory?: (params: {
    name: string;
    parentId?: string | null;
    imageUrl?: string | null;
  }) => Promise<{ success: boolean; category?: StoreCategoryItem | null; error?: string } | void>;
  onDeleteCategory?: (params: {
    categoryId?: string | null;
    name: string;
  }) => Promise<{ success: boolean; error?: string } | void>;
  brandsFull?: StoreBrandItem[];
  onCreateBrand?: (params: {
    name: string;
    imageUrl?: string | null;
  }) => Promise<{ success: boolean; brand?: StoreBrandItem | null; error?: string } | void>;
  onUpdateBrand?: (params: {
    brandId?: string | null;
    oldName: string;
    newName: string;
    imageUrl?: string | null;
  }) => Promise<{ success: boolean; error?: string } | void>;
  onDeleteBrand?: (params: {
    brandId?: string | null;
    name: string;
  }) => Promise<{ success: boolean; error?: string } | void>;
  onRenameCategory?: (oldName: string, newName: string) => void;
  onAddCategory?: (categoryName: string) => void;
  onSaveCatalogOrder?: (categories: string[], products: Product[]) => Promise<void> | void;
  subscription?: any;
  onOpenPlanModal?: () => void;
  moduleMayoristas?: boolean;
  currency?: string;
  catalogReady?: boolean;
  accessRole?: StoreAccessRole;
  routeProductAction?: 'new' | 'edit' | 'variants' | null;
  routeProductId?: string | null;
  routeVariantSection?: string | null;
  onVariantSectionChange?: (section: string | null) => void;
  routeCategoryFilter?: string | null;
  onCategoryFilterChange?: (category: string | null) => void;
  onRouteProductChange?: (
    action: 'new' | 'edit' | 'variants' | null,
    productId?: string | null,
    mode?: 'push' | 'replace',
    opts?: { force?: boolean }
  ) => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  categories: categoriesProp,
  categoriesFull,
  storeSlug,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onDeleteProducts,
  onUpdateProducts,
  onUpdateCategory,
  onCreateCategory,
  onDeleteCategory,
  brandsFull,
  onCreateBrand,
  onUpdateBrand,
  onDeleteBrand,
  onRenameCategory: _onRenameCategory,
  onAddCategory,
  onSaveCatalogOrder,
  subscription,
  onOpenPlanModal,
  moduleMayoristas = false,
  currency = 'PEN',
  catalogReady = true,
  accessRole,
  routeProductAction,
  routeProductId,
  routeVariantSection,
  onVariantSectionChange,
  routeCategoryFilter,
  onCategoryFilterChange,
  onRouteProductChange,
}) => {
  const { canManageCatalog, canManageBilling } = resolveStorePermissions(
    accessRole ? { currentUserAccessRole: accessRole } : null
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [duplicatingProduct, setDuplicatingProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState(
    () => routeCategoryFilter?.trim() || 'Categorías'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Cálculo de límite de productos según el plan activo en base de datos
  const effectiveProductLimit: number | null = (() => {
    if (subscription && 'productLimit' in subscription && subscription.productLimit !== undefined) {
      return subscription.productLimit;
    }
    const rawPlan = (subscription?.planName || '').toUpperCase();
    if (rawPlan.includes('PREMIUM')) return null;
    if (rawPlan.includes('COMERCIAL')) return 100;
    if (rawPlan.includes('INICIAL')) return 50;
    return 25;
  })();

  const planMeta = getCanonicalPlanMeta(subscription?.planName || subscription?.planConfigName);
  const planDisplayName = planMeta.name;

  const activeUnarchivedCount = products.filter((p) => !p.isArchived).length;
  const archivedCount = products.filter((p) => p.isArchived).length;
  const isLimitReached = effectiveProductLimit !== null && activeUnarchivedCount >= effectiveProductLimit;
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [lockedArchivedProduct, setLockedArchivedProduct] = useState<Product | null>(null);

  const openEditProduct = (prod: Product) => {
    if (prod.isArchived) {
      setLockedArchivedProduct(prod);
      return;
    }
    setDuplicatingProduct(null);
    setEditingProduct(prod);
    setIsDrawerOpen(true);
    onRouteProductChange?.('edit', prod.id, 'push');
  };

  const openNewProduct = () => {
    if (!canManageCatalog) return;
    if (isLimitReached) {
      setShowLimitModal(true);
      return;
    }
    setEditingProduct(null);
    setDuplicatingProduct(null);
    setIsDrawerOpen(true);
    onRouteProductChange?.('new', null, 'push');
  };

  const openDuplicateProduct = (duplicated: Product) => {
    if (!canManageCatalog) return;
    setEditingProduct(null);
    setDuplicatingProduct(duplicated);
    setIsDrawerOpen(true);
    onRouteProductChange?.('new', null, 'push');
  };

  const isVariantsPageOpen = routeProductAction === 'variants' && Boolean(routeProductId);

  const openProductVariants = (prod: Product) => {
    if (prod.isArchived) {
      setLockedArchivedProduct(prod);
      return;
    }
    setIsDrawerOpen(false);
    setEditingProduct(null);
    setDuplicatingProduct(null);
    onRouteProductChange?.('variants', prod.id, 'push');
  };

  const closeProductDrawer = (mode: 'push' | 'replace' = 'push', force = false) => {
    setIsDrawerOpen(false);
    setEditingProduct(null);
    setDuplicatingProduct(null);
    if (routeProductAction !== undefined && routeProductAction !== null) {
      onRouteProductChange?.(null, null, mode, force ? { force: true } : undefined);
    }
  };

  useEffect(() => {
    if (routeProductAction === 'variants' && routeProductId) {
      setIsDrawerOpen(false);
      setEditingProduct(null);
      setDuplicatingProduct(null);
      const match = products.find((p) => p.id === routeProductId);
      if (match) {
        if (match.isArchived) {
          setLockedArchivedProduct(match);
          onRouteProductChange?.(null, null, 'replace', { force: true });
        }
      } else if (catalogReady) {
        notifyAction('No se encontró el producto solicitado.', 'error');
        onRouteProductChange?.(null, null, 'replace', { force: true });
      }
      return;
    }

    if (routeProductAction === 'edit' && routeProductId) {
      const match = products.find((p) => p.id === routeProductId);
      if (match) {
        if (match.isArchived) {
          setLockedArchivedProduct(match);
          setIsDrawerOpen(false);
          setEditingProduct(null);
          setDuplicatingProduct(null);
          onRouteProductChange?.(null, null, 'replace', { force: true });
          return;
        }
        setDuplicatingProduct(null);
        setEditingProduct(match);
        setIsDrawerOpen(true);
      } else if (catalogReady) {
        notifyAction('No se encontró el producto solicitado.', 'error');
        setIsDrawerOpen(false);
        setEditingProduct(null);
        setDuplicatingProduct(null);
        onRouteProductChange?.(null, null, 'replace', { force: true });
      }
      return;
    }

    if (routeProductAction === 'new') {
      if (!canManageCatalog) {
        onRouteProductChange?.(null, null, 'replace', { force: true });
        return;
      }
      if (isLimitReached) {
        setShowLimitModal(true);
        setIsDrawerOpen(false);
        setEditingProduct(null);
        setDuplicatingProduct(null);
        onRouteProductChange?.(null, null, 'replace', { force: true });
        return;
      }
      setEditingProduct(null);
      setIsDrawerOpen(true);
      return;
    }

    if (routeProductAction !== undefined) {
      setIsDrawerOpen(false);
      setEditingProduct(null);
      setDuplicatingProduct(null);
    }
  }, [routeProductAction, routeProductId, products, catalogReady, canManageCatalog, isLimitReached]);

  // Modal/Sheet/Menu states

  // Modals state
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [showDimensionsModal, setShowDimensionsModal] = useState(false);
  const [showPlanillaModal, setShowPlanillaModal] = useState(false);
  const [showStockModal, setShowStockModal] = useState(false);
  const [stockSearchTerm, setStockSearchTerm] = useState('');
  const [stockEditItems, setStockEditItems] = useState<Record<string, {
    productType: string;
    manageStock: boolean;
    stockQuantity: string;
    price: string;
    previousPrice: string;
  }>>({});
  const [showImportCatalogModal, setShowImportCatalogModal] = useState(false);
  const [selectedPlanillaFileName, setSelectedPlanillaFileName] = useState<string | null>(null);
  const [pendingPlanillaProducts, setPendingPlanillaProducts] = useState<Product[] | null>(null);
  const [planillaSummary, setPlanillaSummary] = useState<{ matched: number; changed: number; unmatched: number } | null>(null);
  const [planillaError, setPlanillaError] = useState<string | null>(null);
  const [isDownloadingPlanilla, setIsDownloadingPlanilla] = useState(false);
  const [isSavingPlanilla, setIsSavingPlanilla] = useState(false);
  const [importCatalogError, setImportCatalogError] = useState<string | null>(null);
  const [isImportingCatalog, setIsImportingCatalog] = useState(false);

  const [categoryModalMode, setCategoryModalMode] = useState<'edit' | 'create' | null>(null);
  const [renameCategoryTarget, setRenameCategoryTarget] = useState<string | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryParentId, setEditingCategoryParentId] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryImageUrl, setEditingCategoryImageUrl] = useState<string | null>(null);
  const [isUploadingCategoryImage, setIsUploadingCategoryImage] = useState(false);
  const [isSavingCategoryEdit, setIsSavingCategoryEdit] = useState(false);
  const [categoryImageError, setCategoryImageError] = useState<string | null>(null);
  const categoryImageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingCategoryUploadedUrlsRef = useRef<string[]>([]);
  const [categoryToDelete, setCategoryToDelete] = useState<StoreCategoryItem | null>(null);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);
  const [collapsedCategoryKeys, setCollapsedCategoryKeys] = useState<Set<string>>(() => new Set());
  const [showEditCategoriesModal, setShowEditCategoriesModal] = useState(false);
  const [editCategoriesSearch, setEditCategoriesSearch] = useState('');
  const [brandModalMode, setBrandModalMode] = useState<'edit' | 'create' | null>(null);
  const [renameBrandTarget, setRenameBrandTarget] = useState<string | null>(null);
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null);
  const [newBrandName, setNewBrandName] = useState('');
  const [editingBrandImageUrl, setEditingBrandImageUrl] = useState<string | null>(null);
  const [isUploadingBrandImage, setIsUploadingBrandImage] = useState(false);
  const [isSavingBrandEdit, setIsSavingBrandEdit] = useState(false);
  const [brandImageError, setBrandImageError] = useState<string | null>(null);
  const brandImageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingBrandUploadedUrlsRef = useRef<string[]>([]);
  const [brandToDelete, setBrandToDelete] = useState<StoreBrandItem | null>(null);
  const [isDeletingBrand, setIsDeletingBrand] = useState(false);
  const [showEditBrandsModal, setShowEditBrandsModal] = useState(false);
  const [editBrandsSearch, setEditBrandsSearch] = useState('');
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [isSavingMassPrices, setIsSavingMassPrices] = useState(false);
  const [isSavingMassDimensions, setIsSavingMassDimensions] = useState(false);
  const [isSavingMassStock, setIsSavingMassStock] = useState(false);

  // Redesigned Productos view states: sort, filters, pagination, bulk selection, modals
  type SortOption =
    | 'recent'
    | 'oldest'
    | 'price_asc'
    | 'price_desc'
    | 'name_asc'
    | 'name_desc'
    | 'stock_asc'
    | 'stock_desc';
  type StockFilter = 'all' | 'unlimited' | 'in_stock' | 'out_of_stock';
  type AvailabilityFilter = 'all' | 'Disponible:' | 'Promocional:' | 'A consultar:' | 'Sin stock:' | 'Oculto:';

  const VALID_SORT_OPTIONS: SortOption[] = [
    'recent',
    'oldest',
    'price_asc',
    'price_desc',
    'name_asc',
    'name_desc',
    'stock_asc',
    'stock_desc',
  ];
  const sortStorageKey = `lidini_products_sort_${
    (storeSlug || getActiveSession()?.slug || 'default').trim() || 'default'
  }`;
  const lastSortStorageKeyRef = useRef(sortStorageKey);

  const [sortBy, setSortBy] = useState<SortOption>(() => {
    try {
      const saved = window.localStorage.getItem(sortStorageKey) as SortOption | null;
      return saved && VALID_SORT_OPTIONS.includes(saved) ? saved : 'recent';
    } catch {
      return 'recent';
    }
  });

  useEffect(() => {
    if (lastSortStorageKeyRef.current !== sortStorageKey) {
      lastSortStorageKeyRef.current = sortStorageKey;
      try {
        const saved = window.localStorage.getItem(sortStorageKey) as SortOption | null;
        setSortBy(saved && VALID_SORT_OPTIONS.includes(saved) ? saved : 'recent');
      } catch {
        setSortBy('recent');
      }
      return;
    }
    try {
      window.localStorage.setItem(sortStorageKey, sortBy);
    } catch {
      // ignore storage errors
    }
  }, [sortBy, sortStorageKey]);

  useEffect(() => {
    if (!canManageCatalog) {
      setSelectedIds((prev) => (prev.size > 0 ? new Set() : prev));
      setMobileSelectionMode(false);
      setShowMobileBulkActionsSheet(false);
    }
  }, [canManageCatalog]);
  const [showFiltersRow, setShowFiltersRow] = useState(false);
  const [activeFilterMenu, setActiveFilterMenu] = useState<
    'categories' | 'price' | 'stock' | 'availability' | 'more' | null
  >(null);
  const [selectedFilterCategories, setSelectedFilterCategories] = useState<string[]>([]);
  const [minPriceFilter, setMinPriceFilter] = useState('');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [onlyWithVariants, setOnlyWithVariants] = useState(false);
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [onlyWithCodes, setOnlyWithCodes] = useState(false);
  const [onlyWholesale, setOnlyWholesale] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mobileSelectionMode, setMobileSelectionMode] = useState(false);
  const [showMobileBulkActionsSheet, setShowMobileBulkActionsSheet] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [statusPopoverKey, setStatusPopoverKey] = useState<string | null>(null);
  const [statusPopoverMode, setStatusPopoverMode] = useState<'list' | 'promo'>('list');
  const [promoSheetProduct, setPromoSheetProduct] = useState<Product | null>(null);
  const [promoOriginalPrice, setPromoOriginalPrice] = useState('');
  const [promoSalePrice, setPromoSalePrice] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isSavingPromo, setIsSavingPromo] = useState(false);
  const [showCatalogLinkModal, setShowCatalogLinkModal] = useState(false);
  const [copiedCatalogUrl, setCopiedCatalogUrl] = useState(false);
  const [showMobileActionsSheet, setShowMobileActionsSheet] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);

  // Wholesale (Mayoristas) quick configurator & overview table states
  const currencyCode = (currency || 'PEN').toUpperCase();
  const currencySymbol =
    currencyCode === 'USD' ? '$' : currencyCode === 'EUR' ? '€' : 'S/';
  const [wholesaleModalProduct, setWholesaleModalProduct] = useState<Product | null>(null);
  const [wholesaleModalMinQty, setWholesaleModalMinQty] = useState(1);
  const [wholesaleModalStepQty, setWholesaleModalStepQty] = useState(1);
  const [wholesaleModalMinMsg, setWholesaleModalMinMsg] = useState('');
  const [wholesaleModalSumVariants, setWholesaleModalSumVariants] = useState(true);
  const [wholesaleModalTiers, setWholesaleModalTiers] = useState<ProductWholesaleTier[]>([]);
  const [wholesaleDraftMode, setWholesaleDraftMode] = useState<WholesaleDiscountType>('fixed');
  const [wholesaleDraftQty, setWholesaleDraftQty] = useState('');
  const [wholesaleDraftPrice, setWholesaleDraftPrice] = useState('');
  const [wholesaleModalError, setWholesaleModalError] = useState<string | null>(null);
  const [isSavingWholesaleModal, setIsSavingWholesaleModal] = useState(false);
  const [showWholesaleTableModal, setShowWholesaleTableModal] = useState(false);
  const [wholesaleTableSearch, setWholesaleTableSearch] = useState('');

  // Mass Price Update state (image_4fba3206.png / image_eabae908.png)
  const [priceAction, setPriceAction] = useState<'aumentar' | 'descontar'>('aumentar');
  const [priceTarget, setPriceTarget] = useState<'todos' | 'categoria'>('todos');
  const [priceSelectedCat, setPriceSelectedCat] = useState('');
  const [priceSelectedProductIds, setPriceSelectedProductIds] = useState<string[]>([]);
  const [priceProductSearch, setPriceProductSearch] = useState('');
  const [priceUnit, setPriceUnit] = useState<'S/' | '%'>('S/');
  const [priceAmount, setPriceAmount] = useState('');
  const [applyBasePrice, setApplyBasePrice] = useState(true);
  const [roundAmounts, setRoundAmounts] = useState(false);
  const [priceModalError, setPriceModalError] = useState<string | null>(null);

  // Mass Dimensions Update state (image_615112c4.png / image_ad3c1d17.png)
  const [dimTarget, setDimTarget] = useState<'todos' | 'categoria'>('todos');
  const [dimSelectedCat, setDimSelectedCat] = useState('');
  const [massWeight, setMassWeight] = useState('');
  const [massDepth, setMassDepth] = useState('');
  const [massHeight, setMassHeight] = useState('');
  const [massWidth, setMassWidth] = useState('');
  const [showCsvAccordion, setShowCsvAccordion] = useState(false);

  const getProductAllCategoryNames = (prod: Product): string[] => {
    const raw = [
      (prod.category || '').trim(),
      ...(Array.isArray(prod.categories) ? prod.categories : []),
    ];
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
    return out.length > 0 ? out : ['General'];
  };

  // Lista unificada y jerárquica de categorías de la tienda (conservando padres y subcategorías vacías)
  const normalizedCategoryItems = useMemo<StoreCategoryItem[]>(() => {
    const byLower = new Map<string, StoreCategoryItem>();
    const ordered: StoreCategoryItem[] = [];
    (categoriesFull || []).forEach((item, idx) => {
      const cleanName = (item?.name || '').trim();
      if (!cleanName) return;
      const low = cleanName.toLowerCase();
      if (byLower.has(low)) return;
      const normalized: StoreCategoryItem = {
        id: String(item.id || `cat_${idx}`),
        name: cleanName,
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx,
        isVisible: item.isVisible !== false,
        imageUrl: item.imageUrl || null,
        parentId: item.parentId ? String(item.parentId) : null,
      };
      byLower.set(low, normalized);
      ordered.push(normalized);
    });

    const appendExtra = (rawName: string) => {
      const clean = (rawName || '').trim();
      if (!clean) return;
      const low = clean.toLowerCase();
      if (byLower.has(low)) return;
      const item: StoreCategoryItem = {
        id: `cat_name_${low}`,
        name: clean,
        sortOrder: ordered.length,
        isVisible: true,
        imageUrl: null,
        parentId: null,
      };
      byLower.set(low, item);
      ordered.push(item);
    };

    (categoriesProp || []).forEach(appendExtra);
    products.forEach((p) => {
      getProductAllCategoryNames(p).forEach(appendExtra);
    });
    return ordered;
  }, [categoriesFull, categoriesProp, products]);

  const categories = useMemo(
    () =>
      normalizedCategoryItems.length > 0
        ? normalizedCategoryItems.map((c) => c.name)
        : products.length > 0
          ? ['General']
          : [],
    [normalizedCategoryItems, products.length]
  );

  // Filtered products for mass stock update modal
  const filteredStockProducts = products.filter((p) =>
    matchesProductSearch(p, stockSearchTerm)
  );

  // Filtered products for mass price update modal
  const filteredPriceProducts = products.filter((p) =>
    matchesProductSearch(p, priceProductSearch)
  );
  const eligiblePriceProductIds = products
    .filter((p) => p.productType !== 'A consultar:')
    .map((p) => p.id);
  const priceSelectedProductIdSet = new Set(priceSelectedProductIds);

  const categoryMetaById = useMemo(() => {
    const map = new Map<string, StoreCategoryItem>();
    for (const item of normalizedCategoryItems) {
      if (item.id) map.set(item.id, item);
    }
    return map;
  }, [normalizedCategoryItems]);

  const categoryMetaByLower = useMemo(() => {
    const map = new Map<string, StoreCategoryItem>();
    for (const item of normalizedCategoryItems) {
      const key = item.name.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, item);
      }
    }
    return map;
  }, [normalizedCategoryItems]);

  type CategoryTreeRow = {
    item: StoreCategoryItem;
    depth: number;
    hasChildren: boolean;
    parentName: string | null;
    directCount: number;
    totalCount: number;
    descendantLowers: Set<string>;
    descendantIds: Set<string>;
  };

  const categoryTreeData = useMemo(() => {
    const childrenMap = new Map<string, StoreCategoryItem[]>();
    const rootItems: StoreCategoryItem[] = [];
    for (const item of normalizedCategoryItems) {
      const validParent =
        item.parentId && item.parentId !== item.id && categoryMetaById.has(item.parentId)
          ? item.parentId
          : null;
      if (!validParent) {
        rootItems.push(item);
      } else {
        const list = childrenMap.get(validParent) || [];
        list.push(item);
        childrenMap.set(validParent, list);
      }
    }
    const sortFn = (a: StoreCategoryItem, b: StoreCategoryItem) =>
      a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    rootItems.sort(sortFn);
    childrenMap.forEach((list) => list.sort(sortFn));

    const prodCatLowerSets = products.map((p) => ({
      id: p.id,
      lowers: new Set(getProductAllCategoryNames(p).map((c) => c.toLowerCase())),
      catIds: new Set(
        [p.categoryId, ...(Array.isArray(p.categoryIds) ? p.categoryIds : [])].filter(
          (v): v is string => Boolean(v)
        )
      ),
    }));

    const collectSubtree = (
      rootItem: StoreCategoryItem,
      visited: Set<string> = new Set()
    ): { lowers: Set<string>; ids: Set<string> } => {
      const lowers = new Set<string>([rootItem.name.trim().toLowerCase()]);
      const ids = new Set<string>([rootItem.id]);
      if (visited.has(rootItem.id)) return { lowers, ids };
      visited.add(rootItem.id);
      const kids = childrenMap.get(rootItem.id) || [];
      for (const kid of kids) {
        const sub = collectSubtree(kid, visited);
        sub.lowers.forEach((l) => lowers.add(l));
        sub.ids.forEach((i) => ids.add(i));
      }
      return { lowers, ids };
    };

    const allRows: CategoryTreeRow[] = [];
    const descendantLowersByCatLower = new Map<string, Set<string>>();
    const descendantIdsByCatId = new Map<string, Set<string>>();
    const visitedBuild = new Set<string>();

    const walk = (item: StoreCategoryItem, depth: number, parentName: string | null) => {
      if (visitedBuild.has(item.id)) return;
      visitedBuild.add(item.id);
      const kids = (childrenMap.get(item.id) || []).filter((k) => !visitedBuild.has(k.id));
      const { lowers, ids } = collectSubtree(item, new Set());
      const ownLower = item.name.trim().toLowerCase();
      descendantLowersByCatLower.set(ownLower, lowers);
      descendantIdsByCatId.set(item.id, ids);

      let directCount = 0;
      let totalCount = 0;
      for (const pInfo of prodCatLowerSets) {
        if (pInfo.lowers.has(ownLower) || pInfo.catIds.has(item.id)) {
          directCount++;
        }
        let matchesSubtree = false;
        for (const l of lowers) {
          if (pInfo.lowers.has(l)) {
            matchesSubtree = true;
            break;
          }
        }
        if (!matchesSubtree) {
          for (const id of ids) {
            if (pInfo.catIds.has(id)) {
              matchesSubtree = true;
              break;
            }
          }
        }
        if (matchesSubtree) totalCount++;
      }

      allRows.push({
        item,
        depth,
        hasChildren: kids.length > 0,
        parentName,
        directCount,
        totalCount,
        descendantLowers: lowers,
        descendantIds: ids,
      });

      for (const kid of kids) {
        walk(kid, depth + 1, item.name);
      }
    };

    for (const root of rootItems) {
      walk(root, 0, null);
    }
    // Safety fallback if any cycle left orphaned nodes
    for (const item of normalizedCategoryItems) {
      if (!visitedBuild.has(item.id)) {
        walk(item, 0, null);
      }
    }

    return {
      allRows,
      childrenMap,
      descendantLowersByCatLower,
      descendantIdsByCatId,
    };
  }, [normalizedCategoryItems, categoryMetaById, products]);

  // Filtered tree rows for edit categories modal
  const normalizedCatQuery = normalizeSearchText(editCategoriesSearch);
  const filteredEditCategoryRows = useMemo(() => {
    const { allRows } = categoryTreeData;
    if (normalizedCatQuery) {
      const includedIds = new Set<string>();
      for (const row of allRows) {
        if (normalizeSearchText(row.item.name).includes(normalizedCatQuery)) {
          includedIds.add(row.item.id);
          let cursorParentId = row.item.parentId || null;
          const guard = new Set<string>();
          while (cursorParentId && !guard.has(cursorParentId)) {
            guard.add(cursorParentId);
            includedIds.add(cursorParentId);
            cursorParentId = categoryMetaById.get(cursorParentId)?.parentId || null;
          }
        }
      }
      return allRows.filter((row) => includedIds.has(row.item.id));
    }

    const visibleRows: typeof allRows = [];
    const hiddenDepthThreshold: number[] = [];
    for (const row of allRows) {
      while (
        hiddenDepthThreshold.length > 0 &&
        row.depth <= hiddenDepthThreshold[hiddenDepthThreshold.length - 1]
      ) {
        hiddenDepthThreshold.pop();
      }
      if (hiddenDepthThreshold.length > 0) continue;
      visibleRows.push(row);
      if (row.hasChildren && collapsedCategoryKeys.has(row.item.id)) {
        hiddenDepthThreshold.push(row.depth);
      }
    }
    return visibleRows;
  }, [categoryTreeData, normalizedCatQuery, categoryMetaById, collapsedCategoryKeys]);

  // Lista unificada de marcas de la tienda (conservando marcas sin productos aún y logos)
  const normalizedBrandItems = useMemo<StoreBrandItem[]>(() => {
    const byLower = new Map<string, StoreBrandItem>();
    const ordered: StoreBrandItem[] = [];
    (brandsFull || []).forEach((item, idx) => {
      const cleanName = (item?.name || '').trim();
      if (!cleanName) return;
      const low = cleanName.toLowerCase();
      if (byLower.has(low)) return;
      const normalized: StoreBrandItem = {
        id: String(item.id || `brand_${idx}`),
        name: cleanName,
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx,
        isVisible: item.isVisible !== false,
        imageUrl: item.imageUrl || null,
      };
      byLower.set(low, normalized);
      ordered.push(normalized);
    });

    products.forEach((p) => {
      const clean = (p.brand || '').trim();
      if (!clean) return;
      const low = clean.toLowerCase();
      if (byLower.has(low)) return;
      const item: StoreBrandItem = {
        id: `brand_name_${low}`,
        name: clean,
        sortOrder: ordered.length,
        isVisible: true,
        imageUrl: null,
      };
      byLower.set(low, item);
      ordered.push(item);
    });

    ordered.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
    );
    return ordered;
  }, [brandsFull, products]);

  const brandMetaById = useMemo(() => {
    const map = new Map<string, StoreBrandItem>();
    for (const item of normalizedBrandItems) {
      if (item.id) map.set(item.id, item);
    }
    return map;
  }, [normalizedBrandItems]);

  const brandMetaByLower = useMemo(() => {
    const map = new Map<string, StoreBrandItem>();
    for (const item of normalizedBrandItems) {
      const key = item.name.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, item);
      }
    }
    return map;
  }, [normalizedBrandItems]);

  const brandProductCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const clean = (p.brand || '').trim().toLowerCase();
      const matched =
        (p.brandId ? brandMetaById.get(p.brandId) : undefined) ||
        (clean ? brandMetaByLower.get(clean) : undefined);
      if (matched) {
        counts.set(matched.id, (counts.get(matched.id) || 0) + 1);
      }
    }
    return counts;
  }, [products, brandMetaById, brandMetaByLower]);

  const normalizedBrandQuery = normalizeSearchText(editBrandsSearch);
  const filteredEditBrands = useMemo(() => {
    if (!normalizedBrandQuery) return normalizedBrandItems;
    return normalizedBrandItems.filter((b) =>
      normalizeSearchText(b.name).includes(normalizedBrandQuery)
    );
  }, [normalizedBrandItems, normalizedBrandQuery]);

  const copyTextToClipboard = async (text: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const effectiveSlug = (storeSlug || getActiveSession()?.slug || '').trim();
  const primaryStoreLink = usePrimaryStoreLink(effectiveSlug);
  const publicCatalogUrl = primaryStoreLink.url;

  const handleCopyProductLink = async (prodId: string) => {
    const url = buildStorePublicChildUrl(publicCatalogUrl, prodId);
    await copyTextToClipboard(url);
    setCopiedId(prodId);
    notifyAction('Enlace copiado', 'success', { durationMs: 2000 });
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCopyCategoryLink = async (catName: string) => {
    const cleanCat = catName.trim();
    const url = buildStorePublicChildUrl(publicCatalogUrl, cleanCat);
    await copyTextToClipboard(url);
    setCopiedId(`cat-${catName}`);
    notifyAction('Enlace copiado', 'success', { durationMs: 2000 });
    setTimeout(() => setCopiedId(null), 1800);
  };

  const ensureMutationResult = (res: unknown, fallbackError: string) => {
    if (res && typeof res === 'object' && 'success' in res && (res as any).success === false) {
      throw new Error((res as any).error || fallbackError);
    }
  };

  // Sort alphabetically
  const handleSortAlphabetically = async () => {
    if (!canManageCatalog) return;
    const sorted = [...products]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p, idx) => ({ ...p, sortOrder: idx }));
    try {
      if (onSaveCatalogOrder) {
        const res = await Promise.resolve(onSaveCatalogOrder(categories, sorted));
        ensureMutationResult(res, 'No se pudo guardar el orden del catálogo.');
      } else if (onUpdateProducts) {
        const res = await Promise.resolve(onUpdateProducts(sorted));
        ensureMutationResult(res, 'No se pudo guardar el orden del catálogo.');
      }
      notifyAction('Productos ordenados alfabéticamente', 'success', { durationMs: 2200 });
    } catch (err: any) {
      notifyAction(err?.message || 'No se pudo guardar el orden del catálogo.', 'error');
    }
  };

  const sortLabels: Record<SortOption, string> = {
    recent: 'Más recientes',
    oldest: 'Más antiguos',
    price_asc: 'Precio: menor a mayor',
    price_desc: 'Precio: mayor a menor',
    name_asc: 'Nombre: A-Z',
    name_desc: 'Nombre: Z-A',
    stock_asc: 'Stock: menor a mayor',
    stock_desc: 'Stock: mayor a menor',
  };

  const getProductStatusInfo = (prod: Product) => {
    const rawType = prod.productType || (prod.isAvailable === false ? 'Sin stock:' : 'Disponible:');
    if (rawType === 'Oculto:') {
      return {
        key: 'Oculto:' as const,
        label: 'Oculto',
        dotClass: 'bg-slate-400',
        pillClass: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70',
      };
    }
    if (
      rawType === 'Sin stock:' ||
      (!prod.isAvailable && rawType !== 'A consultar:') ||
      (prod.manageStock && (prod.stockQuantity ?? 0) <= 0)
    ) {
      return {
        key: 'Sin stock:' as const,
        label: 'Sin stock',
        dotClass: 'bg-rose-500',
        pillClass: 'bg-rose-50 text-rose-700 border-rose-200/80 hover:bg-rose-100/70',
      };
    }
    if (rawType === 'A consultar:') {
      return {
        key: 'A consultar:' as const,
        label: 'A consultar',
        dotClass: 'bg-sky-500',
        pillClass: 'bg-sky-50 text-sky-700 border-sky-200/80 hover:bg-sky-100/70',
      };
    }
    if (rawType === 'Promocional:') {
      return {
        key: 'Promocional:' as const,
        label: 'Promocional',
        dotClass: 'bg-amber-500',
        pillClass: 'bg-amber-50 text-amber-800 border-amber-200/80 hover:bg-amber-100/70',
      };
    }
    return {
      key: 'Disponible:' as const,
      label: 'Disponible',
      dotClass: 'bg-emerald-500',
      pillClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100/70',
    };
  };

  const getEffectiveStockRank = (prod: Product): number => {
    const rawType = prod.productType || (prod.isAvailable === false ? 'Sin stock:' : 'Disponible:');
    if (rawType === 'Sin stock:') return -1;
    if (prod.manageStock) return Math.max(0, prod.stockQuantity ?? 0);
    return Number.MAX_SAFE_INTEGER;
  };

  const activeFiltersCount =
    selectedFilterCategories.length +
    (minPriceFilter.trim() !== '' || maxPriceFilter.trim() !== '' ? 1 : 0) +
    (stockFilter !== 'all' ? 1 : 0) +
    (availabilityFilter !== 'all' ? 1 : 0) +
    (onlyWithVariants ? 1 : 0) +
    (onlyFeatured ? 1 : 0) +
    (onlyWithCodes ? 1 : 0) +
    (moduleMayoristas && onlyWholesale ? 1 : 0);

  const clearAllFilters = () => {
    setSelectedFilterCategories([]);
    setMinPriceFilter('');
    setMaxPriceFilter('');
    setStockFilter('all');
    setAvailabilityFilter('all');
    setOnlyWithVariants(false);
    setOnlyFeatured(false);
    setOnlyWithCodes(false);
    setOnlyWholesale(false);
    setSelectedCategoryFilter('Categorías');
    onCategoryFilterChange?.(null);
  };

  const allFilterableCategories = useMemo(
    () => categoryTreeData.allRows.map((row) => ({ name: row.item.name, depth: row.depth })),
    [categoryTreeData.allRows]
  );

  useEffect(() => {
    if (routeCategoryFilter === undefined) return;
    const raw = routeCategoryFilter?.trim() || '';
    if (!raw) {
      setSelectedCategoryFilter('Categorías');
      setSelectedFilterCategories([]);
      return;
    }
    const lower = raw.toLowerCase();
    const matched = allFilterableCategories.find((c) => c.name.toLowerCase() === lower)?.name || raw;
    setSelectedCategoryFilter(matched);
    setSelectedFilterCategories([matched]);
  }, [routeCategoryFilter, allFilterableCategories]);

  const filteredAndSortedProducts = useMemo(() => {
    const isSearching = normalizeSearchText(searchTerm).length > 0;
    const minP = minPriceFilter.trim() !== '' && Number.isFinite(Number(minPriceFilter)) ? Number(minPriceFilter) : null;
    const maxP = maxPriceFilter.trim() !== '' && Number.isFinite(Number(maxPriceFilter)) ? Number(maxPriceFilter) : null;

    const expandedSelectedFilterLowers = new Set<string>();
    for (const c of selectedFilterCategories) {
      const low = c.trim().toLowerCase();
      const sub = categoryTreeData.descendantLowersByCatLower.get(low);
      if (sub) {
        sub.forEach((s) => expandedSelectedFilterLowers.add(s));
      } else {
        expandedSelectedFilterLowers.add(low);
      }
    }

    const singleFilterLowers =
      selectedCategoryFilter !== 'Categorías'
        ? categoryTreeData.descendantLowersByCatLower.get(selectedCategoryFilter.trim().toLowerCase()) ||
          new Set([selectedCategoryFilter.trim().toLowerCase()])
        : null;

    const filtered = products.filter((prod) => {
      if (isSearching && !matchesProductSearch(prod, searchTerm)) return false;

      const prodCatLowers = getProductAllCategoryNames(prod).map((c) => c.toLowerCase());
      if (
        expandedSelectedFilterLowers.size > 0 &&
        !prodCatLowers.some((c) => expandedSelectedFilterLowers.has(c))
      ) {
        return false;
      }
      if (singleFilterLowers && !prodCatLowers.some((c) => singleFilterLowers.has(c))) {
        return false;
      }

      if (minP !== null && Number(prod.price || 0) < minP) return false;
      if (maxP !== null && Number(prod.price || 0) > maxP) return false;

      const statusInfo = getProductStatusInfo(prod);
      if (stockFilter === 'unlimited') {
        if (prod.manageStock || statusInfo.key === 'Sin stock:') return false;
      } else if (stockFilter === 'in_stock') {
        if (!prod.manageStock || (prod.stockQuantity ?? 0) <= 0 || statusInfo.key === 'Sin stock:') return false;
      } else if (stockFilter === 'out_of_stock') {
        if (!(statusInfo.key === 'Sin stock:' || (prod.manageStock && (prod.stockQuantity ?? 0) <= 0))) return false;
      }

      if (availabilityFilter !== 'all' && statusInfo.key !== availabilityFilter) return false;

      if (onlyWithVariants && (!Array.isArray(prod.variants) || prod.variants.length === 0)) return false;
      if (onlyFeatured && !prod.isFeatured) return false;
      if (onlyWithCodes) {
        const hasProdCode = Boolean((prod.sku || '').trim() || (prod.barcode || '').trim());
        const hasSkuCode =
          Array.isArray(prod.skus) &&
          prod.skus.some((s) => Boolean((s?.sku || '').trim() || (s?.barcode || '').trim()));
        if (!hasProdCode && !hasSkuCode) return false;
      }
      if (moduleMayoristas && onlyWholesale) {
        const hasWholesaleTiers = Array.isArray(prod.wholesaleTiers) && prod.wholesaleTiers.length > 0;
        const hasMinQty = (prod.wholesaleMinQuantity ?? 1) > 1;
        if (!hasWholesaleTiers && !hasMinQty) return false;
      }

      return true;
    });

    const indexed = filtered.map((p, idx) => ({ p, idx }));
    indexed.sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return (a.p.sortOrder ?? a.idx) - (b.p.sortOrder ?? b.idx);
        case 'price_asc':
          return (a.p.price || 0) - (b.p.price || 0);
        case 'price_desc':
          return (b.p.price || 0) - (a.p.price || 0);
        case 'name_asc':
          return (a.p.name || '').localeCompare(b.p.name || '', 'es', { sensitivity: 'base' });
        case 'name_desc':
          return (b.p.name || '').localeCompare(a.p.name || '', 'es', { sensitivity: 'base' });
        case 'stock_asc':
          return getEffectiveStockRank(a.p) - getEffectiveStockRank(b.p);
        case 'stock_desc':
          return getEffectiveStockRank(b.p) - getEffectiveStockRank(a.p);
        case 'recent':
        default:
          return (b.p.sortOrder ?? b.idx) - (a.p.sortOrder ?? a.idx);
      }
    });

    return indexed.map((item) => item.p);
  }, [
    products,
    searchTerm,
    selectedFilterCategories,
    selectedCategoryFilter,
    categoryTreeData.descendantLowersByCatLower,
    minPriceFilter,
    maxPriceFilter,
    stockFilter,
    availabilityFilter,
    onlyWithVariants,
    onlyFeatured,
    onlyWithCodes,
    onlyWholesale,
    moduleMayoristas,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedProducts.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    selectedFilterCategories,
    selectedCategoryFilter,
    minPriceFilter,
    maxPriceFilter,
    stockFilter,
    availabilityFilter,
    onlyWithVariants,
    onlyFeatured,
    onlyWithCodes,
    onlyWholesale,
    sortBy,
    rowsPerPage,
  ]);

  useEffect(() => {
    const existingSet = new Set(products.map((p) => p.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (existingSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [products]);

  const selectableMobile = filteredAndSortedProducts.filter((p) => !p.isArchived);
  const allMobileSelected =
    selectableMobile.length > 0 && selectableMobile.every((p) => selectedIds.has(p.id));

  const toggleSelectAllMobile = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allMobileSelected) {
        selectableMobile.forEach((p) => next.delete(p.id));
      } else {
        selectableMobile.forEach((p) => next.add(p.id));
      }
      return next;
    });
  };

  const toggleSelectProduct = (prod: Product) => {
    if (prod.isArchived) {
      setLockedArchivedProduct(prod);
      return;
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(prod.id)) next.delete(prod.id);
      else next.add(prod.id);
      return next;
    });
  };

  const handleDuplicateProduct = (prod: Product) => {
    if (!canManageCatalog) return;
    if (prod.isArchived) {
      setLockedArchivedProduct(prod);
      return;
    }
    if (isLimitReached) {
      setShowLimitModal(true);
      return;
    }
    let copyName = `${prod.name} (copia)`;
    let c = 2;
    while (products.some((p) => p.name.trim().toLowerCase() === copyName.trim().toLowerCase())) {
      copyName = `${prod.name} (copia ${c})`;
      c++;
    }
    const now = Date.now();
    const optIdRemap = new Map<string, string>();
    const clonedVariants = Array.isArray(prod.variants)
      ? prod.variants.map((v, vIdx) => ({
          ...v,
          id: `v-${now}-${vIdx}`,
          options: Array.isArray(v.options)
            ? v.options.map((o, oIdx) => {
                const nextOptId = `opt-${now}-${vIdx}-${oIdx}`;
                if (o.id) optIdRemap.set(o.id, nextOptId);
                return {
                  ...o,
                  id: nextOptId,
                };
              })
            : [],
        }))
      : [];
    const clonedSkus = Array.isArray(prod.skus)
      ? prod.skus.map((s, sIdx) => {
          const nextOptIds = (Array.isArray(s.optionIds) ? s.optionIds : []).map(
            (id) => optIdRemap.get(id) || id
          );
          return {
            ...s,
            id: `sku-${now}-${sIdx}`,
            optionIds: nextOptIds,
            combinationKey: buildSkuCombinationKey(nextOptIds),
            barcode: undefined,
          };
        })
      : [];
    const duplicatedProduct: Product = {
      ...prod,
      id: `prod-${now}`,
      name: copyName,
      images: Array.isArray(prod.images) ? [...prod.images] : undefined,
      badges: sanitizeProductBadges(prod.badges),
      wholesaleMinQuantity: prod.wholesaleMinQuantity ?? 1,
      wholesaleMinMessage: prod.wholesaleMinMessage || '',
      wholesaleSumVariants: prod.wholesaleSumVariants !== false,
      wholesaleTiers: Array.isArray(prod.wholesaleTiers)
        ? prod.wholesaleTiers.map((t, tIdx) => ({
            ...t,
            id: `wt-${now}-${tIdx}`,
          }))
        : [],
      variants: clonedVariants,
      skus: clonedSkus,
    };
    openDuplicateProduct(duplicatedProduct);
  };

  const openWholesaleModal = (prod: Product) => {
    if (!canManageCatalog) return;
    if (prod.isArchived) {
      setLockedArchivedProduct(prod);
      return;
    }
    setWholesaleModalProduct(prod);
    setWholesaleModalMinQty(Math.max(1, Number(prod.wholesaleMinQuantity ?? 1) || 1));
    setWholesaleModalStepQty(Math.max(1, Number(prod.wholesaleStepQuantity ?? 1) || 1));
    setWholesaleModalMinMsg(prod.wholesaleMinMessage || '');
    setWholesaleModalSumVariants(prod.wholesaleSumVariants !== false);
    setWholesaleModalTiers(
      Array.isArray(prod.wholesaleTiers)
        ? [...prod.wholesaleTiers]
            .map((t): ProductWholesaleTier => {
              const mode: WholesaleDiscountType =
                t.discountType === 'percent' ||
                (t.discountType !== 'fixed' && Number(t.discountPercent || 0) > 0)
                  ? 'percent'
                  : 'fixed';
              return {
                ...t,
                discountType: mode,
                unitPrice: mode === 'fixed' ? Math.max(0, Number(t.unitPrice || 0)) : 0,
                discountPercent:
                  mode === 'percent'
                    ? Math.min(99.99, Math.max(0.01, Number(t.discountPercent || 0)))
                    : null,
              };
            })
            .sort((a, b) => Number(a.minQuantity) - Number(b.minQuantity))
        : []
    );
    setWholesaleDraftMode('fixed');
    setWholesaleDraftQty('');
    setWholesaleDraftPrice('');
    setWholesaleModalError(null);
  };

  const parseDraftTier = (
    qtyRaw: string,
    priceRaw: string,
    mode: WholesaleDiscountType = wholesaleDraftMode
  ) => {
    const qty = parseInt(qtyRaw.replace(/[^\d]/g, ''), 10);
    const normalizedPrice = priceRaw.replace(/,/g, '.').replace(/[^\d.]/g, '');
    const price = parseFloat(normalizedPrice);
    const valueValid =
      normalizedPrice !== '' &&
      Number.isFinite(price) &&
      (mode === 'percent' ? price > 0 && price <= 99.99 : price >= 0);
    const isValid = Number.isFinite(qty) && qty >= 2 && valueValid;
    return { qty, price, mode, isValid };
  };

  const handleAddWholesaleModalTier = () => {
    const { qty, price, mode, isValid } = parseDraftTier(
      wholesaleDraftQty,
      wholesaleDraftPrice,
      wholesaleDraftMode
    );
    if (!isValid) {
      setWholesaleModalError(
        mode === 'percent'
          ? 'Ingresa una cantidad mínima (desde 2 unidades) y un porcentaje válido entre 0.01 y 99.99.'
          : 'Ingresa una cantidad mínima (desde 2 unidades) y un precio unitario válido.'
      );
      return;
    }
    if (wholesaleModalTiers.some((t) => Number(t.minQuantity) === qty)) {
      setWholesaleModalError(`Ya existe un tramo configurado desde ${qty} unidades.`);
      return;
    }
    setWholesaleModalError(null);
    const isPercent = mode === 'percent';
    setWholesaleModalTiers((prev) =>
      [
        ...prev,
        {
          id: `wt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          minQuantity: qty,
          discountType: isPercent ? 'percent' : 'fixed',
          unitPrice: isPercent ? 0 : Number(price.toFixed(2)),
          discountPercent: isPercent ? Number(price.toFixed(2)) : null,
        } as ProductWholesaleTier,
      ].sort((a, b) => a.minQuantity - b.minQuantity)
    );
    setWholesaleDraftQty('');
    setWholesaleDraftPrice('');
    setWholesaleDraftMode('fixed');
  };

  const handleSaveWholesaleModal = async () => {
    if (!wholesaleModalProduct || isSavingWholesaleModal) return;
    const nextTiers = [...wholesaleModalTiers];

    if (wholesaleDraftQty.trim() !== '' || wholesaleDraftPrice.trim() !== '') {
      const draft = parseDraftTier(wholesaleDraftQty, wholesaleDraftPrice, wholesaleDraftMode);
      if (!draft.isValid) {
        setWholesaleModalError(
          'Completa correctamente el tramo pendiente (mín. 2 unidades) o elimínalo con el ícono de papelera.'
        );
        return;
      }
      if (nextTiers.some((t) => Number(t.minQuantity) === draft.qty)) {
        setWholesaleModalError(`Ya existe un tramo configurado desde ${draft.qty} unidades.`);
        return;
      }
      const isPercent = draft.mode === 'percent';
      nextTiers.push({
        id: `wt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        minQuantity: draft.qty,
        discountType: isPercent ? 'percent' : 'fixed',
        unitPrice: isPercent ? 0 : Number(draft.price.toFixed(2)),
        discountPercent: isPercent ? Number(draft.price.toFixed(2)) : null,
      });
    }

    const normalizedTiers = nextTiers
      .sort((a, b) => a.minQuantity - b.minQuantity)
      .map((t, idx) => ({
        ...t,
        discountType: t.discountType === 'percent' ? ('percent' as const) : ('fixed' as const),
        unitPrice: t.discountType === 'percent' ? 0 : Number(Number(t.unitPrice || 0).toFixed(2)),
        discountPercent:
          t.discountType === 'percent' && t.discountPercent != null
            ? Number(Number(t.discountPercent).toFixed(2))
            : null,
        sortOrder: idx,
      }));

    const nextProd: Product = {
      ...wholesaleModalProduct,
      wholesaleMinQuantity: Math.max(1, wholesaleModalMinQty),
      wholesaleStepQuantity: Math.max(1, wholesaleModalStepQty),
      wholesaleMinMessage: wholesaleModalMinMsg.trim() || undefined,
      wholesaleSumVariants: wholesaleModalSumVariants,
      wholesaleTiers: normalizedTiers,
    };

    setIsSavingWholesaleModal(true);
    setWholesaleModalError(null);
    try {
      if (onUpdateProduct) {
        const res = await Promise.resolve(onUpdateProduct(nextProd));
        ensureMutationResult(res, 'No se pudo guardar la configuración mayorista.');
      } else if (onUpdateProducts) {
        const res = await Promise.resolve(
          onUpdateProducts(products.map((p) => (p.id === nextProd.id ? nextProd : p)))
        );
        ensureMutationResult(res, 'No se pudo guardar la configuración mayorista.');
      }
      setWholesaleModalProduct(null);
      notifyAction('Precios al por mayor actualizados', 'success', { durationMs: 2000 });
    } catch (err: any) {
      console.error('Error al guardar precios mayoristas:', err);
      setWholesaleModalError(err?.message || 'No se pudo guardar la configuración mayorista.');
    } finally {
      setIsSavingWholesaleModal(false);
    }
  };

  const handleQuickStatusChange = async (
    prod: Product,
    nextType: 'Disponible:' | 'Sin stock:' | 'Oculto:' | 'Promocional:' | 'A consultar:'
  ) => {
    if (!canManageCatalog) return;
    setStatusPopoverKey(null);
    setStatusPopoverMode('list');
    if (prod.isArchived) {
      setLockedArchivedProduct(prod);
      return;
    }
    const nextIsAvailable = nextType !== 'Sin stock:' && nextType !== 'Oculto:';
    const nextProd: Product = {
      ...prod,
      productType: nextType,
      isAvailable: nextIsAvailable,
    };
    try {
      if (onUpdateProduct) {
        const res = await Promise.resolve(onUpdateProduct(nextProd));
        ensureMutationResult(res, 'No se pudo actualizar el estado');
      } else if (onUpdateProducts) {
        const res = await Promise.resolve(
          onUpdateProducts(products.map((p) => (p.id === prod.id ? nextProd : p)))
        );
        ensureMutationResult(res, 'No se pudo actualizar el estado');
      }
      notifyAction('Disponibilidad actualizada', 'success', { durationMs: 1800 });
    } catch (err: any) {
      console.error('Error al actualizar disponibilidad:', err);
      notifyAction(err?.message || 'No se pudo actualizar el estado', 'error');
    }
  };

  const openPromoPriceConfigurator = (prod: Product) => {
    if (!canManageCatalog) return;
    const orig =
      typeof prod.previousPrice === 'number' && prod.previousPrice > prod.price
        ? String(prod.previousPrice)
        : prod.price > 0
          ? String(prod.price)
          : '';
    const sale =
      prod.productType === 'Promocional:' &&
      typeof prod.previousPrice === 'number' &&
      prod.previousPrice > prod.price
        ? String(prod.price)
        : '';

    setPromoOriginalPrice(orig);
    setPromoSalePrice(sale);
    setPromoError(null);

    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobileViewport) {
      setStatusPopoverKey(null);
      setStatusPopoverMode('list');
      setPromoSheetProduct(prod);
    } else {
      setStatusPopoverMode('promo');
    }
  };

  const handleSaveQuickPromo = async (targetProd: Product) => {
    if (isSavingPromo) return;
    const parsedOrig = Number(promoOriginalPrice);
    const parsedSale = Number(promoSalePrice);

    if (promoOriginalPrice.trim() === '' || !Number.isFinite(parsedOrig) || parsedOrig <= 0) {
      setPromoError('Ingresa un precio original válido mayor a 0.');
      return;
    }
    if (promoSalePrice.trim() === '' || !Number.isFinite(parsedSale) || parsedSale < 0) {
      setPromoError('Ingresa el precio promocional.');
      return;
    }
    if (parsedOrig <= parsedSale) {
      setPromoError('El precio original tachado debe ser mayor al precio promocional.');
      return;
    }

    setPromoError(null);
    setIsSavingPromo(true);
    try {
      const nextProd: Product = {
        ...targetProd,
        productType: 'Promocional:',
        isAvailable: true,
        price: parsedSale,
        previousPrice: parsedOrig,
      };
      if (onUpdateProduct) {
        const res = await Promise.resolve(onUpdateProduct(nextProd));
        ensureMutationResult(res, 'No se pudo guardar la promoción.');
      } else if (onUpdateProducts) {
        const res = await Promise.resolve(
          onUpdateProducts(products.map((p) => (p.id === targetProd.id ? nextProd : p)))
        );
        ensureMutationResult(res, 'No se pudo guardar la promoción.');
      }
      setStatusPopoverKey(null);
      setStatusPopoverMode('list');
      setPromoSheetProduct(null);
      notifyAction('Promoción aplicada al producto', 'success', { durationMs: 2000 });
    } catch (err: any) {
      console.error('Error al guardar promoción:', err);
      setPromoError(err?.message || 'No se pudo guardar la promoción. Intenta nuevamente.');
    } finally {
      setIsSavingPromo(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!canManageCatalog || selectedIds.size === 0 || isBulkProcessing) return;
    const ids = Array.from(selectedIds);
    setIsBulkProcessing(true);
    try {
      if (onDeleteProducts) {
        const res = await Promise.resolve(onDeleteProducts(ids));
        ensureMutationResult(res, 'Error eliminando productos');
      } else {
        for (const id of ids) {
          const res = await Promise.resolve(onDeleteProduct(id));
          ensureMutationResult(res, 'Error eliminando productos');
        }
      }
      setSelectedIds(new Set());
      setShowBulkDeleteModal(false);
      setShowMobileBulkActionsSheet(false);
      setMobileSelectionMode(false);
      notifyAction(`${ids.length} producto(s) eliminado(s)`, 'success');
    } catch (err: any) {
      console.error('Error eliminando productos:', err);
      notifyAction(err?.message || 'Ocurrió un error al eliminar algunos productos', 'error');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleBulkUpdateAvailability = async (
    nextType: 'Disponible:' | 'Sin stock:' | 'Oculto:' | 'A consultar:'
  ) => {
    if (!canManageCatalog || selectedIds.size === 0 || isBulkProcessing) return;
    const targetIds = new Set(
      products.filter((p) => selectedIds.has(p.id) && !p.isArchived).map((p) => p.id)
    );
    if (targetIds.size === 0) return;
    const nextIsAvailable = nextType !== 'Sin stock:' && nextType !== 'Oculto:';
    setIsBulkProcessing(true);
    try {
      const updated = products.map((p) =>
        targetIds.has(p.id) ? { ...p, productType: nextType, isAvailable: nextIsAvailable } : p
      );
      if (onUpdateProducts) {
        const res = await Promise.resolve(onUpdateProducts(updated));
        ensureMutationResult(res, 'No se pudieron actualizar algunos productos');
      } else if (onUpdateProduct) {
        for (const p of updated) {
          if (targetIds.has(p.id)) {
            const res = await Promise.resolve(onUpdateProduct(p));
            ensureMutationResult(res, 'No se pudieron actualizar algunos productos');
          }
        }
      }
      setShowMobileBulkActionsSheet(false);
      setMobileSelectionMode(false);
      setSelectedIds(new Set());
      notifyAction(`${targetIds.size} producto(s) actualizados`, 'success', { durationMs: 2000 });
    } catch (err: any) {
      console.error('Error actualizando productos en lote:', err);
      notifyAction(err?.message || 'No se pudieron actualizar algunos productos', 'error');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // Handle Open & Save Mass Prices
  const handleOpenPriceModal = () => {
    if (!canManageCatalog) return;
    const preselected =
      selectedIds.size > 0
        ? products
            .filter((p) => selectedIds.has(p.id) && p.productType !== 'A consultar:')
            .map((p) => p.id)
        : [];
    setPriceTarget('todos');
    setPriceSelectedCat('');
    setPriceSelectedProductIds(preselected);
    setPriceProductSearch('');
    setPriceAmount('');
    setApplyBasePrice(true);
    setRoundAmounts(false);
    setPriceModalError(null);
    setShowPriceModal(true);
  };

  const handleTogglePriceProduct = (productId: string) => {
    setPriceModalError(null);
    setPriceSelectedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const handleSaveMassPrices = async () => {
    if (isSavingMassPrices) return;
    if (!canManageCatalog || !onUpdateProducts) {
      notifyAction('No tienes permisos para actualizar precios.', 'error');
      return;
    }

    if (priceTarget === 'todos' && priceSelectedProductIds.length === 0) {
      setPriceModalError('Selecciona al menos un producto para aplicar el cambio.');
      return;
    }
    if (priceTarget === 'categoria' && !priceSelectedCat) {
      setPriceModalError('Selecciona una categoría para aplicar el cambio.');
      return;
    }

    const normalizedAmount = priceAmount.trim().replace(',', '.');
    const num = Number(normalizedAmount);
    if (!normalizedAmount || !Number.isFinite(num) || num <= 0) {
      setPriceModalError(
        priceUnit === 'S/'
          ? 'Ingresa un monto válido mayor a 0.'
          : 'Ingresa un porcentaje válido mayor a 0.'
      );
      return;
    }
    if (priceUnit === '%' && priceAction === 'descontar' && num > 100) {
      setPriceModalError('El descuento porcentual no puede superar el 100%.');
      return;
    }
    if (!applyBasePrice) {
      setPriceModalError('Marca "Precio base del producto" en Aplicar a.');
      return;
    }

    const selectedSet = new Set(priceSelectedProductIds);
    const normalizedTargetCat = priceSelectedCat.trim().toLowerCase();
    let changedCount = 0;

    const updated = products.map((prod) => {
      if (priceTarget === 'todos' && !selectedSet.has(prod.id)) {
        return prod;
      }
      if (
        priceTarget === 'categoria' &&
        (prod.category || 'General').trim().toLowerCase() !== normalizedTargetCat
      ) {
        return prod;
      }
      if (prod.productType === 'A consultar:') {
        return prod;
      }

      const currentPrice = Number(prod.price) || 0;
      let rawPrice = currentPrice;
      if (priceUnit === 'S/') {
        rawPrice =
          priceAction === 'aumentar'
            ? currentPrice + num
            : Math.max(0, currentPrice - num);
      } else {
        const factor = num / 100;
        rawPrice =
          priceAction === 'aumentar'
            ? currentPrice * (1 + factor)
            : Math.max(0, currentPrice * (1 - factor));
      }

      const newPrice = roundAmounts
        ? Math.round(rawPrice)
        : Math.round(rawPrice * 100) / 100;

      if (newPrice === currentPrice) {
        return prod;
      }

      changedCount += 1;

      if (
        prod.productType === 'Promocional:' &&
        typeof prod.previousPrice === 'number' &&
        prod.previousPrice > 0 &&
        newPrice >= prod.previousPrice
      ) {
        return {
          ...prod,
          price: newPrice,
          productType: 'Disponible:',
          previousPrice: undefined,
        };
      }

      return { ...prod, price: newPrice };
    });

    if (changedCount === 0) {
      setPriceModalError('No hubo precios por modificar en los productos seleccionados.');
      return;
    }

    setPriceModalError(null);
    setIsSavingMassPrices(true);
    try {
      const res: any = await Promise.resolve(onUpdateProducts(updated));
      if (res && res.success === false) {
        const errMsg = res.error || 'No se pudieron guardar los cambios de precios.';
        setPriceModalError(errMsg);
        notifyAction(errMsg, 'error');
        return;
      }
      setShowPriceModal(false);
      notifyAction(
        `¡Precios actualizados en ${changedCount} ${changedCount === 1 ? 'producto' : 'productos'}!`,
        'success'
      );
    } catch (err: any) {
      const errMsg =
        err?.message || 'No se pudieron guardar los cambios de precios. Intenta nuevamente.';
      setPriceModalError(errMsg);
      notifyAction(errMsg, 'error');
    } finally {
      setIsSavingMassPrices(false);
    }
  };

  // Handle Save Mass Dimensions
  const handleSaveMassDimensions = async () => {
    if (!canManageCatalog || !onUpdateProducts || isSavingMassDimensions) return;
    if (dimTarget === 'categoria' && !dimSelectedCat) return;
    const updated = products.map((prod) => {
      if (dimTarget === 'categoria' && prod.category !== dimSelectedCat) {
        return prod;
      }
      return {
        ...prod,
        weight: massWeight || prod.weight,
        depth: massDepth || prod.depth,
        height: massHeight || prod.height,
        width: massWidth || prod.width,
      };
    });
    setIsSavingMassDimensions(true);
    try {
      const res = await Promise.resolve(onUpdateProducts(updated));
      ensureMutationResult(res, 'No se pudieron actualizar las dimensiones.');
      setShowDimensionsModal(false);
      notifyAction('¡Dimensiones actualizadas masivamente!', 'success');
    } catch (err: any) {
      notifyAction(err?.message || 'No se pudieron actualizar las dimensiones.', 'error');
    } finally {
      setIsSavingMassDimensions(false);
    }
  };

  // Stock Mass Update Handlers (image_f042a759.png)
  const handleOpenStockModal = () => {
    if (!canManageCatalog) return;
    const initialItems: Record<string, {
      productType: string;
      manageStock: boolean;
      stockQuantity: string;
      price: string;
      previousPrice: string;
    }> = {};
    products.forEach((p) => {
      const resolvedType = p.productType || (p.isAvailable ? 'Disponible:' : 'Sin stock:');
      const isManaged =
        resolvedType !== 'A consultar:' &&
        resolvedType !== 'Sin stock:' &&
        (Boolean(p.manageStock) ||
          (Boolean(p.hasStock) && typeof p.stockQuantity === 'number' && p.stockQuantity > 0));
      initialItems[p.id] = {
        productType: resolvedType,
        manageStock: isManaged,
        stockQuantity: isManaged ? String(Math.max(0, Math.trunc(Number(p.stockQuantity) || 0))) : '0',
        price: p.price !== undefined && p.price !== null ? String(p.price) : '',
        previousPrice: p.previousPrice !== undefined && p.previousPrice !== null ? String(p.previousPrice) : '',
      };
    });
    setStockEditItems(initialItems);
    setStockSearchTerm('');
    setShowStockModal(true);
  };

  const handleUpdateStockItem = (
    id: string,
    partial: Partial<{
      productType: string;
      manageStock: boolean;
      stockQuantity: string;
      price: string;
      previousPrice: string;
    }>
  ) => {
    setStockEditItems((prev) => {
      const baseProd = products.find((p) => p.id === id);
      const fallbackType =
        baseProd?.productType || (baseProd?.isAvailable === false ? 'Sin stock:' : 'Disponible:');
      const fallbackManaged =
        fallbackType !== 'A consultar:' &&
        fallbackType !== 'Sin stock:' &&
        (Boolean(baseProd?.manageStock) ||
          (Boolean(baseProd?.hasStock) &&
            typeof baseProd?.stockQuantity === 'number' &&
            baseProd.stockQuantity > 0));
      const existing = prev[id] || {
        productType: fallbackType,
        manageStock: fallbackManaged,
        stockQuantity: fallbackManaged
          ? String(Math.max(0, Math.trunc(Number(baseProd?.stockQuantity) || 0)))
          : '0',
        price:
          baseProd?.price !== undefined && baseProd?.price !== null ? String(baseProd.price) : '',
        previousPrice:
          baseProd?.previousPrice !== undefined && baseProd?.previousPrice !== null
            ? String(baseProd.previousPrice)
            : '',
      };
      return {
        ...prev,
        [id]: {
          ...existing,
          ...partial,
        },
      };
    });
  };

  const handleSaveStockChanges = async () => {
    if (!canManageCatalog || !onUpdateProducts || isSavingMassStock) return;
    const updated = products.map((prod) => {
      const edited = stockEditItems[prod.id];
      if (!edited) return prod;
      const isPromo = edited.productType === 'Promocional:';
      const isConsult = edited.productType === 'A consultar:';
      const isOutOfStockType = edited.productType === 'Sin stock:';
      const isAvailable =
        edited.productType === 'Disponible:' || isPromo || edited.productType === 'Variante:';
      const tracks = !isConsult && !isOutOfStockType && Boolean(edited.manageStock);
      const rawQtyNum = Number(edited.stockQuantity);
      const safeQty = Number.isFinite(rawQtyNum) ? Math.max(0, Math.trunc(rawQtyNum)) : 0;
      const parsedPrice =
        edited.price.trim() !== '' && Number.isFinite(Number(edited.price))
          ? Number(edited.price)
          : prod.price;
      const parsedPrevPrice =
        edited.previousPrice.trim() !== '' && Number.isFinite(Number(edited.previousPrice))
          ? Number(edited.previousPrice)
          : undefined;
      return {
        ...prod,
        productType: edited.productType,
        manageStock: tracks,
        stockQuantity: tracks ? safeQty : undefined,
        isAvailable,
        hasStock: tracks ? safeQty > 0 : false,
        price: isConsult ? 0 : (isPromo ? parsedPrice : prod.price),
        previousPrice: isPromo ? (parsedPrevPrice ?? 0) : undefined,
      };
    });
    setIsSavingMassStock(true);
    try {
      const res: any = await Promise.resolve(onUpdateProducts(updated));
      if (res && res.success === false) {
        notifyAction(res.error || 'No se pudieron guardar los cambios de stock.', 'error');
        return;
      }
      setShowStockModal(false);
      notifyAction('¡Stocks actualizados con éxito!', 'success');
    } catch (err: any) {
      notifyAction(
        err?.message || 'No se pudieron aplicar los cambios de stock. Intenta nuevamente.',
        'error'
      );
    } finally {
      setIsSavingMassStock(false);
    }
  };

  const openCreateCategoryModal = (parentId: string | null = null) => {
    setCategoryModalMode('create');
    setRenameCategoryTarget(null);
    setEditingCategoryId(null);
    setEditingCategoryParentId(parentId);
    setNewCategoryName('');
    setEditingCategoryImageUrl(null);
    setCategoryImageError(null);
    pendingCategoryUploadedUrlsRef.current = [];
  };

  const openEditCategoryModal = (catInput: string | StoreCategoryItem) => {
    const catName = typeof catInput === 'string' ? catInput : catInput.name;
    const meta =
      typeof catInput === 'string'
        ? categoryMetaByLower.get(catName.trim().toLowerCase())
        : catInput;
    setCategoryModalMode('edit');
    setRenameCategoryTarget(catName);
    setEditingCategoryId(meta?.id || null);
    setEditingCategoryParentId(meta?.parentId || null);
    setNewCategoryName(catName);
    setEditingCategoryImageUrl(meta?.imageUrl || null);
    setCategoryImageError(null);
    pendingCategoryUploadedUrlsRef.current = [];
  };

  const handleCloseEditCategoryModal = () => {
    if (isSavingCategoryEdit || isUploadingCategoryImage) return;
    const toCleanup = pendingCategoryUploadedUrlsRef.current.filter(Boolean);
    pendingCategoryUploadedUrlsRef.current = [];
    for (const url of toCleanup) {
      void deleteImageFromR2(url);
    }
    setCategoryModalMode(null);
    setRenameCategoryTarget(null);
    setEditingCategoryId(null);
    setEditingCategoryParentId(null);
    setNewCategoryName('');
    setEditingCategoryImageUrl(null);
    setCategoryImageError(null);
  };

  const handleCategoryImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = (file.name || '').toLowerCase();
    const hasAllowedExt = /\.(png|jpe?g|webp|avif)$/i.test(lowerName);
    const hasAllowedMime = /^image\/(png|jpe?g|webp|avif)$/i.test(file.type || '');
    if (!hasAllowedMime && !hasAllowedExt) {
      setCategoryImageError('Formato no soportado. Usa PNG, JPG, WEBP o AVIF.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCategoryImageError('La imagen no puede superar los 5 MB.');
      return;
    }

    setCategoryImageError(null);
    setIsUploadingCategoryImage(true);
    try {
      const res = await uploadImageToR2(file, 'catalog');
      if (!res.success || !res.url) {
        setCategoryImageError(res.error || 'No se pudo subir la imagen de la categoría.');
        return;
      }
      const prevPending = editingCategoryImageUrl;
      if (
        prevPending &&
        prevPending !== res.url &&
        pendingCategoryUploadedUrlsRef.current.includes(prevPending)
      ) {
        pendingCategoryUploadedUrlsRef.current = pendingCategoryUploadedUrlsRef.current.filter(
          (u) => u !== prevPending
        );
        void deleteImageFromR2(prevPending);
      }
      pendingCategoryUploadedUrlsRef.current.push(res.url);
      setEditingCategoryImageUrl(res.url);
    } catch (err: any) {
      setCategoryImageError(err?.message || 'Error al subir la imagen.');
    } finally {
      setIsUploadingCategoryImage(false);
    }
  };

  const handleRemoveEditingCategoryImage = () => {
    if (isUploadingCategoryImage || isSavingCategoryEdit) return;
    const currentUrl = editingCategoryImageUrl;
    if (currentUrl && pendingCategoryUploadedUrlsRef.current.includes(currentUrl)) {
      pendingCategoryUploadedUrlsRef.current = pendingCategoryUploadedUrlsRef.current.filter(
        (u) => u !== currentUrl
      );
      void deleteImageFromR2(currentUrl);
    }
    setEditingCategoryImageUrl(null);
    setCategoryImageError(null);
  };

  // Handle Category Create / Edit (Nombre, Imagen y Categoría padre)
  const handleConfirmCategorySave = async () => {
    if (!canManageCatalog || !categoryModalMode || !newCategoryName.trim()) return;
    if (isUploadingCategoryImage || isSavingCategoryEdit) return;

    const cleanNewName = newCategoryName.trim();
    const nextImageUrl = editingCategoryImageUrl || null;
    const nextParentId =
      editingCategoryParentId && !editingCategoryParentId.startsWith('cat_name_')
        ? editingCategoryParentId
        : null;

    if (categoryModalMode === 'create') {
      if (categoryMetaByLower.has(cleanNewName.toLowerCase())) {
        setCategoryImageError('Ya existe una categoría con ese nombre en tu tienda.');
        return;
      }
      if (onCreateCategory) {
        setIsSavingCategoryEdit(true);
        setCategoryImageError(null);
        try {
          const res = await onCreateCategory({
            name: cleanNewName,
            parentId: nextParentId,
            imageUrl: nextImageUrl,
          });
          if (res && res.success === false) {
            setCategoryImageError(res.error || 'No se pudo crear la categoría.');
            return;
          }
          pendingCategoryUploadedUrlsRef.current = [];
          setCategoryModalMode(null);
          setRenameCategoryTarget(null);
          setEditingCategoryId(null);
          setEditingCategoryParentId(null);
          setNewCategoryName('');
          setEditingCategoryImageUrl(null);
          setCategoryImageError(null);
          notifyAction(
            nextParentId ? 'Subcategoría creada' : 'Categoría creada',
            'success'
          );
        } finally {
          setIsSavingCategoryEdit(false);
        }
        return;
      }
      if (onAddCategory) {
        onAddCategory(cleanNewName);
      }
      pendingCategoryUploadedUrlsRef.current = [];
      setCategoryModalMode(null);
      setNewCategoryName('');
      setEditingCategoryImageUrl(null);
      setCategoryImageError(null);
      notifyAction('Categoría creada', 'success');
      return;
    }

    if (!renameCategoryTarget) return;
    const cleanOldName = renameCategoryTarget.trim();
    const targetLower = cleanOldName.toLowerCase();
    const existingMeta =
      (editingCategoryId ? categoryMetaById.get(editingCategoryId) : undefined) ||
      categoryMetaByLower.get(targetLower);
    const savedImageUrl = existingMeta?.imageUrl || null;
    const savedParentId = existingMeta?.parentId || null;

    if (
      cleanNewName === cleanOldName &&
      nextImageUrl === savedImageUrl &&
      nextParentId === savedParentId
    ) {
      pendingCategoryUploadedUrlsRef.current = [];
      setCategoryModalMode(null);
      setRenameCategoryTarget(null);
      setEditingCategoryId(null);
      setEditingCategoryParentId(null);
      setNewCategoryName('');
      setEditingCategoryImageUrl(null);
      setCategoryImageError(null);
      return;
    }

    if (onUpdateCategory) {
      setIsSavingCategoryEdit(true);
      setCategoryImageError(null);
      try {
        const effectiveCategoryId =
          existingMeta?.id && !existingMeta.id.startsWith('cat_name_') ? existingMeta.id : null;
        const res = await onUpdateCategory({
          categoryId: effectiveCategoryId,
          oldName: cleanOldName,
          newName: cleanNewName,
          imageUrl: nextImageUrl,
          parentId: nextParentId,
        });
        if (res && res.success === false) {
          setCategoryImageError(res.error || 'No se pudo actualizar la categoría.');
          return;
        }
        const leftoverUrls = pendingCategoryUploadedUrlsRef.current.filter(
          (url) => url && url !== nextImageUrl
        );
        pendingCategoryUploadedUrlsRef.current = [];
        for (const url of leftoverUrls) {
          void deleteImageFromR2(url);
        }
        if (cleanNewName !== cleanOldName) {
          setSelectedFilterCategories((prev) =>
            prev.map((c) => (c.trim().toLowerCase() === targetLower ? cleanNewName : c))
          );
          if (selectedCategoryFilter.trim().toLowerCase() === targetLower) {
            setSelectedCategoryFilter(cleanNewName);
            onCategoryFilterChange?.(cleanNewName);
          }
        }
        setCategoryModalMode(null);
        setRenameCategoryTarget(null);
        setEditingCategoryId(null);
        setEditingCategoryParentId(null);
        setNewCategoryName('');
        setEditingCategoryImageUrl(null);
        setCategoryImageError(null);
        notifyAction('Categoría actualizada', 'success');
      } finally {
        setIsSavingCategoryEdit(false);
      }
      return;
    }

    let matchedAny = false;
    const updated = products.map((p) => {
      const productCat = (p.category || 'General').trim();
      if (productCat.toLowerCase() === targetLower) {
        matchedAny = true;
        return { ...p, category: cleanNewName };
      }
      return p;
    });
    setIsSavingCategoryEdit(true);
    setCategoryImageError(null);
    try {
      if (matchedAny && onUpdateProducts) {
        const res = await Promise.resolve(onUpdateProducts(updated));
        ensureMutationResult(res, 'No se pudo actualizar la categoría.');
      } else if (_onRenameCategory) {
        const res = await Promise.resolve(_onRenameCategory(renameCategoryTarget, cleanNewName));
        ensureMutationResult(res, 'No se pudo actualizar la categoría.');
      }
      setSelectedFilterCategories((prev) =>
        prev.map((c) => (c.trim().toLowerCase() === targetLower ? cleanNewName : c))
      );
      if (selectedCategoryFilter.trim().toLowerCase() === targetLower) {
        setSelectedCategoryFilter(cleanNewName);
        onCategoryFilterChange?.(cleanNewName);
      }
      setCategoryModalMode(null);
      setRenameCategoryTarget(null);
      setEditingCategoryId(null);
      setEditingCategoryParentId(null);
      setNewCategoryName('');
      setEditingCategoryImageUrl(null);
      setCategoryImageError(null);
      notifyAction('Categoría actualizada', 'success');
    } catch (err: any) {
      setCategoryImageError(err?.message || 'No se pudo actualizar la categoría.');
    } finally {
      setIsSavingCategoryEdit(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete || isDeletingCategory || !onDeleteCategory) return;
    const target = categoryToDelete;
    setIsDeletingCategory(true);
    try {
      const res = await onDeleteCategory({
        categoryId: target.id && !target.id.startsWith('cat_name_') ? target.id : null,
        name: target.name,
      });
      if (res && res.success === false) {
        notifyAction(res.error || 'No se pudo eliminar la categoría.', 'error');
        return;
      }
      const deletedLower = target.name.trim().toLowerCase();
      setSelectedFilterCategories((prev) =>
        prev.filter((c) => c.trim().toLowerCase() !== deletedLower)
      );
      if (selectedCategoryFilter.trim().toLowerCase() === deletedLower) {
        setSelectedCategoryFilter('Categorías');
        onCategoryFilterChange?.(null);
      }
      setCategoryToDelete(null);
      notifyAction('Categoría eliminada', 'success');
    } finally {
      setIsDeletingCategory(false);
    }
  };

  const openCreateBrandModal = () => {
    setBrandModalMode('create');
    setRenameBrandTarget(null);
    setEditingBrandId(null);
    setNewBrandName('');
    setEditingBrandImageUrl(null);
    setBrandImageError(null);
    pendingBrandUploadedUrlsRef.current = [];
  };

  const openEditBrandModal = (brandInput: string | StoreBrandItem) => {
    const brandName = typeof brandInput === 'string' ? brandInput : brandInput.name;
    const meta =
      typeof brandInput === 'string'
        ? brandMetaByLower.get(brandName.trim().toLowerCase())
        : brandInput;
    setBrandModalMode('edit');
    setRenameBrandTarget(brandName);
    setEditingBrandId(meta?.id || null);
    setNewBrandName(brandName);
    setEditingBrandImageUrl(meta?.imageUrl || null);
    setBrandImageError(null);
    pendingBrandUploadedUrlsRef.current = [];
  };

  const handleCloseEditBrandModal = () => {
    if (isSavingBrandEdit || isUploadingBrandImage) return;
    const toCleanup = pendingBrandUploadedUrlsRef.current.filter(Boolean);
    pendingBrandUploadedUrlsRef.current = [];
    for (const url of toCleanup) {
      void deleteImageFromR2(url);
    }
    setBrandModalMode(null);
    setRenameBrandTarget(null);
    setEditingBrandId(null);
    setNewBrandName('');
    setEditingBrandImageUrl(null);
    setBrandImageError(null);
  };

  const handleBrandImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = (file.name || '').toLowerCase();
    const hasAllowedExt = /\.(png|jpe?g|webp|avif)$/i.test(lowerName);
    const hasAllowedMime = /^image\/(png|jpe?g|webp|avif)$/i.test(file.type || '');
    if (!hasAllowedMime && !hasAllowedExt) {
      setBrandImageError('Formato no soportado. Usa PNG, JPG, WEBP o AVIF.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setBrandImageError('La imagen no puede superar los 5 MB.');
      return;
    }

    setBrandImageError(null);
    setIsUploadingBrandImage(true);
    try {
      const res = await uploadImageToR2(file, 'catalog');
      if (!res.success || !res.url) {
        setBrandImageError(res.error || 'No se pudo subir la imagen de la marca.');
        return;
      }
      const prevPending = editingBrandImageUrl;
      if (
        prevPending &&
        prevPending !== res.url &&
        pendingBrandUploadedUrlsRef.current.includes(prevPending)
      ) {
        pendingBrandUploadedUrlsRef.current = pendingBrandUploadedUrlsRef.current.filter(
          (u) => u !== prevPending
        );
        void deleteImageFromR2(prevPending);
      }
      pendingBrandUploadedUrlsRef.current.push(res.url);
      setEditingBrandImageUrl(res.url);
    } catch (err: any) {
      setBrandImageError(err?.message || 'Error al subir la imagen.');
    } finally {
      setIsUploadingBrandImage(false);
    }
  };

  const handleRemoveEditingBrandImage = () => {
    if (isUploadingBrandImage || isSavingBrandEdit) return;
    const currentUrl = editingBrandImageUrl;
    if (currentUrl && pendingBrandUploadedUrlsRef.current.includes(currentUrl)) {
      pendingBrandUploadedUrlsRef.current = pendingBrandUploadedUrlsRef.current.filter(
        (u) => u !== currentUrl
      );
      void deleteImageFromR2(currentUrl);
    }
    setEditingBrandImageUrl(null);
    setBrandImageError(null);
  };

  const handleConfirmBrandSave = async () => {
    if (!canManageCatalog || !brandModalMode || !newBrandName.trim()) return;
    if (isUploadingBrandImage || isSavingBrandEdit) return;

    const cleanNewName = newBrandName.trim();
    const nextImageUrl = editingBrandImageUrl || null;

    if (brandModalMode === 'create') {
      if (brandMetaByLower.has(cleanNewName.toLowerCase())) {
        setBrandImageError('Ya existe una marca con ese nombre en tu tienda.');
        return;
      }
      if (onCreateBrand) {
        setIsSavingBrandEdit(true);
        setBrandImageError(null);
        try {
          const res = await onCreateBrand({
            name: cleanNewName,
            imageUrl: nextImageUrl,
          });
          if (res && res.success === false) {
            setBrandImageError(res.error || 'No se pudo crear la marca.');
            return;
          }
          pendingBrandUploadedUrlsRef.current = [];
          setBrandModalMode(null);
          setRenameBrandTarget(null);
          setEditingBrandId(null);
          setNewBrandName('');
          setEditingBrandImageUrl(null);
          setBrandImageError(null);
          notifyAction('Marca creada', 'success');
        } finally {
          setIsSavingBrandEdit(false);
        }
      }
      return;
    }

    if (!renameBrandTarget) return;
    const cleanOldName = renameBrandTarget.trim();
    const targetLower = cleanOldName.toLowerCase();
    const existingMeta =
      (editingBrandId ? brandMetaById.get(editingBrandId) : undefined) ||
      brandMetaByLower.get(targetLower);
    const savedImageUrl = existingMeta?.imageUrl || null;

    if (cleanNewName === cleanOldName && nextImageUrl === savedImageUrl) {
      pendingBrandUploadedUrlsRef.current = [];
      setBrandModalMode(null);
      setRenameBrandTarget(null);
      setEditingBrandId(null);
      setNewBrandName('');
      setEditingBrandImageUrl(null);
      setBrandImageError(null);
      return;
    }

    if (onUpdateBrand) {
      setIsSavingBrandEdit(true);
      setBrandImageError(null);
      try {
        const effectiveBrandId =
          existingMeta?.id && !existingMeta.id.startsWith('brand_name_') ? existingMeta.id : null;
        const res = await onUpdateBrand({
          brandId: effectiveBrandId,
          oldName: cleanOldName,
          newName: cleanNewName,
          imageUrl: nextImageUrl,
        });
        if (res && res.success === false) {
          setBrandImageError(res.error || 'No se pudo actualizar la marca.');
          return;
        }
        const leftoverUrls = pendingBrandUploadedUrlsRef.current.filter(
          (url) => url && url !== nextImageUrl
        );
        pendingBrandUploadedUrlsRef.current = [];
        for (const url of leftoverUrls) {
          void deleteImageFromR2(url);
        }
        setBrandModalMode(null);
        setRenameBrandTarget(null);
        setEditingBrandId(null);
        setNewBrandName('');
        setEditingBrandImageUrl(null);
        setBrandImageError(null);
        notifyAction('Marca actualizada', 'success');
      } finally {
        setIsSavingBrandEdit(false);
      }
    }
  };

  const handleConfirmDeleteBrand = async () => {
    if (!brandToDelete || isDeletingBrand || !onDeleteBrand) return;
    const target = brandToDelete;
    setIsDeletingBrand(true);
    try {
      const res = await onDeleteBrand({
        brandId: target.id && !target.id.startsWith('brand_name_') ? target.id : null,
        name: target.name,
      });
      if (res && res.success === false) {
        notifyAction(res.error || 'No se pudo eliminar la marca.', 'error');
        return;
      }
      setBrandToDelete(null);
      notifyAction('Marca eliminada', 'success');
    } finally {
      setIsDeletingBrand(false);
    }
  };

  // Escapa una celda para CSV compatible con Excel (UTF-8 BOM)
  const escapeCsvCell = (value: unknown): string => {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  // Helper numérico tolerante con formatos de Excel (ej: "15,50", "1,250.50", "S/ 45.00")
  const parseCsvNumber = (raw: string | undefined): number | null => {
    if (raw === undefined || raw === null) return null;
    const cleaned = String(raw).replace(/[^\d.,-]/g, '').trim();
    if (!cleaned) return null;
    const hasComma = cleaned.includes(',');
    const hasDot = cleaned.includes('.');
    let normalized = cleaned;
    if (hasComma && hasDot) {
      if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
        normalized = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        normalized = cleaned.replace(/,/g, '');
      }
    } else if (hasComma) {
      const parts = cleaned.split(',');
      if (parts.length === 2 && parts[1].length <= 2) {
        normalized = `${parts[0]}.${parts[1]}`;
      } else {
        normalized = cleaned.replace(/,/g, '');
      }
    }
    const num = Number(normalized);
    return Number.isFinite(num) ? num : null;
  };

  // Parser RFC-4180 con soporte de comillas escapadas (""), saltos de línea dentro de celdas y separador "," o ";"
  const parseCSVRows = (rawText: string): string[][] => {
    const text = (rawText || '').replace(/^\uFEFF/, '');
    if (!text.trim()) return [];

    // Detectar delimitador predominante en la primera línea fuera de comillas (Excel ES/LatAm suele usar ";")
    let commaCount = 0;
    let semiCount = 0;
    let inHeaderQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        inHeaderQuotes = !inHeaderQuotes;
      } else if (!inHeaderQuotes && (ch === '\n' || ch === '\r')) {
        break;
      } else if (!inHeaderQuotes) {
        if (ch === ',') commaCount++;
        else if (ch === ';') semiCount++;
      }
    }
    const delimiter = semiCount > commaCount ? ';' : ',';

    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          currentRow.push(currentField.trim());
          currentField = '';
        } else if (ch === '\r') {
          if (text[i + 1] === '\n') i++;
          currentRow.push(currentField.trim());
          if (currentRow.some((cell) => cell.length > 0)) rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else if (ch === '\n') {
          currentRow.push(currentField.trim());
          if (currentRow.some((cell) => cell.length > 0)) rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else {
          currentField += ch;
        }
      }
    }

    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }

    return rows;
  };

  const triggerCsvDownload = (filename: string, headers: string[], rows: unknown[][]) => {
    const csvContent = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // 1. Descargar planilla Excel (.xlsx) con diseño, colores, bordes y listas desplegables
  const handleDownloadProductsPlanilla = async () => {
    setPlanillaError(null);
    if (products.length === 0) {
      setPlanillaError('Aún no tienes productos en tu catálogo para descargar y editar en planilla. Usa "Carga inicial" para importar productos nuevos.');
      return;
    }
    if (isDownloadingPlanilla) return;
    setIsDownloadingPlanilla(true);
    try {
      const blob = await generateProductsPlanillaXlsx(products, effectiveSlug);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `planilla_edicion_productos_${new Date().toISOString().slice(0, 10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error al generar planilla Excel:', err);
      setPlanillaError('No se pudo generar el archivo Excel. Inténtalo nuevamente.');
    } finally {
      setIsDownloadingPlanilla(false);
    }
  };

  // 2. Cargar planilla editada (.xlsx o .csv) y detectar cambios contra productos existentes
  const handlePlanillaFileSelect = async (file: File) => {
    if (!canManageCatalog || !file) return;

    setPlanillaError(null);
    setPlanillaSummary(null);
    setPendingPlanillaProducts(null);
    setSelectedPlanillaFileName(file.name);

    try {
      const lowerName = file.name.toLowerCase();
      const isExcel =
        lowerName.endsWith('.xlsx') ||
        lowerName.endsWith('.xlsm') ||
        file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      let parsed: string[][] = [];
      if (isExcel) {
        const buffer = await file.arrayBuffer();
        parsed = await parseProductsPlanillaXlsx(buffer);
      } else {
        const text = await file.text();
        if (!text) {
          setPlanillaError('El archivo seleccionado está vacío.');
          return;
        }
        parsed = parseCSVRows(text);
      }

      if (parsed.length < 2) {
        setPlanillaError('El archivo no contiene filas de productos para actualizar.');
        return;
      }

      const headers = parsed[0].map((h) => h.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      const idIdx = headers.findIndex((h) => h === 'id');
      const nameIdx = headers.findIndex((h) => h === 'nombre' || h === 'name' || h === 'titulo' || h.includes('nombre'));
      const catIdx = headers.findIndex((h) => h.includes('cat'));
      const priceIdx = headers.findIndex((h) => h === 'precio' || h === 'price');
      const prevPriceIdx = headers.findIndex((h) => h.includes('anterior') || h.includes('prev'));
      const stockIdx = headers.findIndex((h) => h.includes('stock') && !h.includes('gestionar'));
      const manageStockIdx = headers.findIndex((h) => h.includes('gestionar'));
      const availIdx = headers.findIndex((h) => h.includes('disponib') || h.includes('status') || h === 'estado');

      if (idIdx === -1 && nameIdx === -1) {
        setPlanillaError('No se encontró la columna "ID" ni "Nombre" en el archivo. Descarga la planilla actual e inténtalo de nuevo.');
        return;
      }

      const updatedProducts = [...products];
      let matchedCount = 0;
      let changedCount = 0;
      let unmatchedCount = 0;

      for (let i = 1; i < parsed.length; i++) {
        const row = parsed[i];
        const rowId = idIdx !== -1 ? (row[idIdx] || '').trim() : '';
        const rowName = nameIdx !== -1 ? (row[nameIdx] || '').trim() : '';

        let pIdx = -1;
        if (rowId) {
          pIdx = updatedProducts.findIndex((p) => p.id === rowId);
        }
        if (pIdx === -1 && !rowId && rowName) {
          pIdx = updatedProducts.findIndex((p) => p.name.toLowerCase() === rowName.toLowerCase());
        }

        if (pIdx === -1) {
          if (rowId || rowName) unmatchedCount++;
          continue;
        }

        matchedCount++;
        const current = updatedProducts[pIdx];
        const updated: Product = { ...current };

        if (nameIdx !== -1 && rowName) {
          updated.name = rowName;
        }
        if (catIdx !== -1 && row[catIdx]?.trim()) {
          updated.category = row[catIdx].trim();
        }
        if (priceIdx !== -1 && row[priceIdx] !== undefined && row[priceIdx].trim() !== '') {
          const num = parseCsvNumber(row[priceIdx]);
          if (num !== null && num >= 0) updated.price = num;
        }
        if (prevPriceIdx !== -1) {
          const rawPrev = (row[prevPriceIdx] || '').trim();
          if (!rawPrev) {
            updated.previousPrice = undefined;
            if (updated.productType === 'Promocional:') {
              updated.productType = 'Disponible:';
            }
          } else {
            const num = parseCsvNumber(rawPrev);
            if (num !== null && num > 0) {
              updated.previousPrice = num;
              if (updated.productType !== 'A consultar:') {
                updated.productType = 'Promocional:';
              }
            }
          }
        }
        if (manageStockIdx !== -1 && row[manageStockIdx] !== undefined && row[manageStockIdx].trim() !== '') {
          const val = row[manageStockIdx].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          updated.manageStock = val === 'si' || val === 'true' || val === '1' || val === 'yes' || val.includes('con stock');
        }
        if (stockIdx !== -1) {
          const rawStk = (row[stockIdx] || '').trim();
          if (rawStk !== '') {
            const parsedStk = parseCsvNumber(rawStk);
            if (parsedStk !== null && parsedStk >= 0) {
              updated.stockQuantity = Math.trunc(parsedStk);
            }
          }
        }
        if (updated.manageStock) {
          const qty = updated.stockQuantity ?? 0;
          updated.stockQuantity = qty;
          updated.hasStock = qty > 0;
        } else {
          updated.hasStock = false;
          updated.stockQuantity = undefined;
        }
        if (availIdx !== -1 && row[availIdx] !== undefined && row[availIdx].trim() !== '') {
          const val = row[availIdx].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          updated.isAvailable = !val.includes('no') && !val.includes('sin') && !val.includes('oculto') && val !== 'false' && val !== '0';
        }

        const hasChanged =
          updated.name !== current.name ||
          (updated.category || 'General') !== (current.category || 'General') ||
          Number(updated.price) !== Number(current.price) ||
          (updated.previousPrice ?? null) !== (current.previousPrice ?? null) ||
          updated.productType !== current.productType ||
          Boolean(updated.manageStock) !== Boolean(current.manageStock) ||
          (updated.stockQuantity ?? null) !== (current.stockQuantity ?? null) ||
          Boolean(updated.hasStock) !== Boolean(current.hasStock) ||
          Boolean(updated.isAvailable) !== Boolean(current.isAvailable);

        if (hasChanged) {
          changedCount++;
        }
        updatedProducts[pIdx] = updated;
      }

      setPlanillaSummary({ matched: matchedCount, changed: changedCount, unmatched: unmatchedCount });
      if (matchedCount === 0) {
        setPlanillaError('Ninguna fila coincidió con tus productos actuales. Asegúrate de usar la planilla descargada desde este panel y no modificar la columna ID.');
        return;
      }
      setPendingPlanillaProducts(updatedProducts);
    } catch (err) {
      console.error('Error al procesar planilla:', err);
      setPlanillaError('Error al leer el archivo Excel/CSV. Verifica que sea un archivo .xlsx o .csv válido e inténtalo de nuevo.');
    }
  };

  const handleConfirmPlanillaChanges = async () => {
    if (!canManageCatalog || !pendingPlanillaProducts || !onUpdateProducts || isSavingPlanilla) {
      setShowPlanillaModal(false);
      return;
    }
    setIsSavingPlanilla(true);
    setPlanillaError(null);
    try {
      const res = await Promise.resolve(onUpdateProducts(pendingPlanillaProducts));
      ensureMutationResult(res, 'No se pudieron guardar los cambios en el servidor.');
      const changedCount = planillaSummary?.changed ?? 0;
      notifyAction(
        changedCount > 0
          ? `¡${changedCount} producto(s) actualizados desde la planilla!`
          : 'Planilla revisada (sin cambios pendientes).',
        'success'
      );
      setShowPlanillaModal(false);
      setPendingPlanillaProducts(null);
      setPlanillaSummary(null);
      setSelectedPlanillaFileName(null);
    } catch (err: any) {
      setPlanillaError(err?.message || 'No se pudieron guardar los cambios en el servidor.');
    } finally {
      setIsSavingPlanilla(false);
    }
  };

  // 3. Importar catálogo (exportación completa portable + plantilla de referencia + importación masiva)
  const CATALOG_EXPORT_HEADERS = [
    'Nombre',
    'Categoria',
    'Precio',
    'Precio anterior',
    'Descripcion',
    'Stock',
    'Gestionar stock',
    'Disponibilidad',
    'Tipo de producto',
    'Imagenes',
  ];

  const handleDownloadCatalogTemplate = () => {
    const sampleRows = [
      [
        'Camiseta Básica Algodón',
        'Ropa',
        '49.90',
        '65.00',
        'Camiseta 100% algodón peinado disponible en varias tallas.',
        '25',
        'Sí',
        'Disponible',
        'Promocional:',
        '',
      ],
      [
        'Taza Cerámica Personalizada',
        'Accesorios',
        '29.00',
        '',
        'Taza de cerámica de 11 oz apta para microondas.',
        '',
        'No',
        'Disponible',
        'Disponible:',
        '',
      ],
    ];
    triggerCsvDownload('plantilla_importar_catalogo.csv', CATALOG_EXPORT_HEADERS, sampleRows);
  };

  const handleExportCatalogCsv = () => {
    if (products.length === 0) return;
    const rows = products.map((p) => {
      const imgs = resolveProductEffectiveImages(p);
      return [
        p.name || '',
        p.category || 'General',
        p.price ?? 0,
        p.productType === 'Promocional:' && p.previousPrice != null ? p.previousPrice : '',
        p.description || '',
        p.manageStock ? (p.stockQuantity ?? 0) : '',
        p.manageStock ? 'Sí' : 'No',
        p.isAvailable !== false ? 'Disponible' : 'No disponible',
        p.productType || 'Disponible:',
        imgs.join('|'),
      ];
    });
    triggerCsvDownload(`catalogo_productos_${new Date().toISOString().slice(0, 10)}.csv`, CATALOG_EXPORT_HEADERS, rows);
  };

  const handleImportCatalogFile = (file: File) => {
    if (!canManageCatalog || isImportingCatalog) return;
    setImportCatalogError(null);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) {
          setImportCatalogError('El archivo seleccionado está vacío.');
          return;
        }
        const parsed = parseCSVRows(text);
        if (parsed.length < 2) {
          setImportCatalogError('El archivo no contiene filas de productos para importar.');
          return;
        }

        const headers = parsed[0].map((h) => h.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
        const nameIdx = headers.findIndex((h) => h.includes('nombre') || h.includes('name') || h.includes('title') || h.includes('titulo'));
        const descIdx = headers.findIndex((h) => h.includes('desc'));
        const priceIdx = headers.findIndex((h) => h === 'precio' || h === 'price');
        const prevPriceIdx = headers.findIndex((h) => h.includes('anterior') || h.includes('prev'));
        const catIdx = headers.findIndex((h) => h.includes('cat'));
        const stockIdx = headers.findIndex((h) => h.includes('stock') && !h.includes('gestionar'));
        const manageStockIdx = headers.findIndex((h) => h.includes('gestionar'));
        const availIdx = headers.findIndex((h) => h.includes('disponib') || h.includes('status') || h === 'estado');
        const typeIdx = headers.findIndex((h) => h.includes('tipo') || h.includes('type'));
        const imgIdx = headers.findIndex((h) => h.includes('imagen') || h.includes('image') || h.includes('foto'));

        if (nameIdx === -1) {
          setImportCatalogError('El archivo CSV debe incluir una columna "Nombre". Descarga la plantilla de referencia para ver el formato.');
          return;
        }

        let newProds: Product[] = [];
        const newCategories = new Set<string>();
        const existingLowerCats = new Set(categories.map((c) => c.trim().toLowerCase()));
        const baseSort = products.reduce((max, p) => Math.max(max, p.sortOrder ?? -1), -1) + 1;

        for (let i = 1; i < parsed.length; i++) {
          const row = parsed[i];
          const name = (row[nameIdx] || '').trim();
          if (!name) continue;

          const parsedPrice = priceIdx !== -1 ? parseCsvNumber(row[priceIdx]) : 0;
          const price = parsedPrice !== null && parsedPrice >= 0 ? parsedPrice : 0;
          const parsedPrevPrice = prevPriceIdx !== -1 ? parseCsvNumber(row[prevPriceIdx]) : null;
          const desc = descIdx !== -1 ? (row[descIdx] || '').trim() : '';
          const category = catIdx !== -1 && row[catIdx]?.trim() ? row[catIdx].trim() : 'General';

          const rawManage = manageStockIdx !== -1 ? (row[manageStockIdx] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '';
          const rawStock = stockIdx !== -1 ? parseCsvNumber(row[stockIdx]) : null;
          const manageStock =
            manageStockIdx !== -1 && rawManage
              ? rawManage === 'si' || rawManage === 'true' || rawManage === '1' || rawManage === 'yes'
              : rawStock !== null && rawStock > 0;
          const stockQuantity = manageStock ? Math.max(0, Math.trunc(rawStock ?? 0)) : undefined;
          const hasStock = manageStock ? (stockQuantity ?? 0) > 0 : false;

          const rawAvail = availIdx !== -1 ? (row[availIdx] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '';
          const isAvailable = rawAvail
            ? !rawAvail.includes('no') && !rawAvail.includes('sin') && !rawAvail.includes('oculto') && rawAvail !== 'false' && rawAvail !== '0'
            : true;

          const rawType = typeIdx !== -1 ? (row[typeIdx] || '').toLowerCase() : '';
          let productType: Product['productType'] = 'Disponible:';
          if (rawType.includes('consultar')) {
            productType = 'A consultar:';
          } else if (rawType.includes('promo') || (parsedPrevPrice !== null && parsedPrevPrice > 0)) {
            productType = 'Promocional:';
          }

          const rawImgCell = imgIdx !== -1 ? (row[imgIdx] || '').trim() : '';
          const parsedImages = rawImgCell
            ? rawImgCell
                .split(/[|,]/)
                .map((s) => s.trim())
                .filter((u) => /^https?:\/\//i.test(u))
            : [];

          if (category && !existingLowerCats.has(category.toLowerCase())) {
            existingLowerCats.add(category.toLowerCase());
            newCategories.add(category);
          }

          const prod: Product = {
            id: `prod_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            name,
            description: desc,
            price,
            previousPrice: productType === 'Promocional:' && parsedPrevPrice !== null && parsedPrevPrice > 0 ? parsedPrevPrice : undefined,
            productType,
            category: category || 'General',
            stockQuantity,
            manageStock,
            isAvailable,
            hasStock,
            imageUrl: parsedImages[0] || '',
            images: parsedImages,
            isFeatured: false,
            badges: [],
            variants: [],
            sortOrder: baseSort + newProds.length,
          };

          newProds.push(prod);
        }

        if (newProds.length === 0) {
          setImportCatalogError('No se encontraron productos válidos en el archivo CSV.');
          return;
        }

        // Validar límite de productos del plan antes de importar
        let partialWarning = '';
        if (effectiveProductLimit !== null) {
          const remainingSlots = Math.max(0, effectiveProductLimit - products.length);
          if (remainingSlots <= 0) {
            setShowImportCatalogModal(false);
            setShowLimitModal(true);
            return;
          }
          if (newProds.length > remainingSlots) {
            partialWarning = ` (se importaron los primeros ${remainingSlots} por el límite de tu ${planDisplayName})`;
            newProds = newProds.slice(0, remainingSlots);
          }
        }

        setIsImportingCatalog(true);
        newCategories.forEach((cat) => {
          if (onAddCategory) onAddCategory(cat);
        });

        if (onUpdateProducts) {
          const res = await Promise.resolve(onUpdateProducts([...products, ...newProds]));
          ensureMutationResult(res, 'No se pudo guardar la importación en el catálogo.');
        } else {
          for (const np of newProds) {
            const res = await Promise.resolve(onAddProduct(np));
            ensureMutationResult(res, 'No se pudo importar uno de los productos.');
          }
        }

        setShowImportCatalogModal(false);
        setImportCatalogError(null);
        notifyAction(`¡${newProds.length} productos importados y guardados en tu catálogo${partialWarning}!`, 'success');
      } catch (err: any) {
        console.error('Error importando catálogo CSV:', err);
        setImportCatalogError(err?.message || 'Error al importar el archivo CSV de catálogo.');
      } finally {
        setIsImportingCatalog(false);
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  // 4. Dimensions CSV download & upload
  const handleDownloadDimensionsReference = () => {
    const headers = ['ID', 'Nombre', 'Peso_kg', 'Profundidad_cm', 'Alto_cm', 'Ancho_cm'];
    const rows = products.length > 0
      ? products.map((p) => [
          p.id,
          p.name || '',
          p.weight || '',
          p.depth || '',
          p.height || '',
          p.width || ''
        ])
      : [
          ['prod_1', 'Producto Ejemplo', '1.5', '20', '30', '15']
        ];
    triggerCsvDownload(`dimensiones_productos_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleDimensionsFileSelect = (file: File) => {
    if (!canManageCatalog || !file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) return;
        const parsed = parseCSVRows(text);
        if (parsed.length < 2) return;

        const headers = parsed[0].map((h) => h.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        const idIdx = headers.findIndex((h) => h === 'id');
        const nameIdx = headers.findIndex((h) => h.includes('nombre') || h.includes('name'));
        const weightIdx = headers.findIndex((h) => h.includes('peso') || h.includes('weight'));
        const depthIdx = headers.findIndex((h) => h.includes('prof') || h.includes('depth') || h.includes('largo'));
        const heightIdx = headers.findIndex((h) => h.includes('alto') || h.includes('height'));
        const widthIdx = headers.findIndex((h) => h.includes('ancho') || h.includes('width'));

        const updated = [...products];
        let count = 0;

        for (let i = 1; i < parsed.length; i++) {
          const row = parsed[i];
          const rowId = idIdx !== -1 ? row[idIdx]?.trim() : '';
          const rowName = nameIdx !== -1 ? row[nameIdx]?.trim() : '';

          const pIdx = updated.findIndex((p) => 
            (rowId && p.id === rowId) || 
            (!rowId && rowName && p.name.toLowerCase() === rowName.toLowerCase())
          );

          if (pIdx !== -1) {
            const current = updated[pIdx];
            updated[pIdx] = {
              ...current,
              weight: weightIdx !== -1 && row[weightIdx] ? row[weightIdx] : current.weight,
              depth: depthIdx !== -1 && row[depthIdx] ? row[depthIdx] : current.depth,
              height: heightIdx !== -1 && row[heightIdx] ? row[heightIdx] : current.height,
              width: widthIdx !== -1 && row[widthIdx] ? row[widthIdx] : current.width,
            };
            count++;
          }
        }

        if (onUpdateProducts) {
          const res = await Promise.resolve(onUpdateProducts(updated));
          ensureMutationResult(res, 'No se pudieron guardar las dimensiones en el servidor.');
          setShowDimensionsModal(false);
          notifyAction(`¡Dimensiones de ${count} productos actualizadas en la base de datos!`, 'success');
        }
      } catch (err: any) {
        console.error('Error al procesar dimensiones CSV:', err);
        notifyAction(err?.message || 'Error al leer el archivo de dimensiones.', 'error');
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  const renderStatusPopoverBody = (prod: Product) => (
    <>
      {statusPopoverMode === 'list' ? (
        (
          [
            { key: 'Disponible:', label: 'Disponible', dot: 'bg-emerald-500' },
            { key: 'Promocional:', label: 'Promocional', dot: 'bg-amber-500' },
            { key: 'A consultar:', label: 'A consultar', dot: 'bg-sky-500' },
            { key: 'Sin stock:', label: 'Sin stock', dot: 'bg-rose-500' },
            { key: 'Oculto:', label: 'Oculto', dot: 'bg-slate-400' },
          ] as const
        ).map((opt) => {
          const currentKey = getProductStatusInfo(prod).key;
          const active = currentKey === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => {
                if (opt.key === 'Promocional:') {
                  openPromoPriceConfigurator(prod);
                } else {
                  handleQuickStatusChange(prod, opt.key);
                }
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm cursor-pointer transition-colors ${
                active
                  ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                  : 'text-slate-700 hover:bg-slate-50 font-medium'
              }`}
            >
              <span className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
                <span>{opt.label}</span>
              </span>
              {active && <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e]" />}
            </button>
          );
        })
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveQuickPromo(prod);
          }}
          className="p-2.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setStatusPopoverMode('list');
                setPromoError(null);
              }}
              className="text-xs font-semibold text-[#1b4d3e] hover:text-[#153e32] px-1.5"
            >
              <IoChevronBackOutline className="w-3.5 h-3.5" />
              <span>Estados</span>
            </Button>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Precio promocional
            </span>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 truncate">{prod.name}</span>
            <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
              {Number(promoOriginalPrice) > 0 && (
                <span className="text-xs text-slate-400 line-through">
                  S/ {formatPriceNumber(promoOriginalPrice)}
                </span>
              )}
              <span className="text-sm font-bold text-[#1b4d3e]">
                {promoSalePrice.trim() !== '' && Number.isFinite(Number(promoSalePrice))
                  ? `S/ ${formatPriceNumber(promoSalePrice)}`
                  : 'S/ --'}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="space-y-1">
              <Label className="text-xs md:text-[0.6875rem] font-semibold text-slate-600">
                Precio original (tachado)
              </Label>
              <div className="relative">
                <span className="text-xs font-medium text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  S/
                </span>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  value={promoOriginalPrice}
                  onChange={(e) => {
                    setPromoOriginalPrice(e.target.value);
                    if (promoError) setPromoError(null);
                  }}
                  placeholder="Ej: 45.00"
                  className="pl-8 tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs md:text-[0.6875rem] font-semibold text-slate-600">
                Precio promocional (nuevo)
              </Label>
              <div className="relative">
                <span className="text-xs font-medium text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  S/
                </span>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  autoFocus
                  value={promoSalePrice}
                  onChange={(e) => {
                    setPromoSalePrice(e.target.value);
                    if (promoError) setPromoError(null);
                  }}
                  placeholder="Ej: 35.00"
                  className="pl-8 tabular-nums"
                />
              </div>
            </div>
          </div>

          {promoError && (
            <p className="text-xs md:text-[0.6875rem] font-medium text-rose-600 leading-snug">{promoError}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isSavingPromo}
              onClick={() => {
                setStatusPopoverKey(null);
                setStatusPopoverMode('list');
                setPromoError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" size="xs" disabled={isSavingPromo} className="bg-[#1b4d3e] hover:bg-[#153e32]">
              {isSavingPromo ? 'Guardando...' : 'Aplicar promoción'}
            </Button>
          </div>
        </form>
      )}
    </>
  );

  const renderStatusPopoverBodyRef = useRef(renderStatusPopoverBody);
  renderStatusPopoverBodyRef.current = renderStatusPopoverBody;
  const desktopPageProductsRef = useRef<Product[]>([]);

  const productColumns = useMemo<LidiniSortableColumnDef<Product>[]>(
    () => [
      ...(canManageCatalog
        ? [
            {
              id: 'select',
              enableSorting: false,
              header: () => {
                const selectable = desktopPageProductsRef.current.filter((p) => !p.isArchived);
                const allSelected =
                  selectable.length > 0 && selectable.every((p) => selectedIds.has(p.id));
                return (
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={() => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (allSelected) {
                          selectable.forEach((p) => next.delete(p.id));
                        } else {
                          selectable.forEach((p) => next.add(p.id));
                        }
                        return next;
                      });
                    }}
                    aria-label="Seleccionar todos los productos de la página"
                  />
                );
              },
              cell: ({ row }) => {
                const prod = row.original;
                return (
                  <Checkbox
                    checked={selectedIds.has(prod.id)}
                    onCheckedChange={() => toggleSelectProduct(prod)}
                    aria-label={`Seleccionar ${prod.name}`}
                  />
                );
              },
            } as LidiniSortableColumnDef<Product>,
          ]
        : []),
      {
        id: 'product',
        accessorFn: (row) => (row.name || '').toLowerCase(),
        header: 'Producto',
        cell: ({ row }) => {
          const prod = row.original;
          const isArchived = Boolean(prod.isArchived);
          const variantCount = Array.isArray(prod.variants) ? prod.variants.length : 0;
          return (
            <div className="flex items-center gap-3 min-w-0">
              <div
                onClick={() => openEditProduct(prod)}
                className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center overflow-hidden relative shrink-0 cursor-pointer"
              >
                {resolveProductCoverImage(prod) ? (
                  <img
                    src={resolveProductCoverImage(prod) || undefined}
                    alt={prod.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <IoCubeOutline className="w-4 h-4 text-slate-400" />
                )}
                {isArchived && (
                  <div
                    className="absolute inset-0 bg-black/35 flex items-center justify-center text-amber-300"
                    title="Archivado"
                  >
                    <IoLockClosedOutline className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => openEditProduct(prod)}
                    className={`text-sm font-bold text-left truncate cursor-pointer hover:text-[#164e43] transition-colors ${
                      isArchived ? 'text-slate-500' : 'text-slate-900'
                    }`}
                  >
                    {prod.name}
                  </button>
                  {prod.isFeatured && (
                    <IoStar
                      className="w-3.5 h-3.5 text-amber-500 shrink-0"
                      title="Producto destacado"
                    />
                  )}
                  {isArchived && (
                    canManageBilling && onOpenPlanModal ? (
                      <button
                        type="button"
                        onClick={() => onOpenPlanModal()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs md:text-[0.6875rem] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer shrink-0"
                      >
                        <IoLockClosedOutline className="w-3 h-3" />
                        <span>Mejorar Plan</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs md:text-[0.6875rem] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                        <IoLockClosedOutline className="w-3 h-3" />
                        <span>Archivado</span>
                      </span>
                    )
                  )}
                </div>
                {(variantCount > 0 || prod.sku) && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                    {variantCount > 0 && (
                      <button
                        type="button"
                        onClick={() => openProductVariants(prod)}
                        className="font-medium text-[#164e43] hover:underline cursor-pointer truncate"
                        title="Administrar variantes"
                      >
                        {variantCount} grupo{variantCount > 1 ? 's' : ''} de variantes
                      </button>
                    )}
                    {variantCount > 0 && prod.sku && <span aria-hidden="true">·</span>}
                    {prod.sku && <span className="truncate">SKU: {prod.sku}</span>}
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: 'category',
        accessorFn: (row) => (row.category || '').toLowerCase(),
        header: 'Categorías',
        cell: ({ row }) => {
          const prod = row.original;
          const allCats = getProductAllCategoryNames(prod);
          const primary = prod.category?.trim() || '-';
          const extraCount = Math.max(0, allCats.length - 1);
          return (
            <div className="flex items-center gap-1.5 min-w-0" title={allCats.join(', ')}>
              <span className="text-xs font-medium text-slate-700 truncate">{primary}</span>
              {extraCount > 0 && (
                <Badge
                  variant="outline"
                  size="xs"
                  className="bg-slate-50 text-slate-600 tabular-nums shrink-0"
                >
                  +{extraCount}
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: 'price',
        accessorFn: (row) => (row.productType === 'A consultar:' ? -1 : Number(row.price || 0)),
        header: 'Precio',
        cell: ({ row }) => {
          const prod = row.original;
          const isArchived = Boolean(prod.isArchived);
          if (prod.productType === 'A consultar:') {
            return <span className="text-xs font-semibold text-sky-700">A consultar</span>;
          }
          return (
            <div className="flex flex-col">
              <span
                className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                  isArchived ? 'text-slate-400 line-through' : 'text-slate-900'
                }`}
              >
                S/ {formatPriceNumber(prod.price)}
              </span>
              {prod.productType === 'Promocional:' &&
                typeof prod.previousPrice === 'number' &&
                prod.previousPrice > prod.price && (
                  <span className="text-xs md:text-[0.6875rem] text-slate-400 line-through tabular-nums whitespace-nowrap">
                    S/ {formatPriceNumber(prod.previousPrice)}
                  </span>
                )}
            </div>
          );
        },
      },
      ...(moduleMayoristas
        ? [
            {
              id: 'wholesale',
              accessorFn: (row: Product) => {
                const tiers = Array.isArray(row.wholesaleTiers) ? row.wholesaleTiers : [];
                if (tiers.length > 0) {
                  const base = Number(row.price || 0);
                  return Math.min(
                    ...tiers.map((t) =>
                      t.discountType === 'percent' && t.discountPercent != null
                        ? Math.max(0, base * (1 - Number(t.discountPercent) / 100))
                        : Number(t.unitPrice || 0)
                    )
                  );
                }
                if ((row.wholesaleMinQuantity ?? 1) > 1 || (row.wholesaleStepQuantity ?? 1) > 1) {
                  return Number(row.price || 0);
                }
                return Number.MAX_SAFE_INTEGER;
              },
              header: 'Mayorista',
              cell: ({ row }: { row: { original: Product } }) => {
                const prod = row.original;
                const tiers = Array.isArray(prod.wholesaleTiers)
                  ? [...prod.wholesaleTiers].sort((a, b) => a.minQuantity - b.minQuantity)
                  : [];
                const minQty = Math.max(1, prod.wholesaleMinQuantity ?? 1);
                const stepQty = Math.max(1, prod.wholesaleStepQuantity ?? 1);
                const hasConfig = tiers.length > 0 || minQty > 1 || stepQty > 1;
                if (!hasConfig) {
                  if (!canManageCatalog) {
                    return <span className="text-xs text-slate-400">—</span>;
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => openWholesaleModal(prod)}
                      className="text-xs font-medium text-slate-400 hover:text-[#164e43] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      + Configurar
                    </button>
                  );
                }
                const fixedTiers = tiers.filter((t) => t.discountType !== 'percent');
                const percentTiers = tiers.filter(
                  (t) => t.discountType === 'percent' && t.discountPercent != null
                );
                const lowestFixedPrice =
                  fixedTiers.length > 0
                    ? Math.min(...fixedTiers.map((t) => Number(t.unitPrice || 0)))
                    : null;
                const maxPercent =
                  percentTiers.length > 0
                    ? Math.max(...percentTiers.map((t) => Number(t.discountPercent || 0)))
                    : null;
                const headline =
                  lowestFixedPrice !== null
                    ? `Desde ${currencySymbol} ${formatPriceNumber(lowestFixedPrice)}`
                    : maxPercent !== null
                      ? `Hasta -${maxPercent}%`
                      : minQty > 1
                        ? `Mín. ${minQty} uds`
                        : `De ${stepQty} en ${stepQty}`;
                const metaParts = [
                  minQty > 1 && tiers.length > 0 ? `Mín. ${minQty} uds` : '',
                  stepQty > 1 && (tiers.length > 0 || minQty > 1)
                    ? `De ${stepQty} en ${stepQty}`
                    : '',
                  tiers.length > 0
                    ? `${tiers.length} tramo${tiers.length > 1 ? 's' : ''}`
                    : 'Sin tramos de precio',
                ].filter(Boolean);
                if (!canManageCatalog) {
                  return (
                    <div className="flex flex-col text-left">
                      <span
                        className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                          lowestFixedPrice === null && maxPercent !== null
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {headline}
                      </span>
                      {metaParts.length > 0 && (
                        <span className="text-xs md:text-[0.6875rem] text-slate-500 tabular-nums whitespace-nowrap">
                          {metaParts.join(' · ')}
                        </span>
                      )}
                    </div>
                  );
                }
                return (
                  <button
                    type="button"
                    onClick={() => openWholesaleModal(prod)}
                    className="flex flex-col text-left group cursor-pointer"
                  >
                    <span
                      className={`text-xs font-semibold group-hover:text-[#164e43] tabular-nums whitespace-nowrap ${
                        lowestFixedPrice === null && maxPercent !== null
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {headline}
                    </span>
                    {metaParts.length > 0 && (
                      <span className="text-xs md:text-[0.6875rem] text-slate-500 tabular-nums whitespace-nowrap">
                        {metaParts.join(' · ')}
                      </span>
                    )}
                  </button>
                );
              },
            } as LidiniSortableColumnDef<Product>,
          ]
        : []),
      {
        id: 'stock',
        accessorFn: (row) => getEffectiveStockRank(row),
        header: 'Stock',
        cell: ({ row }) => {
          const prod = row.original;
          const statusInfo = getProductStatusInfo(prod);
          const stockText =
            statusInfo.key === 'Sin stock:'
              ? 'Sin stock'
              : prod.manageStock
                ? (prod.stockQuantity ?? 0) > 0
                  ? `${prod.stockQuantity} uds`
                  : 'Sin stock'
                : 'Ilimitado';
          return (
            <span className="text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
              {stockText}
            </span>
          );
        },
      },
      {
        id: 'status',
        accessorFn: (row) => getProductStatusInfo(row).label.toLowerCase(),
        header: 'Estado',
        cell: ({ row }) => {
          const prod = row.original;
          const isArchived = Boolean(prod.isArchived);
          const statusInfo = getProductStatusInfo(prod);
          const desktopPopoverKey = `d-${prod.id}`;
          if (!canManageCatalog) {
            return (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap ${statusInfo.pillClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                <span>{statusInfo.label}</span>
              </span>
            );
          }
          return (
            <Popover
              open={statusPopoverKey === desktopPopoverKey}
              onOpenChange={(open) => {
                if (!open) {
                  setStatusPopoverKey(null);
                  setStatusPopoverMode('list');
                  setPromoError(null);
                  return;
                }
                if (isArchived) {
                  setLockedArchivedProduct(prod);
                  return;
                }
                setStatusPopoverMode('list');
                setPromoError(null);
                setStatusPopoverKey(desktopPopoverKey);
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${statusInfo.pillClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                  <span>{statusInfo.label}</span>
                  <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className={`${
                  statusPopoverMode === 'promo' ? 'w-80' : 'w-44'
                } rounded-2xl p-1.5 z-[135]`}
              >
                {renderStatusPopoverBodyRef.current(prod)}
              </PopoverContent>
            </Popover>
          );
        },
      },
      {
        id: 'actions',
        enableSorting: false,
        header: () => <span className="ml-auto">Acciones</span>,
        cell: ({ row }) => {
          const prod = row.original;
          const isArchived = Boolean(prod.isArchived);
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => openEditProduct(prod)}
                className="h-10 md:h-7 text-sm md:text-xs font-semibold text-[#164e43] hover:text-[#123e35] px-1.5"
              >
                {canManageCatalog ? 'Editar' : 'Ver'}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Más opciones para ${prod.name}`}
                    className="size-10 md:size-7 text-slate-500 hover:text-slate-800"
                  >
                    <MoreDotsIcon className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-2xl p-1.5 z-[135]">
                  <DropdownMenuItem
                    onSelect={() => openProductVariants(prod)}
                    className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                  >
                    <IoLayersOutline className="w-4 h-4 text-slate-400" />
                    <span>{canManageCatalog ? 'Variantes' : 'Ver variantes'}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => handleCopyProductLink(prod.id)}
                    className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                  >
                    <IoLinkOutline className="w-4 h-4 text-slate-400" />
                    <span>Copiar enlace</span>
                  </DropdownMenuItem>
                  {canManageCatalog && (
                    <>
                      <DropdownMenuItem
                        onSelect={() => handleDuplicateProduct(prod)}
                        className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                      >
                        <IoCopyOutline className="w-4 h-4 text-slate-400" />
                        <span>Duplicar</span>
                      </DropdownMenuItem>
                      {moduleMayoristas && (
                        <DropdownMenuItem
                          onSelect={() => openWholesaleModal(prod)}
                          className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                        >
                          <IoPricetagOutline className="w-4 h-4 text-slate-400" />
                          <span>Precios al por mayor</span>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator className="my-1" />
                      <DropdownMenuItem
                        onSelect={() => {
                          if (prod.isArchived) {
                            setLockedArchivedProduct(prod);
                            return;
                          }
                          setProductToDelete(prod);
                        }}
                        className="rounded-xl px-3 py-2 text-sm font-medium text-rose-600 focus:text-rose-600 focus:bg-rose-50 cursor-pointer"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                        <span>Eliminar</span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [selectedIds, statusPopoverKey, statusPopoverMode, onOpenPlanModal, moduleMayoristas, currencySymbol, canManageCatalog, canManageBilling]
  );

  const productsTable = useTable({
    features: lidiniSortableTableFeatures,
    data: filteredAndSortedProducts,
    columns: productColumns,
    getRowId: (row) => row.id,
    initialState: { sorting: [] },
  });

  const desktopTableRows = productsTable
    .getRowModel()
    .rows.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);
  desktopPageProductsRef.current = desktopTableRows.map((r) => r.original);

  const desktopProductsScrollRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualizeDesktopProducts =
    !isDrawerOpen && !isVariantsPageOpen && desktopTableRows.length > 20;
  const desktopProductsVirtualizer = useVirtualizer({
    count: shouldVirtualizeDesktopProducts ? desktopTableRows.length : 0,
    getScrollElement: () => desktopProductsScrollRef.current,
    estimateSize: () => 56,
    overscan: 8,
    getItemKey: (idx) => desktopTableRows[idx]?.id ?? idx,
  });
  const desktopProductVirtualItems = shouldVirtualizeDesktopProducts
    ? desktopProductsVirtualizer.getVirtualItems()
    : [];
  const desktopProductsPaddingTop =
    shouldVirtualizeDesktopProducts && desktopProductVirtualItems.length > 0
      ? desktopProductVirtualItems[0].start
      : 0;
  const desktopProductsPaddingBottom =
    shouldVirtualizeDesktopProducts && desktopProductVirtualItems.length > 0
      ? Math.max(
          0,
          desktopProductsVirtualizer.getTotalSize() -
            desktopProductVirtualItems[desktopProductVirtualItems.length - 1].end
        )
      : 0;
  const visibleDesktopProductRows = shouldVirtualizeDesktopProducts
    ? desktopProductVirtualItems.length > 0
      ? desktopProductVirtualItems
      : desktopTableRows.slice(0, 20).map((r, index) => ({
          index,
          key: r.id,
          start: index * 56,
          end: (index + 1) * 56,
          size: 56,
          lane: 0,
        }))
    : null;

  const stockModalScrollRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualizeStockModal = showStockModal && filteredStockProducts.length > 25;
  const stockProductsVirtualizer = useVirtualizer({
    count: shouldVirtualizeStockModal ? filteredStockProducts.length : 0,
    getScrollElement: () => stockModalScrollRef.current,
    estimateSize: () => 155,
    gap: 8,
    overscan: 5,
    getItemKey: (idx) => filteredStockProducts[idx]?.id ?? idx,
  });
  const stockProductVirtualItems = shouldVirtualizeStockModal
    ? stockProductsVirtualizer.getVirtualItems()
    : [];

  useEffect(() => {
    if (!shouldVirtualizeStockModal) return;
    const raf = window.requestAnimationFrame(() => stockProductsVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [shouldVirtualizeStockModal, stockProductsVirtualizer, stockEditItems]);

  const editCategoriesScrollRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualizeEditCategories =
    showEditCategoriesModal && filteredEditCategoryRows.length > 25;
  const editCategoriesVirtualizer = useVirtualizer({
    count: shouldVirtualizeEditCategories ? filteredEditCategoryRows.length : 0,
    getScrollElement: () => editCategoriesScrollRef.current,
    estimateSize: () => 68,
    gap: 8,
    overscan: 6,
    getItemKey: (idx) => filteredEditCategoryRows[idx]?.item.id ?? idx,
  });
  const editCategoriesVirtualItems = shouldVirtualizeEditCategories
    ? editCategoriesVirtualizer.getVirtualItems()
    : [];

  useEffect(() => {
    if (!shouldVirtualizeEditCategories) return;
    const raf = window.requestAnimationFrame(() => editCategoriesVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [shouldVirtualizeEditCategories, editCategoriesVirtualizer]);

  const filteredWholesaleProducts = useMemo(
    () =>
      products.filter(
        (p) => !wholesaleTableSearch.trim() || matchesProductSearch(p, wholesaleTableSearch)
      ),
    [products, wholesaleTableSearch]
  );
  const wholesaleTableScrollRef = useRef<HTMLDivElement | null>(null);
  const wholesaleTableVirtualizer = useVirtualizer({
    count: showWholesaleTableModal ? filteredWholesaleProducts.length : 0,
    getScrollElement: () => wholesaleTableScrollRef.current,
    estimateSize: () => 56,
    overscan: 8,
    getItemKey: (idx) => filteredWholesaleProducts[idx]?.id ?? idx,
  });
  const wholesaleVirtualItems = showWholesaleTableModal
    ? wholesaleTableVirtualizer.getVirtualItems()
    : [];
  const wholesalePaddingTop =
    wholesaleVirtualItems.length > 0 ? wholesaleVirtualItems[0].start : 0;
  const wholesalePaddingBottom =
    wholesaleVirtualItems.length > 0
      ? Math.max(
          0,
          wholesaleTableVirtualizer.getTotalSize() -
            wholesaleVirtualItems[wholesaleVirtualItems.length - 1].end
        )
      : 0;

  useEffect(() => {
    if (!showWholesaleTableModal) return;
    const raf = window.requestAnimationFrame(() => wholesaleTableVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [showWholesaleTableModal, wholesaleTableVirtualizer]);

  const mobileProductsListRef = useRef<HTMLDivElement | null>(null);
  const [mobileProductsOffsetTop, setMobileProductsOffsetTop] = useState(0);
  const shouldVirtualizeMobileProducts =
    !isDrawerOpen && !isVariantsPageOpen && filteredAndSortedProducts.length > 25;
  const mobileProductsVirtualizer = useWindowVirtualizer({
    count: shouldVirtualizeMobileProducts ? filteredAndSortedProducts.length : 0,
    estimateSize: () => 114,
    overscan: 6,
    scrollMargin: mobileProductsOffsetTop,
  });
  const mobileProductVirtualItems = shouldVirtualizeMobileProducts
    ? mobileProductsVirtualizer.getVirtualItems()
    : [];

  useEffect(() => {
    if (!shouldVirtualizeMobileProducts) return;
    const el = mobileProductsListRef.current;
    if (el) {
      setMobileProductsOffsetTop(el.offsetTop);
    }
  }, [shouldVirtualizeMobileProducts, filteredAndSortedProducts.length, sortBy]);

  return (
    <div
      className={
        isDrawerOpen || isVariantsPageOpen
          ? 'w-full flex-1 min-h-0 min-w-0 flex flex-col md:px-4 md:py-1.5 overflow-hidden'
          : 'w-full flex-1 min-h-0 min-w-0 flex flex-col px-3 sm:px-4 pt-0 md:pt-1.5 pb-1.5 md:pb-2 md:overflow-hidden'
      }
    >
      {!isDrawerOpen && !isVariantsPageOpen && (
        <>
          {/* Header & Controls (pinned on mobile from search bar upwards, fixed above scroll area on desktop) */}
          <div className="sticky top-0 z-30 md:static bg-background md:bg-transparent -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0 pt-1.5 pb-1.5 md:pt-0 md:pb-0 border-b border-slate-200/70 md:border-b-0 mb-1.5 md:mb-2 space-y-1.5 md:space-y-2 shrink-0">
            {/* Mobile Header */}
            {mobileSelectionMode && canManageCatalog ? (
              <div className="flex md:hidden items-center justify-between gap-2 py-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setMobileSelectionMode(false);
                      setSelectedIds(new Set());
                    }}
                    aria-label="Salir de selección"
                    className="w-11 h-11 rounded-full select-none active:scale-[0.98]"
                  >
                    <IoCloseOutline className="w-5 h-5 text-slate-700" />
                  </Button>
                  <span className="text-sm font-bold text-slate-900 tabular-nums truncate">
                    {selectedIds.size} Seleccionados
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (selectedIds.size > 0) {
                      setSelectedIds(new Set());
                    } else {
                      toggleSelectAllMobile();
                    }
                  }}
                  className="h-11 px-3.5 rounded-xl text-xs font-semibold select-none active:scale-[0.98] shrink-0"
                >
                  {selectedIds.size > 0 ? 'Limpiar selección' : 'Seleccionar todos'}
                </Button>
              </div>
            ) : (
              <div className="flex md:hidden items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900">Productos</h1>
                  <Badge variant="secondary" appearance="light" size="sm" className="bg-[#ecfdf5] text-[#164e43] border-transparent tabular-nums">
                    {products.length}
                  </Badge>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={() => setShowMobileActionsSheet(true)}
                    aria-label="Más acciones"
                    title="Más acciones"
                    className="bg-white text-slate-700"
                  >
                    <MoreDotsIcon className="w-4 h-4" />
                  </Button>
                  {canManageCatalog && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={openNewProduct}
                      className={isLimitReached ? 'bg-amber-700 hover:bg-amber-800 text-white' : 'bg-[#1b4d3e] hover:bg-[#153e32] text-white'}
                    >
                      <BoldPlusIcon className="w-3.5 h-3.5 text-white shrink-0" />
                      <span>Nuevo</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Desktop Header */}
            <div className="hidden md:flex items-start justify-between gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl font-bold tracking-tight text-slate-900">Productos</h1>
                  <Badge variant="secondary" appearance="light" size="sm" className="bg-[#ecfdf5] text-[#164e43] border-transparent tabular-nums">
                    {products.length}
                  </Badge>
                  {!canManageCatalog && (
                    <Badge variant="outline" size="xs" className="border-amber-200 bg-amber-50 text-amber-800">
                      Solo lectura · Rol Usuario
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-2 shrink-0 pt-0.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setShowHelpModal(true)}
                  aria-label="Guía rápida de productos"
                  title="Guía rápida"
                  className="bg-white text-slate-600"
                >
                  <IoHelpCircleOutline className="w-5 h-5" />
                </Button>

                <Button
                  type="button"
                  onClick={() => setShowCatalogLinkModal(true)}
                  className="bg-slate-900 hover:bg-slate-800 text-white whitespace-nowrap shadow-2xs"
                >
                  <IoStorefrontOutline className="w-4 h-4 shrink-0" />
                  <span>Ver mi catálogo</span>
                </Button>

                {canManageCatalog && (
                  <>
                    {/* Overflow (...) menu */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Más acciones"
                          title="Más acciones"
                          className="bg-white text-slate-700 shadow-2xs"
                        >
                          <MoreDotsIcon className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5 z-[130]">
                        <DropdownMenuLabel className="px-3 py-1.5 text-xs md:text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
                          Importar y edición masiva
                        </DropdownMenuLabel>
                        <DropdownMenuItem onSelect={() => setShowImportCatalogModal(true)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                          <TrayUploadIcon className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Importar desde CSV</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setShowPlanillaModal(true)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                          <IoDocumentTextOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Editar por planilla (Excel)</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={handleOpenPriceModal} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                          <IoPencilOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Editar precios</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={handleOpenStockModal} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                          <IoCubeOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Editar stocks</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setShowDimensionsModal(true)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                          <SquarePenIcon className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Carga de dimensiones</span>
                        </DropdownMenuItem>
                        {moduleMayoristas && (
                          <DropdownMenuItem
                            onSelect={() => {
                              setWholesaleTableSearch('');
                              setShowWholesaleTableModal(true);
                            }}
                            className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                          >
                            <IoTableRowsOutline className="w-4 h-4 text-slate-400 shrink-0" />
                            <span>Tabla mayorista</span>
                          </DropdownMenuItem>
                        )}

                        <DropdownMenuSeparator className="my-1" />
                        <DropdownMenuLabel className="px-3 py-1 text-xs md:text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
                          Catálogo
                        </DropdownMenuLabel>
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditCategoriesSearch('');
                            setShowEditCategoriesModal(true);
                          }}
                          className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                        >
                          <SquarePenIcon className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Editar categorías</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditBrandsSearch('');
                            setShowEditBrandsModal(true);
                          }}
                          className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                        >
                          <IoPricetagOutline className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Editar marcas</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={handleSortAlphabetically} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                          <SortDescendingIcon className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Ordenar alfabéticamente</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {/* Primary CTA */}
                    <Button
                      type="button"
                      onClick={openNewProduct}
                      className={`whitespace-nowrap shadow-2xs ${
                        isLimitReached ? 'bg-amber-700 hover:bg-amber-800 text-white' : 'bg-[#1b4d3e] hover:bg-[#153e32] text-white'
                      }`}
                      title={isLimitReached ? 'Límite de productos alcanzado' : 'Nuevo producto'}
                    >
                      <BoldPlusIcon className="w-3.5 h-3.5 text-white shrink-0" />
                      <span>Nuevo producto</span>
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Search + Sort + Filter Controls Row */}
            <div className="flex items-center gap-2">
              <InputGroup className="flex-1 min-w-0 h-11 md:h-[2.375rem] rounded-xl bg-white border-slate-200 has-[[data-slot=input-group-control]:focus-visible]:border-[#1b4d3e] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1b4d3e]/15 shadow-none">
                <InputGroupAddon align="inline-start" className="text-slate-400">
                  <IoSearchOutline className="w-4 h-4" />
                </InputGroupAddon>
                <InputGroupInput
                  type="text"
                  placeholder="Buscar producto"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchTerm) setSearchTerm('');
                  }}
                />
                {searchTerm && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setSearchTerm('')}
                      aria-label="Limpiar búsqueda"
                      title="Limpiar búsqueda"
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <IoCloseOutline className="w-4 h-4" />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>

              {/* Sort Trigger DropdownMenu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="Ordenar productos"
                    title={`Ordenar: ${sortLabels[sortBy]}`}
                    className="h-11 md:h-[2.375rem] px-3 md:px-3.5 rounded-xl shrink-0 bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                  >
                    <IoSwapVerticalOutline className="w-4 h-4 md:hidden text-slate-600" />
                    <span className="hidden md:inline text-slate-500 font-normal">Ordenar:</span>
                    <span className="hidden md:inline text-slate-900 font-medium">{sortLabels[sortBy]}</span>
                    <IoChevronDownOutline className="hidden md:inline w-3.5 h-3.5 text-slate-400" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5 z-[130]">
                  {(
                    [
                      'recent',
                      'oldest',
                      'price_asc',
                      'price_desc',
                      'name_asc',
                      'name_desc',
                      'stock_asc',
                      'stock_desc',
                    ] as SortOption[]
                  ).map((option) => (
                    <DropdownMenuItem
                      key={option}
                      onSelect={() => setSortBy(option)}
                      className={`rounded-xl px-3 py-2 text-sm cursor-pointer ${
                        sortBy === option
                          ? 'bg-[#ecfdf5] text-[#164e43] font-semibold focus:bg-[#ecfdf5] focus:text-[#164e43]'
                          : 'text-slate-700 font-medium'
                      }`}
                    >
                      <span className="w-4 h-4 flex items-center justify-center shrink-0">
                        {sortBy === option && <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e]" />}
                      </span>
                      <span>{sortLabels[option]}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Filter Toggle Trigger Button */}
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowFiltersRow((v) => !v)}
                aria-label="Filtrar productos"
                title="Filtrar productos"
                className={`h-11 md:h-[2.375rem] px-3 md:px-3.5 rounded-xl shrink-0 ${
                  showFiltersRow || activeFiltersCount > 0
                    ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43] hover:bg-[#ecfdf5]'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <IoFunnelOutline className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Filtrar</span>
                {activeFiltersCount > 0 && (
                  <Badge size="xs" className="min-w-[1.125rem] h-[1.125rem] px-1 rounded-full bg-[#1b4d3e] text-white text-xs md:text-[0.6875rem] font-bold tabular-nums border-transparent">
                    {activeFiltersCount}
                  </Badge>
                )}
                {showFiltersRow ? (
                  <IoChevronUpOutline className="hidden md:inline w-3.5 h-3.5 opacity-70" />
                ) : (
                  <IoChevronDownOutline className="hidden md:inline w-3.5 h-3.5 opacity-70" />
                )}
              </Button>
            </div>

            {/* Collapsible Filter Chips Row with Popovers */}
            {showFiltersRow && (
              <div className="flex items-center flex-wrap gap-2 pt-0.5 animate-fade-in">
                {/* Categorías chip */}
                <Popover
                  open={activeFilterMenu === 'categories'}
                  onOpenChange={(open) => setActiveFilterMenu(open ? 'categories' : null)}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`rounded-full px-3.5 md:px-3 h-10 md:h-8 text-sm font-medium ${
                        selectedFilterCategories.length > 0
                          ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43] hover:bg-[#ecfdf5]'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span>
                        {selectedFilterCategories.length > 0
                          ? `Categorías (${selectedFilterCategories.length})`
                          : 'Categorías'}
                      </span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 rounded-2xl p-3 space-y-2 z-[130]">
                    {allFilterableCategories.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2 text-center">No hay categorías creadas aún</p>
                    ) : (
                      <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                        {allFilterableCategories.map(({ name: cat, depth }) => {
                          const checked = selectedFilterCategories.some(
                            (c) => c.toLowerCase() === cat.toLowerCase()
                          );
                          return (
                            <label
                              key={cat}
                              style={depth > 0 ? { paddingLeft: `${8 + Math.min(depth, 3) * 14}px` } : undefined}
                              className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700"
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() => {
                                  const nextList = checked
                                    ? selectedFilterCategories.filter((c) => c.toLowerCase() !== cat.toLowerCase())
                                    : [...selectedFilterCategories, cat];
                                  setSelectedFilterCategories(nextList);
                                  if (nextList.length === 1) {
                                    setSelectedCategoryFilter(nextList[0]);
                                    onCategoryFilterChange?.(nextList[0]);
                                  } else {
                                    setSelectedCategoryFilter('Categorías');
                                    onCategoryFilterChange?.(null);
                                  }
                                }}
                              />
                              {depth > 0 && (
                                <span className="text-slate-400 text-xs shrink-0">↳</span>
                              )}
                              <span className="truncate">{cat}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setSelectedFilterCategories([]);
                          setSelectedCategoryFilter('Categorías');
                          onCategoryFilterChange?.(null);
                        }}
                        className="text-slate-500 hover:text-slate-800 px-1.5"
                      >
                        Limpiar filtros
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setActiveFilterMenu(null)}
                        className="font-semibold text-[#1b4d3e] hover:text-[#153e32] px-1.5"
                      >
                        Listo
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Precio chip */}
                <Popover
                  open={activeFilterMenu === 'price'}
                  onOpenChange={(open) => setActiveFilterMenu(open ? 'price' : null)}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`rounded-full px-3.5 md:px-3 h-10 md:h-8 text-sm font-medium ${
                        minPriceFilter.trim() !== '' || maxPriceFilter.trim() !== ''
                          ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43] hover:bg-[#ecfdf5]'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span>Precio</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 rounded-2xl p-3.5 space-y-3 z-[130]">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-xs md:text-[0.6875rem] font-semibold text-slate-500">Mínimo (S/)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={minPriceFilter}
                          onChange={(e) => setMinPriceFilter(e.target.value)}
                          className="h-10 md:h-8 px-2.5 text-base md:text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs md:text-[0.6875rem] font-semibold text-slate-500">Máximo (S/)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Sin límite"
                          value={maxPriceFilter}
                          onChange={(e) => setMaxPriceFilter(e.target.value)}
                          className="h-10 md:h-8 px-2.5 text-base md:text-sm"
                        />
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setMinPriceFilter('');
                          setMaxPriceFilter('');
                        }}
                        className="text-slate-500 hover:text-slate-800 px-1.5"
                      >
                        Limpiar filtros
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setActiveFilterMenu(null)}
                        className="font-semibold text-[#1b4d3e] hover:text-[#153e32] px-1.5"
                      >
                        Listo
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Stock chip */}
                <Popover
                  open={activeFilterMenu === 'stock'}
                  onOpenChange={(open) => setActiveFilterMenu(open ? 'stock' : null)}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`rounded-full px-3.5 md:px-3 h-10 md:h-8 text-sm font-medium ${
                        stockFilter !== 'all'
                          ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43] hover:bg-[#ecfdf5]'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span>
                        {stockFilter === 'unlimited'
                          ? 'Stock: Ilimitado'
                          : stockFilter === 'in_stock'
                            ? 'Stock: Con cantidad'
                            : stockFilter === 'out_of_stock'
                              ? 'Stock: Sin stock'
                              : 'Stock'}
                      </span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 rounded-2xl p-3 space-y-1.5 z-[130]">
                    {(
                      [
                        { id: 'all', label: 'Todos los stocks' },
                        { id: 'unlimited', label: 'Ilimitado' },
                        { id: 'in_stock', label: 'Con cantidad disponible (> 0)' },
                        { id: 'out_of_stock', label: 'Sin stock (0)' },
                      ] as { id: StockFilter; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setStockFilter(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm text-left cursor-pointer transition-colors ${
                          stockFilter === item.id
                            ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{item.label}</span>
                        {stockFilter === item.id && <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e]" />}
                      </button>
                    ))}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setStockFilter('all')}
                        className="text-slate-500 hover:text-slate-800 px-1.5"
                      >
                        Limpiar filtros
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setActiveFilterMenu(null)}
                        className="font-semibold text-[#1b4d3e] hover:text-[#153e32] px-1.5"
                      >
                        Listo
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Disponibilidad chip */}
                <Popover
                  open={activeFilterMenu === 'availability'}
                  onOpenChange={(open) => setActiveFilterMenu(open ? 'availability' : null)}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`rounded-full px-3.5 md:px-3 h-10 md:h-8 text-sm font-medium ${
                        availabilityFilter !== 'all'
                          ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43] hover:bg-[#ecfdf5]'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span>
                        {availabilityFilter === 'all'
                          ? 'Disponibilidad'
                          : `Estado: ${availabilityFilter.replace(':', '')}`}
                      </span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 rounded-2xl p-3 space-y-1.5 z-[130]">
                    {(
                      [
                        { id: 'all', label: 'Todos los estados' },
                        { id: 'Disponible:', label: 'Disponible' },
                        { id: 'Promocional:', label: 'Promocional' },
                        { id: 'A consultar:', label: 'A consultar' },
                        { id: 'Sin stock:', label: 'Sin stock' },
                        { id: 'Oculto:', label: 'Oculto' },
                      ] as { id: AvailabilityFilter; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAvailabilityFilter(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm text-left cursor-pointer transition-colors ${
                          availabilityFilter === item.id
                            ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{item.label}</span>
                        {availabilityFilter === item.id && (
                          <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e]" />
                        )}
                      </button>
                    ))}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setAvailabilityFilter('all')}
                        className="text-slate-500 hover:text-slate-800 px-1.5"
                      >
                        Limpiar filtros
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setActiveFilterMenu(null)}
                        className="font-semibold text-[#1b4d3e] hover:text-[#153e32] px-1.5"
                      >
                        Listo
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Más chip */}
                <Popover
                  open={activeFilterMenu === 'more'}
                  onOpenChange={(open) => setActiveFilterMenu(open ? 'more' : null)}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`rounded-full px-3.5 md:px-3 h-10 md:h-8 text-sm font-medium ${
                        onlyWithVariants || onlyFeatured || onlyWithCodes || (moduleMayoristas && onlyWholesale)
                          ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43] hover:bg-[#ecfdf5]'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span>Más</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 rounded-2xl p-3 space-y-1.5 z-[130]">
                    <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                      <Checkbox
                        checked={onlyWithVariants}
                        onCheckedChange={(checked) => setOnlyWithVariants(Boolean(checked))}
                      />
                      <span>Con variantes</span>
                    </label>
                    <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                      <Checkbox
                        checked={onlyFeatured}
                        onCheckedChange={(checked) => setOnlyFeatured(Boolean(checked))}
                      />
                      <span>Productos destacados</span>
                    </label>
                    <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                      <Checkbox
                        checked={onlyWithCodes}
                        onCheckedChange={(checked) => setOnlyWithCodes(Boolean(checked))}
                      />
                      <span>Con SKU o código de barras</span>
                    </label>
                    {moduleMayoristas && (
                      <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                        <Checkbox
                          checked={onlyWholesale}
                          onCheckedChange={(checked) => setOnlyWholesale(Boolean(checked))}
                        />
                        <span>Con precios al por mayor</span>
                      </label>
                    )}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setOnlyWithVariants(false);
                          setOnlyFeatured(false);
                          setOnlyWithCodes(false);
                          setOnlyWholesale(false);
                        }}
                        className="text-slate-500 hover:text-slate-800 px-1.5"
                      >
                        Limpiar filtros
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setActiveFilterMenu(null)}
                        className="font-semibold text-[#1b4d3e] hover:text-[#153e32] px-1.5"
                      >
                        Listo
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {activeFiltersCount > 0 && (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={clearAllFilters}
                    className="text-xs font-semibold text-[#1b4d3e]"
                  >
                    Limpiar filtros
                  </Button>
                )}
              </div>
            )}

          </div>

          {/* Mobile Public Catalog Banner Card (scrolls with list, hidden during selection mode) */}
          {!mobileSelectionMode && (
            <Card className="flex md:hidden flex-row items-center justify-between gap-2 rounded-2xl bg-white border-slate-200/90 px-3 py-2 mb-2 shrink-0 shadow-none">
              <div className="flex items-center gap-2 min-w-0">
                <IoStorefrontOutline className="w-4 h-4 text-[#1b4d3e] shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                  Catálogo publicado
                </span>
              </div>
              <Button
                type="button"
                size="xs"
                onClick={() => setShowCatalogLinkModal(true)}
                className="bg-slate-900 hover:bg-slate-800 text-white shrink-0 h-11 md:h-7 px-3.5 md:px-2.5 text-sm md:text-xs"
              >
                <IoStorefrontOutline className="w-3.5 h-3.5" />
                <span>Mi catálogo</span>
              </Button>
            </Card>
          )}

          {/* Main Product Listing or Empty State */}
          {products.length === 0 && !catalogReady ? (
            <ProductsTableSkeleton />
          ) : products.length === 0 ? (
            <Empty className="max-w-xl mx-auto my-6 bg-white border border-solid border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-none">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="size-16 rounded-2xl bg-white border border-slate-200 shadow-xs">
                  <IoCubeOutline className="size-8 text-[#1b4d3e]" />
                </EmptyMedia>
                <EmptyTitle className="text-base font-bold text-slate-900">
                  {canManageCatalog ? 'Publica tu primer producto' : 'Aún no hay productos'}
                </EmptyTitle>
                <EmptyDescription className="text-xs sm:text-sm text-slate-600">
                  {canManageCatalog
                    ? 'para comenzar a vender desde tu catálogo y recibir pedidos.'
                    : 'Un administrador o propietario puede agregar productos al catálogo.'}
                </EmptyDescription>
              </EmptyHeader>
              {canManageCatalog && (
                <EmptyContent className="flex-row justify-center gap-2.5">
                  <Button
                    type="button"
                    onClick={openNewProduct}
                    className="bg-[#1b4d3e] hover:bg-[#153e32] text-white text-xs sm:text-sm font-semibold rounded-xl"
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Nuevo producto</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowImportCatalogModal(true)}
                    className="bg-white border-slate-200 text-slate-700 text-xs sm:text-sm font-medium rounded-xl"
                  >
                    <TrayUploadIcon className="w-4 h-4" />
                    <span>Importar CSV</span>
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : filteredAndSortedProducts.length === 0 ? (
            <Empty className="my-4 py-7 px-4 bg-white border border-solid border-slate-200 rounded-2xl">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IoSearchOutline className="size-5 text-slate-400" />
                </EmptyMedia>
                <EmptyTitle className="text-sm font-semibold text-slate-700">
                  No se encontraron productos
                </EmptyTitle>
                <EmptyDescription className="text-xs text-slate-500">
                  Prueba ajustando la búsqueda o limpiando los filtros aplicados.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchTerm('');
                    clearAllFilters();
                  }}
                  className="bg-[#ecfdf5] text-[#164e43] hover:bg-emerald-100"
                >
                  Limpiar filtros
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-2 md:gap-3 md:overflow-hidden">
              {/* Desktop Bulk Selection Action Bar */}
              {canManageCatalog && selectedIds.size > 0 && (
                <div className="hidden md:flex shrink-0 items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-rose-50/60 px-3 py-1.5 text-slate-700 animate-fade-in">
                  <span className="text-xs sm:text-sm font-medium text-slate-700 truncate">
                    <strong className="font-semibold text-slate-900">{selectedIds.size}</strong> seleccionado(s)
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-slate-600 hover:text-slate-900"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="xs"
                      disabled={isBulkProcessing}
                      onClick={() => setShowBulkDeleteModal(true)}
                    >
                      <IoTrashOutline className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* DESKTOP TABLE (scrolls inside while header, filters, and pagination stay fixed) */}
              <div className="hidden md:flex md:flex-col md:flex-1 md:min-h-0 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div ref={desktopProductsScrollRef} className="flex-1 min-h-0 overflow-auto">
                  <Table noWrapper>
                    <TableHeader className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                      {productsTable.getHeaderGroups().map((headerGroup) => (
                        <TableRow
                          key={headerGroup.id}
                          className="border-b border-slate-200 bg-slate-50 hover:bg-slate-50 text-xs font-semibold text-slate-500"
                        >
                          {headerGroup.headers.map((header) => {
                            const id = header.column.id;
                            const canSort = header.column.getCanSort();
                            const sorted = header.column.getIsSorted();
                            const thClass =
                              id === 'select'
                                ? 'py-2 pl-3.5 pr-1.5 w-9 normal-case tracking-normal font-semibold whitespace-nowrap'
                                : id === 'actions'
                                  ? 'py-2 pl-2.5 pr-3.5 bg-slate-100 text-right w-32 normal-case tracking-normal font-semibold whitespace-nowrap'
                                  : 'py-2 px-2.5 normal-case tracking-normal font-semibold whitespace-nowrap';
                            return (
                              <TableHead key={header.id} className={thClass}>
                                {header.isPlaceholder ? null : canSort ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      header.column.getToggleSortingHandler()?.(e);
                                      setCurrentPage(1);
                                    }}
                                    className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors cursor-pointer select-none"
                                  >
                                    {flexRender(header.column.columnDef.header, header.getContext())}
                                    {sorted === 'asc' ? (
                                      <ArrowUp className="w-3 h-3 text-[#164e43] shrink-0" />
                                    ) : sorted === 'desc' ? (
                                      <ArrowDown className="w-3 h-3 text-[#164e43] shrink-0" />
                                    ) : (
                                      <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />
                                    )}
                                  </button>
                                ) : (
                                  flexRender(header.column.columnDef.header, header.getContext())
                                )}
                              </TableHead>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableHeader>
                    <TableBody>
                      {desktopProductsPaddingTop > 0 && (
                        <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                          <TableCell
                            colSpan={productColumns.length}
                            style={{ height: `${desktopProductsPaddingTop}px`, padding: 0, border: 0 }}
                          />
                        </TableRow>
                      )}
                      {(visibleDesktopProductRows
                        ? visibleDesktopProductRows.map((vi) => ({
                            row: desktopTableRows[vi.index],
                            index: vi.index,
                          }))
                        : desktopTableRows.map((row, index) => ({ row, index }))
                      ).map(({ row, index }) => {
                        if (!row) return null;
                        const prod = row.original;
                        const isArchived = Boolean(prod.isArchived);
                        const isChecked = selectedIds.has(prod.id);
                        return (
                          <TableRow
                            key={row.id}
                            data-index={visibleDesktopProductRows ? index : undefined}
                            ref={
                              visibleDesktopProductRows && desktopProductVirtualItems.length > 0
                                ? desktopProductsVirtualizer.measureElement
                                : undefined
                            }
                            data-state={isChecked ? 'selected' : undefined}
                            className={
                              isArchived ? 'bg-amber-50/35 hover:bg-amber-50/60' : undefined
                            }
                          >
                            {row.getAllCells().map((cell) => {
                              const id = cell.column.id;
                              const tdClass =
                                id === 'select'
                                  ? 'py-2 pl-3.5 pr-1.5'
                                  : id === 'product'
                                    ? 'py-2 px-2.5 max-w-[18.75rem]'
                                    : id === 'category'
                                      ? 'py-2 px-2.5 max-w-[11.25rem] truncate'
                                      : id === 'price' || id === 'stock'
                                        ? 'py-2 px-2.5 whitespace-nowrap'
                                        : id === 'status'
                                          ? 'py-2 px-2.5 whitespace-nowrap relative'
                                          : id === 'actions'
                                            ? 'py-2 pl-2.5 pr-3.5 bg-slate-50/70 text-right whitespace-nowrap relative'
                                            : 'py-2 px-2.5';
                              return (
                                <TableCell key={cell.id} className={tdClass}>
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        );
                      })}
                      {desktopProductsPaddingBottom > 0 && (
                        <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                          <TableCell
                            colSpan={productColumns.length}
                            style={{ height: `${desktopProductsPaddingBottom}px`, padding: 0, border: 0 }}
                          />
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Desktop Pagination Footer (pinned at bottom) */}
                <div className="shrink-0 flex items-center justify-between gap-4 px-4 py-2 border-t border-slate-100 bg-white text-sm text-slate-600">
                  <div>
                    Total de <strong className="font-semibold text-slate-900">{filteredAndSortedProducts.length}</strong> productos
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Filas por página</span>
                    <Select
                      value={String(rowsPerPage)}
                      onValueChange={(val) => setRowsPerPage(Number(val))}
                    >
                      <SelectTrigger className="h-10 md:h-8 w-[4.5rem] rounded-lg border-slate-200 bg-white text-sm font-medium text-slate-800">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="z-[135]">
                        <SelectItem value="10">10</SelectItem>
                        <SelectItem value="25">25</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 tabular-nums">
                      Página {safePage} de {totalPages}
                    </span>
                    <Pagination className="mx-0 w-auto justify-end">
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            href="#prev"
                            onClick={(e) => {
                              e.preventDefault();
                              if (safePage > 1) setCurrentPage((p) => Math.max(1, p - 1));
                            }}
                            aria-disabled={safePage <= 1}
                            className={`h-10 md:h-7 text-xs ${safePage <= 1 ? 'pointer-events-none opacity-45' : ''}`}
                          />
                        </PaginationItem>
                        {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                          .filter((pageNum) => pageNum === 1 || pageNum === totalPages || Math.abs(pageNum - safePage) <= 1)
                          .map((pageNum, idx, arr) => {
                            const prev = arr[idx - 1];
                            const showEllipsis = prev !== undefined && pageNum - prev > 1;
                            return (
                              <React.Fragment key={pageNum}>
                                {showEllipsis && (
                                  <PaginationItem>
                                    <PaginationEllipsis className="size-10 md:size-7" />
                                  </PaginationItem>
                                )}
                                <PaginationItem>
                                  <PaginationLink
                                    href={`#page-${pageNum}`}
                                    isActive={pageNum === safePage}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      setCurrentPage(pageNum);
                                    }}
                                    className={`size-10 md:size-7 text-xs tabular-nums ${
                                      pageNum === safePage
                                        ? 'border-[#164e43]/30 bg-[#164e43]/10 text-[#164e43] font-bold hover:bg-[#164e43]/15'
                                        : ''
                                    }`}
                                  >
                                    {pageNum}
                                  </PaginationLink>
                                </PaginationItem>
                              </React.Fragment>
                            );
                          })}
                        <PaginationItem>
                          <PaginationNext
                            href="#next"
                            onClick={(e) => {
                              e.preventDefault();
                              if (safePage < totalPages) setCurrentPage((p) => Math.min(totalPages, p + 1));
                            }}
                            aria-disabled={safePage >= totalPages}
                            className={`h-10 md:h-7 text-xs ${safePage >= totalPages ? 'pointer-events-none opacity-45' : ''}`}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                </div>
              </div>

              {/* MOBILE PRODUCT CARDS (full natural page scroll with top bar) */}
              <div
                className={`md:hidden flex flex-col gap-2 ${
                  mobileSelectionMode && selectedIds.size > 0
                    ? 'pb-[max(5.5rem,calc(5rem+env(safe-area-inset-bottom)))]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                  {mobileSelectionMode && canManageCatalog ? (
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                      <Checkbox
                        checked={allMobileSelected}
                        onCheckedChange={toggleSelectAllMobile}
                      />
                      <span className="text-sm font-medium text-slate-800">Seleccionar todos</span>
                    </label>
                  ) : !canManageCatalog ? (
                    <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                      Solo lectura
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="text-xs text-slate-500 tabular-nums">
                    Total de <strong className="font-semibold text-slate-800">{filteredAndSortedProducts.length}</strong> productos
                  </span>
                </div>

                <div
                  ref={mobileProductsListRef}
                  className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden"
                >
                  {(() => {
                    const renderMobileProductCard = (
                      prod: Product,
                      virtualMeta?: {
                        index: number;
                        start: number;
                      }
                    ) => {
                      const isArchived = Boolean(prod.isArchived);
                      const variantCount = Array.isArray(prod.variants) ? prod.variants.length : 0;
                      const statusInfo = getProductStatusInfo(prod);
                      const isChecked = mobileSelectionMode && selectedIds.has(prod.id);
                      const stockText =
                        statusInfo.key === 'Sin stock:'
                          ? 'Sin stock'
                          : prod.manageStock
                            ? (prod.stockQuantity ?? 0) > 0
                              ? `${prod.stockQuantity} uds`
                              : 'Sin stock'
                            : 'Ilimitado';
                      const mobilePopoverKey = `m-${prod.id}`;

                      return (
                        <div
                          key={prod.id}
                          data-index={virtualMeta ? virtualMeta.index : undefined}
                          ref={virtualMeta ? mobileProductsVirtualizer.measureElement : undefined}
                          style={
                            virtualMeta
                              ? {
                                  position: 'absolute',
                                  top: 0,
                                  left: 0,
                                  width: '100%',
                                  transform: `translateY(${
                                    virtualMeta.start -
                                    mobileProductsVirtualizer.options.scrollMargin
                                  }px)`,
                                }
                              : undefined
                          }
                          onClick={() => {
                            if (mobileSelectionMode && canManageCatalog) {
                              toggleSelectProduct(prod);
                            }
                          }}
                          className={`p-2.5 flex items-start justify-between gap-2 transition-colors ${
                            mobileSelectionMode && canManageCatalog ? 'cursor-pointer select-none ' : ''
                          }${
                            virtualMeta && virtualMeta.index > 0
                              ? 'border-t border-slate-100 '
                              : ''
                          }${
                            isArchived
                              ? 'bg-amber-50/35'
                              : isChecked
                                ? 'bg-[#ecfdf5]/75'
                                : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            {canManageCatalog && mobileSelectionMode && (
                              <span
                                aria-hidden="true"
                                className={`mt-3 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                  isChecked
                                    ? 'bg-[#164e43] border-[#164e43] text-white'
                                    : 'bg-white border-slate-300'
                                }`}
                              >
                                {isChecked && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                              </span>
                            )}

                            <div
                              onClick={() => {
                                if (mobileSelectionMode && canManageCatalog) return;
                                openEditProduct(prod);
                              }}
                              className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden relative cursor-pointer mt-0.5"
                            >
                              {resolveProductCoverImage(prod) ? (
                                <img
                                  src={resolveProductCoverImage(prod) || undefined}
                                  alt={prod.name}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <IoCubeOutline className="w-5 h-5 text-slate-400" />
                              )}
                              {isArchived && (
                                <div className="absolute inset-0 bg-black/35 flex items-center justify-center text-amber-300">
                                  <IoLockClosedOutline className="w-4 h-4" />
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (mobileSelectionMode && canManageCatalog) return;
                                  openEditProduct(prod);
                                }}
                                className="text-sm font-semibold text-slate-900 text-left truncate block w-full cursor-pointer"
                              >
                                {prod.name}
                              </button>

                              <div className="flex items-center flex-wrap gap-2">
                                {canManageCatalog && !mobileSelectionMode ? (
                                  <Popover
                                    open={statusPopoverKey === mobilePopoverKey}
                                    onOpenChange={(open) => {
                                      if (!open) {
                                        setStatusPopoverKey(null);
                                        setStatusPopoverMode('list');
                                        setPromoError(null);
                                        return;
                                      }
                                      if (isArchived) {
                                        setLockedArchivedProduct(prod);
                                        return;
                                      }
                                      setStatusPopoverMode('list');
                                      setPromoError(null);
                                      setStatusPopoverKey(mobilePopoverKey);
                                    }}
                                  >
                                    <PopoverTrigger asChild>
                                      <button
                                        type="button"
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold cursor-pointer ${statusInfo.pillClass}`}
                                      >
                                        <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                                        <span>{statusInfo.label}</span>
                                        <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                                      </button>
                                    </PopoverTrigger>
                                    <PopoverContent
                                      align="start"
                                      className="w-44 rounded-2xl p-1.5 z-[135]"
                                    >
                                      {renderStatusPopoverBody(prod)}
                                    </PopoverContent>
                                  </Popover>
                                ) : (
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusInfo.pillClass}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                                    <span>{statusInfo.label}</span>
                                  </span>
                                )}

                                {prod.productType === 'A consultar:' ? (
                                  <span className="text-sm font-semibold text-sky-700">A consultar</span>
                                ) : (
                                  <div className="flex items-baseline gap-1.5 flex-wrap">
                                    <span className="text-sm font-semibold text-slate-900 tabular-nums">
                                      S/ {formatPriceNumber(prod.price)}
                                    </span>
                                    {prod.productType === 'Promocional:' &&
                                      typeof prod.previousPrice === 'number' &&
                                      prod.previousPrice > prod.price && (
                                        <span className="text-xs text-slate-400 line-through tabular-nums">
                                          S/ {formatPriceNumber(prod.previousPrice)}
                                        </span>
                                      )}
                                  </div>
                                )}
                              </div>

                              <p className="text-xs text-slate-500">
                                Stock: <span className="italic text-slate-700">{stockText}</span>
                                {prod.category?.trim() ? ` · ${prod.category}` : ''}
                                {Array.isArray(prod.categories) &&
                                prod.categories.filter(
                                  (c) =>
                                    c.trim().toLowerCase() !==
                                    (prod.category || '').trim().toLowerCase()
                                ).length > 0
                                  ? ` (+${
                                      prod.categories.filter(
                                        (c) =>
                                          c.trim().toLowerCase() !==
                                          (prod.category || '').trim().toLowerCase()
                                      ).length
                                    })`
                                  : ''}
                              </p>
                              {variantCount > 0 && (
                                <p className="text-xs text-slate-500">
                                  {!mobileSelectionMode ? (
                                    <button
                                      type="button"
                                      onClick={() => openProductVariants(prod)}
                                      className="font-medium text-[#164e43] hover:underline cursor-pointer"
                                    >
                                      {variantCount} grupo{variantCount > 1 ? 's' : ''} de variantes
                                    </button>
                                  ) : (
                                    <span className="font-medium text-[#164e43]">
                                      {variantCount} grupo{variantCount > 1 ? 's' : ''} de variantes
                                    </span>
                                  )}
                                </p>
                              )}
                              {moduleMayoristas && (() => {
                                const tiers = Array.isArray(prod.wholesaleTiers) ? prod.wholesaleTiers : [];
                                const minQty = Math.max(1, prod.wholesaleMinQuantity ?? 1);
                                const stepQty = Math.max(1, prod.wholesaleStepQuantity ?? 1);
                                const fixedTiers = tiers.filter((t) => t.discountType !== 'percent');
                                const percentTiers = tiers.filter(
                                  (t) => t.discountType === 'percent' && t.discountPercent != null
                                );
                                const lowest =
                                  fixedTiers.length > 0
                                    ? Math.min(...fixedTiers.map((t) => Number(t.unitPrice || 0)))
                                    : null;
                                const maxPct =
                                  percentTiers.length > 0
                                    ? Math.max(...percentTiers.map((t) => Number(t.discountPercent || 0)))
                                    : null;
                                const summaryParts = [
                                  minQty > 1 ? `Mín. ${minQty} uds` : '',
                                  stepQty > 1 ? `De ${stepQty} en ${stepQty}` : '',
                                  tiers.length > 0
                                    ? `${tiers.length} tramo${tiers.length > 1 ? 's' : ''}`
                                    : '',
                                  lowest !== null
                                    ? `Desde ${currencySymbol} ${formatPriceNumber(lowest)}`
                                    : maxPct !== null
                                      ? `Hasta -${maxPct}%`
                                      : '',
                                ].filter(Boolean);
                                if (!canManageCatalog && summaryParts.length === 0) {
                                  return null;
                                }
                                return (
                                  <p className="text-xs text-slate-500 tabular-nums">
                                    {summaryParts.length > 0 ? (
                                      <>
                                        <span>Mayorista: </span>
                                        {canManageCatalog && !mobileSelectionMode ? (
                                          <button
                                            type="button"
                                            onClick={() => openWholesaleModal(prod)}
                                            className="font-medium text-[#164e43] hover:underline cursor-pointer"
                                          >
                                            {summaryParts.join(' · ')}
                                          </button>
                                        ) : (
                                          <span className="font-medium text-[#164e43]">
                                            {summaryParts.join(' · ')}
                                          </span>
                                        )}
                                      </>
                                    ) : mobileSelectionMode ? null : (
                                      <button
                                        type="button"
                                        onClick={() => openWholesaleModal(prod)}
                                        className="font-medium text-slate-400 hover:text-[#164e43] cursor-pointer"
                                      >
                                        + Configurar precios mayoristas
                                      </button>
                                    )}
                                  </p>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Right Vertical Icon Stack: Edit/View, Duplicate, Delete (hidden during mobile selection mode) */}
                          {!mobileSelectionMode && (
                            <div className="flex flex-col items-center gap-1 shrink-0 text-slate-400">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => openEditProduct(prod)}
                                aria-label={canManageCatalog ? 'Editar producto' : 'Ver producto'}
                                className="hover:text-[#1b4d3e]"
                              >
                                {canManageCatalog ? (
                                  <IoPencilOutline className="w-4 h-4" />
                                ) : (
                                  <IoChevronForwardOutline className="w-4 h-4" />
                                )}
                              </Button>
                              {canManageCatalog && (
                                <>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => handleDuplicateProduct(prod)}
                                    aria-label="Duplicar producto"
                                    className="hover:text-slate-700"
                                  >
                                    <IoCopyOutline className="w-4 h-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => {
                                      if (isArchived) {
                                        setLockedArchivedProduct(prod);
                                        return;
                                      }
                                      setProductToDelete(prod);
                                    }}
                                    aria-label="Eliminar producto"
                                    className="hover:bg-rose-50 hover:text-rose-600"
                                  >
                                    <IoTrashOutline className="w-4 h-4" />
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    };

                    if (shouldVirtualizeMobileProducts && mobileProductVirtualItems.length > 0) {
                      return (
                        <div
                          style={{
                            height: `${mobileProductsVirtualizer.getTotalSize()}px`,
                            position: 'relative',
                            width: '100%',
                          }}
                        >
                          {mobileProductVirtualItems.map((vi) => {
                            const prod = filteredAndSortedProducts[vi.index];
                            if (!prod) return null;
                            return renderMobileProductCard(prod, {
                              index: vi.index,
                              start: vi.start,
                            });
                          })}
                        </div>
                      );
                    }

                    const fallbackList = shouldVirtualizeMobileProducts
                      ? filteredAndSortedProducts.slice(0, 25)
                      : filteredAndSortedProducts;

                    return (
                      <div className="divide-y divide-slate-100">
                        {fallbackList.map((prod) => renderMobileProductCard(prod))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

        </>
      )}

      {/* ========================================================
          MODAL 1: ACTUALIZACIÓN MASIVA DE PRECIOS
          ======================================================== */}
      <Dialog
        open={showPriceModal}
        onOpenChange={(open) => {
          setShowPriceModal(open);
          if (!open) setPriceModalError(null);
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-5 gap-3">
          <DialogHeader className="text-left pr-6">
            <DialogTitle className="text-base md:text-lg font-bold text-slate-900 leading-snug">
              Actualización masiva de precios
            </DialogTitle>
          </DialogHeader>

          {/* ¿Qué vas a hacer? */}
          <div className="space-y-1.5">
            <Label className="text-sm font-bold text-slate-800 block">
              ¿Qué vas a hacer? <span className="text-emerald-600">*</span>
            </Label>
            <RadioGroup
              value={priceAction}
              onValueChange={(val) => {
                setPriceModalError(null);
                setPriceAction(val as 'aumentar' | 'descontar');
              }}
              className="grid grid-cols-2 gap-2"
            >
              {(
                [
                  { value: 'aumentar', label: 'Aumentar' },
                  { value: 'descontar', label: 'Descontar' },
                ] as const
              ).map((opt) => {
                const active = priceAction === opt.value;
                return (
                  <Label
                    key={opt.value}
                    htmlFor={`price-action-${opt.value}`}
                    className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-sm flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
                      active
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                        : 'bg-slate-100 text-slate-600 border border-transparent'
                    }`}
                  >
                    <RadioGroupItem id={`price-action-${opt.value}`} value={opt.value} />
                    <span className="truncate">{opt.label}</span>
                  </Label>
                );
              })}
            </RadioGroup>
          </div>

          {/* ¿A cuántos productos? */}
          <div className="space-y-1.5">
            <Label className="text-sm font-bold text-slate-800 block">
              ¿A cuántos productos? <span className="text-emerald-600">*</span>
            </Label>
            <RadioGroup
              value={priceTarget}
              onValueChange={(val) => {
                setPriceModalError(null);
                setPriceTarget(val as 'todos' | 'categoria');
              }}
              className="grid grid-cols-2 gap-2"
            >
              {(
                [
                  { value: 'todos', label: 'Productos' },
                  { value: 'categoria', label: 'Categoría' },
                ] as const
              ).map((opt) => {
                const active = priceTarget === opt.value;
                return (
                  <Label
                    key={opt.value}
                    htmlFor={`price-target-${opt.value}`}
                    className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-sm flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
                      active
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                        : 'bg-slate-100 text-slate-600 border border-transparent'
                    }`}
                  >
                    <RadioGroupItem id={`price-target-${opt.value}`} value={opt.value} />
                    <span className="truncate">{opt.label}</span>
                  </Label>
                );
              })}
            </RadioGroup>
          </div>

          {/* Product Selector if 'Productos' */}
          {priceTarget === 'todos' && (
            <div className="space-y-2 animate-fade-in">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-bold text-slate-800">
                  Seleccioná los productos <span className="text-emerald-600">*</span>
                </Label>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-slate-500 font-medium tabular-nums">
                    {priceSelectedProductIds.length} de {eligiblePriceProductIds.length}
                  </span>
                  {eligiblePriceProductIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPriceModalError(null);
                        const allSelected =
                          eligiblePriceProductIds.length > 0 &&
                          eligiblePriceProductIds.every((id) => priceSelectedProductIdSet.has(id));
                        setPriceSelectedProductIds(allSelected ? [] : eligiblePriceProductIds);
                      }}
                      className="text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer"
                    >
                      {eligiblePriceProductIds.length > 0 &&
                      eligiblePriceProductIds.every((id) => priceSelectedProductIdSet.has(id))
                        ? 'Quitar todos'
                        : 'Seleccionar todos'}
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  placeholder="Buscar producto por nombre..."
                  value={priceProductSearch}
                  onChange={(e) => setPriceProductSearch(e.target.value)}
                  className="pl-9 md:pl-9 pr-3 py-1.5 h-9 md:text-sm border-slate-200 rounded-xl bg-white text-slate-800 placeholder:text-slate-400 focus-visible:border-emerald-600"
                />
              </div>

              <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {filteredPriceProducts.length === 0 ? (
                  <div className="py-5 px-3 text-center text-xs sm:text-sm text-slate-400">
                    No se encontraron productos coincidentes.
                  </div>
                ) : (
                  filteredPriceProducts.map((prod) => {
                    const isConsult = prod.productType === 'A consultar:';
                    const isChecked = !isConsult && priceSelectedProductIdSet.has(prod.id);
                    return (
                      <label
                        key={prod.id}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2 text-sm transition-colors ${
                          isConsult
                            ? 'opacity-55 cursor-not-allowed bg-slate-50/70'
                            : isChecked
                              ? 'bg-emerald-50/60 cursor-pointer'
                              : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <Checkbox
                            checked={isChecked}
                            disabled={isConsult}
                            onCheckedChange={() => {
                              if (!isConsult) handleTogglePriceProduct(prod.id);
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-slate-800 truncate leading-tight">
                              {prod.name}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {prod.category || 'General'}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                          {isConsult
                            ? 'A consultar'
                            : `${currencySymbol} ${formatPriceNumber(prod.price)}`}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Category Dropdown if 'Categoría' */}
          {priceTarget === 'categoria' && (
            <div className="space-y-1.5 animate-fade-in">
              <Label className="text-sm font-bold text-slate-800 block">
                Seleccioná una categoría <span className="text-emerald-600">*</span>
              </Label>
              <Select
                value={priceSelectedCat || '__none__'}
                onValueChange={(val) => {
                  setPriceModalError(null);
                  setPriceSelectedCat(val === '__none__' ? '' : val);
                }}
              >
                <SelectTrigger className="w-full h-10 bg-[#edf2f7] border-slate-200 rounded-xl text-sm text-slate-800">
                  <SelectValue placeholder="Elegir" />
                </SelectTrigger>
                <SelectContent className="z-[150]">
                  <SelectItem value="__none__">Elegir</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Ingresá el monto o porcentaje */}
          <div className="space-y-1.5">
            <Label className="text-sm font-bold text-slate-800 block">
              {priceUnit === 'S/' ? 'Ingresá el monto' : 'Ingresá el porcentaje'}{' '}
              <span className="text-emerald-600">*</span>
            </Label>
            <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
              <Input
                type="number"
                min="0"
                step="any"
                placeholder={
                  priceUnit === 'S/'
                    ? priceAction === 'aumentar'
                      ? 'S/ de aumento'
                      : 'S/ de descuento'
                    : priceAction === 'aumentar'
                      ? '% de aumento'
                      : '% de descuento'
                }
                value={priceAmount}
                onChange={(e) => {
                  setPriceModalError(null);
                  setPriceAmount(e.target.value);
                }}
                className="min-w-0 w-full flex-1 h-auto px-3 sm:px-3.5 py-2.5 sm:py-3 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-base text-slate-900"
              />
              <div className="flex border-l border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPriceModalError(null);
                    setPriceUnit('S/');
                  }}
                  className={`px-3.5 sm:px-4 py-2.5 sm:py-3 font-bold text-base cursor-pointer transition-colors ${priceUnit === 'S/' ? 'bg-[#1b4d3e] text-white' : 'bg-white text-slate-700'}`}
                >
                  S/
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPriceModalError(null);
                    setPriceUnit('%');
                  }}
                  className={`px-3.5 sm:px-4 py-2.5 sm:py-3 font-bold text-base cursor-pointer transition-colors ${priceUnit === '%' ? 'bg-[#1b4d3e] text-white' : 'bg-white text-slate-700'}`}
                >
                  %
                </button>
              </div>
            </div>
          </div>

          {/* Aplicar a */}
          <div className="space-y-2 pt-0.5">
            <span className="font-bold text-slate-800 block text-sm">
              Aplicar a: <span className="text-emerald-600">*</span>
            </span>
            <Label
              htmlFor="mass-price-base"
              className="flex items-center gap-2.5 cursor-pointer text-slate-700 text-sm pb-2 border-b border-slate-100 font-normal"
            >
              <Checkbox
                id="mass-price-base"
                checked={applyBasePrice}
                onCheckedChange={(checked) => {
                  setPriceModalError(null);
                  setApplyBasePrice(Boolean(checked));
                }}
              />
              <span>Precio base del producto</span>
            </Label>

            <Label
              htmlFor="mass-price-round"
              className="flex items-center gap-2.5 cursor-pointer text-slate-700 text-sm pt-0.5 font-normal"
            >
              <Checkbox
                id="mass-price-round"
                checked={roundAmounts}
                onCheckedChange={(checked) => setRoundAmounts(Boolean(checked))}
              />
              <span>Redondear montos</span>
            </Label>
          </div>

          {priceModalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs sm:text-sm font-medium text-rose-700">
              {priceModalError}
            </div>
          )}

          <Button
            type="button"
            onClick={handleSaveMassPrices}
            disabled={isSavingMassPrices}
            className="w-full h-11 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm sm:text-base rounded-xl shadow-md"
          >
            {isSavingMassPrices ? (
              <>
                <Spinner className="size-4 text-white" />
                <span>Guardando...</span>
              </>
            ) : (
              'Guardar'
            )}
          </Button>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL 2: ACTUALIZACIÓN MASIVA DE DIMENSIONES
          ======================================================== */}
      <Dialog open={showDimensionsModal} onOpenChange={setShowDimensionsModal}>
        <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-5 gap-2.5 sm:gap-3">
          <DialogHeader className="text-left pr-6">
            <DialogTitle className="text-base md:text-lg font-bold text-slate-900 leading-snug">
              Actualización masiva de dimensiones
            </DialogTitle>
          </DialogHeader>

          {/* ¿A cuántos productos? */}
          <div className="space-y-1.5">
            <Label className="text-sm font-bold text-slate-800 block">¿A cuántos productos?</Label>
            <RadioGroup
              value={dimTarget}
              onValueChange={(val) => setDimTarget(val as 'todos' | 'categoria')}
              className="grid grid-cols-2 gap-2"
            >
              {(
                [
                  { value: 'todos', label: 'Todos los productos' },
                  { value: 'categoria', label: 'Por categoría' },
                ] as const
              ).map((opt) => {
                const active = dimTarget === opt.value;
                return (
                  <Label
                    key={opt.value}
                    htmlFor={`dim-target-${opt.value}`}
                    className={`py-2 px-2.5 sm:px-3 rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 cursor-pointer leading-tight ${
                      active
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                        : 'bg-slate-100 text-slate-600 border border-transparent'
                    }`}
                  >
                    <RadioGroupItem id={`dim-target-${opt.value}`} value={opt.value} />
                    <span className="truncate">{opt.label}</span>
                  </Label>
                );
              })}
            </RadioGroup>
          </div>

          {dimTarget === 'categoria' && (
            <div className="space-y-1">
              <Select
                value={dimSelectedCat || '__none__'}
                onValueChange={(val) => setDimSelectedCat(val === '__none__' ? '' : val)}
              >
                <SelectTrigger className="w-full h-10 bg-[#edf2f7] border-slate-200 rounded-xl text-sm text-slate-800">
                  <SelectValue placeholder="Elegir" />
                </SelectTrigger>
                <SelectContent className="z-[150]">
                  <SelectItem value="__none__">Elegir</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Peso + Isometric Cube Graphic */}
          <div className="grid grid-cols-12 gap-2 sm:gap-3 items-center pt-0.5">
            <div className="col-span-7 space-y-1 min-w-0">
              <Label className="text-sm font-bold text-slate-800 block">
                Peso <span className="text-emerald-600">*</span>
              </Label>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                <Input
                  type="text"
                  value={massWeight}
                  onChange={(e) => setMassWeight(e.target.value)}
                  placeholder="0,500"
                  className="min-w-0 w-full flex-1 h-auto px-2.5 sm:px-3 py-1.5 sm:py-2 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-base text-slate-900"
                />
                <span className="bg-[#1e5144] text-white px-2.5 sm:px-3 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  Kg.
                </span>
              </div>
              <span className="text-xs text-slate-400 block">Ej: 0,500 Kg</span>
            </div>

            <div className="col-span-5 flex justify-center py-0.5">
              <svg className="w-full max-w-[7rem] sm:max-w-[7.75rem] h-auto text-[#1e5144]" viewBox="0 0 124 92" fill="none" stroke="currentColor">
                <path d="M60 10 L100 30 L60 50 L20 30 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.05)" />
                <path d="M20 30 L60 50 L60 85 L20 65 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.1)" />
                <path d="M100 30 L60 50 L60 85 L100 65 Z" strokeWidth="2" fill="rgba(30, 81, 68, 0.15)" />
                <text x="2" y="48" fontSize="8.5" stroke="none" fill="#64748b">Alto</text>
                <text x="16" y="88" fontSize="8.5" stroke="none" fill="#64748b">Ancho</text>
                <text x="72" y="88" fontSize="8.5" stroke="none" fill="#64748b">Profundidad</text>
              </svg>
            </div>
          </div>

          {/* Profundidad, Altura, Ancho */}
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
            <div className="space-y-1 min-w-0">
              <Label className="text-xs sm:text-sm font-bold text-slate-800 block truncate">
                Profundidad <span className="text-emerald-600">*</span>
              </Label>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                <Input
                  type="text"
                  value={massDepth}
                  onChange={(e) => setMassDepth(e.target.value)}
                  placeholder="10"
                  className="min-w-0 w-full flex-1 h-auto px-2 py-1.5 sm:py-2 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-base text-slate-900"
                />
                <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  Cm.
                </span>
              </div>
              <span className="text-xs text-slate-400 block truncate">Ej: 10 cm</span>
            </div>

            <div className="space-y-1 min-w-0">
              <Label className="text-xs sm:text-sm font-bold text-slate-800 block truncate">
                Altura <span className="text-emerald-600">*</span>
              </Label>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                <Input
                  type="text"
                  value={massHeight}
                  onChange={(e) => setMassHeight(e.target.value)}
                  placeholder="30"
                  className="min-w-0 w-full flex-1 h-auto px-2 py-1.5 sm:py-2 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-base text-slate-900"
                />
                <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  Cm.
                </span>
              </div>
              <span className="text-xs text-slate-400 block truncate">Ej: 30 cm</span>
            </div>

            <div className="space-y-1 min-w-0">
              <Label className="text-xs sm:text-sm font-bold text-slate-800 block truncate">
                Ancho <span className="text-emerald-600">*</span>
              </Label>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                <Input
                  type="text"
                  value={massWidth}
                  onChange={(e) => setMassWidth(e.target.value)}
                  placeholder="20"
                  className="min-w-0 w-full flex-1 h-auto px-2 py-1.5 sm:py-2 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-base text-slate-900"
                />
                <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                  Cm.
                </span>
              </div>
              <span className="text-xs text-slate-400 block truncate">Ej: 20 cm</span>
            </div>
          </div>

          {/* Accordion: Importar desde archivo csv */}
          <Collapsible
            open={showCsvAccordion}
            onOpenChange={setShowCsvAccordion}
            className="border border-slate-200 rounded-xl overflow-hidden"
          >
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="w-full h-auto rounded-none p-2.5 sm:p-3 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-900 hover:text-emerald-900 font-bold text-sm flex items-center justify-between"
              >
                <span>Importar desde archivo csv.</span>
                <IoChevronDownOutline className={`w-4 h-4 text-emerald-800 transition-transform ${showCsvAccordion ? 'rotate-180' : ''}`} />
              </Button>
            </CollapsibleTrigger>

            <CollapsibleContent className="p-3 sm:p-4 bg-white space-y-3 animate-fade-in border-t border-slate-100">
              <p className="text-slate-600 leading-relaxed text-sm">
                Agrega peso y dimensiones masivamente descargando y completando{' '}
                <Button
                  type="button"
                  variant="link"
                  onClick={handleDownloadDimensionsReference}
                  className="h-auto p-0 text-emerald-700 font-bold underline text-sm align-baseline"
                >
                  este archivo
                </Button>{' '}
                siguiendo la fila de referencia.
              </p>
              <FileUpload
                accept=".csv,text/csv"
                multiple={false}
                maxFiles={1}
                maxSize={5 * 1024 * 1024}
                value={[]}
                title="Arrastra tu listado en formato .csv"
                description="Formato .CSV · Máx. 5 MB"
                browseLabel="Seleccionar desde computadora"
                onFilesAccepted={(files) => {
                  const f = files[0];
                  if (f) handleDimensionsFileSelect(f);
                }}
              />
            </CollapsibleContent>
          </Collapsible>

          <p className="text-xs sm:text-sm text-slate-500 leading-snug">
            Ten en cuenta que esta funcionalidad esta sujeta a que los productos no excedan el peso y dimensiones máximas permitidas por la empresa de envío, si te excedes del limite no se podrá realizar el mismo.
          </p>

          <Button
            type="button"
            onClick={handleSaveMassDimensions}
            disabled={isSavingMassDimensions}
            className="w-full h-11 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm sm:text-base rounded-xl shadow-md"
          >
            {isSavingMassDimensions ? (
              <>
                <Spinner className="size-3.5 text-white" />
                <span>Guardando...</span>
              </>
            ) : (
              'Guardar'
            )}
          </Button>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL 3: ACTUALIZACIÓN MASIVA DE STOCK
          ======================================================== */}
      <Dialog open={showStockModal} onOpenChange={setShowStockModal}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] flex flex-col overflow-hidden p-4 sm:p-5 gap-2.5 sm:gap-3">
          <DialogHeader className="text-left pr-8 shrink-0">
            <DialogTitle className="text-base md:text-lg font-bold text-slate-900 tracking-tight leading-snug">
              Actualización masiva de stock
            </DialogTitle>
          </DialogHeader>

          {/* Search Input */}
          <div className="relative shrink-0">
            <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              placeholder="Buscar producto por nombre..."
              value={stockSearchTerm}
              onChange={(e) => setStockSearchTerm(e.target.value)}
              className="pl-9 md:pl-9 pr-3 py-1.5 h-9 md:text-sm border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus-visible:border-emerald-600"
            />
          </div>

          {/* Products count */}
          <div className="text-xs sm:text-sm text-slate-500 font-medium shrink-0 tabular-nums">
            {filteredStockProducts.length} {filteredStockProducts.length === 1 ? 'producto' : 'productos'}
          </div>

          {/* Products list scrollable area */}
          <div ref={stockModalScrollRef} className="overflow-y-auto pr-1 flex-1 min-h-0">
            {filteredStockProducts.length === 0 ? (
              <div className="text-center py-6 text-sm text-slate-400">
                No se encontraron productos coincidentes.
              </div>
            ) : (() => {
              const renderStockModalCard = (
                prod: Product,
                virtualMeta?: { index: number; start: number }
              ) => {
                const defaultType =
                  prod.productType || (prod.isAvailable ? 'Disponible:' : 'Sin stock:');
                const defaultManaged =
                  defaultType !== 'A consultar:' &&
                  defaultType !== 'Sin stock:' &&
                  Boolean(prod.manageStock);
                const item = stockEditItems[prod.id] || {
                  productType: defaultType,
                  manageStock: defaultManaged,
                  stockQuantity: defaultManaged ? String(prod.stockQuantity ?? 0) : '0',
                  price: prod.price !== undefined && prod.price !== null ? String(prod.price) : '',
                  previousPrice:
                    prod.previousPrice !== undefined && prod.previousPrice !== null
                      ? String(prod.previousPrice)
                      : '',
                };
                const canTrackStock =
                  item.productType !== 'A consultar:' && item.productType !== 'Sin stock:';

                const cardNode = (
                  <Card className="border-slate-200 rounded-lg p-3 bg-white space-y-2 shadow-2xs">
                    {/* Product Name bold */}
                    <div className="font-bold text-sm sm:text-base text-slate-900">
                      {prod.name}
                    </div>

                    {/* Tipo de producto */}
                    <div className="space-y-1">
                      <Label className="block text-xs sm:text-sm text-slate-600 font-medium">
                        Tipo de producto:
                      </Label>
                      <div className="w-52 max-w-full sm:w-56">
                        <Select
                          value={item.productType}
                          onValueChange={(val) =>
                            handleUpdateStockItem(prod.id, { productType: val })
                          }
                        >
                          <SelectTrigger className="w-full h-9 bg-white border-slate-200 rounded-lg text-sm text-slate-800">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[150]">
                            <SelectItem value="Disponible:">Disponible:</SelectItem>
                            <SelectItem value="Sin stock:">Sin stock:</SelectItem>
                            <SelectItem value="Promocional:">Promocional:</SelectItem>
                            <SelectItem value="A consultar:">A consultar:</SelectItem>
                            <SelectItem value="Variante:">Variante:</SelectItem>
                            <SelectItem value="Oculto:">Oculto:</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Campos de promoción cuando el tipo es Promocional: */}
                    {item.productType === 'Promocional:' && (
                      <div className="grid grid-cols-2 gap-3 pt-0.5 animate-fade-in">
                        <div>
                          <Label className="block font-bold text-slate-800 text-xs mb-1">
                            Precio <span className="text-emerald-600 font-bold">*</span>
                          </Label>
                          <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-1.5 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                            <span className="text-xs font-medium text-slate-500 mr-2">S/</span>
                            <Input
                              type="number"
                              step="any"
                              min="0"
                              value={item.price}
                              onChange={(e) =>
                                handleUpdateStockItem(prod.id, { price: e.target.value })
                              }
                              placeholder="0"
                              className="w-full h-auto p-0 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-sm text-slate-900"
                            />
                          </div>
                          <p className="mt-1 text-xs text-slate-500">Precio base</p>
                        </div>

                        <div>
                          <Label className="block font-bold text-slate-800 text-xs mb-1">
                            Precio original <span className="text-emerald-600 font-bold">*</span>
                          </Label>
                          <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-1.5 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                            <span className="text-xs font-medium text-slate-500 mr-2">S/</span>
                            <Input
                              type="number"
                              step="any"
                              min="0"
                              value={item.previousPrice}
                              onChange={(e) =>
                                handleUpdateStockItem(prod.id, { previousPrice: e.target.value })
                              }
                              placeholder="0"
                              className="w-full h-auto p-0 bg-transparent border-0 shadow-none focus-visible:ring-0 md:text-sm text-slate-900"
                            />
                          </div>
                          <p className="mt-1 text-xs text-slate-500">Valor sin promoción</p>
                        </div>
                      </div>
                    )}

                    {/* Gestionar stock (y Stock actual solo cuando está activo) */}
                    {canTrackStock && (
                      <>
                        <div className="flex items-center justify-start gap-3 pt-0.5 flex-wrap">
                          <div className="flex items-center gap-1.5 text-sm text-slate-700">
                            <span>Gestionar stock</span>
                            <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </div>
                          <Switch
                            checked={item.manageStock}
                            onCheckedChange={(checked) =>
                              handleUpdateStockItem(prod.id, {
                                manageStock: checked,
                                ...(checked && item.stockQuantity === ''
                                  ? { stockQuantity: '0' }
                                  : {}),
                              })
                            }
                            aria-label={`Gestionar stock de ${prod.name}`}
                          />
                          {!item.manageStock && (
                            <span className="text-xs font-medium text-slate-400">
                              Stock ilimitado
                            </span>
                          )}
                        </div>

                        {item.manageStock && (
                          <div className="flex items-center justify-start gap-3 pt-0.5 animate-fade-in">
                            <span className="text-sm text-slate-700 font-medium">
                              Stock actual:
                            </span>
                            <Input
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={item.stockQuantity}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === '') {
                                  handleUpdateStockItem(prod.id, { stockQuantity: '' });
                                  return;
                                }
                                const parsed = parseInt(raw, 10);
                                handleUpdateStockItem(prod.id, {
                                  stockQuantity: Number.isNaN(parsed)
                                    ? ''
                                    : String(Math.max(0, parsed)),
                                });
                              }}
                              onBlur={() => {
                                if (item.stockQuantity === '') {
                                  handleUpdateStockItem(prod.id, { stockQuantity: '0' });
                                }
                              }}
                              className="w-24 h-10 md:h-8 px-2.5 py-1.5 text-base md:text-sm border-slate-200 rounded-lg text-center text-slate-800 tabular-nums focus-visible:border-emerald-600"
                            />
                          </div>
                        )}
                      </>
                    )}
                  </Card>
                );

                if (!virtualMeta) {
                  return <div key={prod.id}>{cardNode}</div>;
                }

                return (
                  <div
                    key={prod.id}
                    data-index={virtualMeta.index}
                    ref={stockProductsVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualMeta.start}px)`,
                    }}
                  >
                    {cardNode}
                  </div>
                );
              };

              if (shouldVirtualizeStockModal && stockProductVirtualItems.length > 0) {
                return (
                  <div
                    style={{
                      height: `${stockProductsVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {stockProductVirtualItems.map((vi) => {
                      const prod = filteredStockProducts[vi.index];
                      return prod
                        ? renderStockModalCard(prod, { index: vi.index, start: vi.start })
                        : null;
                    })}
                  </div>
                );
              }

              return (
                <div className="space-y-2">
                  {(shouldVirtualizeStockModal
                    ? filteredStockProducts.slice(0, 15)
                    : filteredStockProducts
                  ).map((prod) => renderStockModalCard(prod))}
                </div>
              );
            })()}
          </div>

          {/* Footer Buttons */}
          <DialogFooter className="pt-3 border-t border-slate-100 shrink-0 flex-row justify-end gap-2.5 sm:gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowStockModal(false)}
              className="flex-1 min-w-0 sm:flex-none rounded-lg text-sm font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveStockChanges}
              disabled={isSavingMassStock}
              className="flex-1 min-w-0 sm:flex-none px-5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-sm font-bold rounded-lg"
            >
              {isSavingMassStock ? (
                <>
                  <Spinner className="size-3.5 text-white" />
                  <span>Guardando...</span>
                </>
              ) : (
                'Guardar'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL 3: ACTUALIZACIÓN MASIVA POR PLANILLA
          ======================================================== */}
      <Dialog
        open={showPlanillaModal}
        onOpenChange={(open) => {
          if (!open && !isSavingPlanilla) {
            setShowPlanillaModal(false);
            setSelectedPlanillaFileName(null);
            setPendingPlanillaProducts(null);
            setPlanillaSummary(null);
            setPlanillaError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-3">
          <DialogHeader className="text-left pr-8">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Actualización masiva por planilla
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {/* Columna izquierda: Instrucciones */}
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 space-y-1.5 text-xs text-slate-700 leading-snug">
              <span className="font-bold text-slate-900 block">Instrucciones:</span>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Descargue la plantilla Excel (.xlsx) con sus productos actuales cada vez que vaya a editar.</span>
              </div>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Edite: Nombre, Categoría, Precio, Precio anterior, Stock, Gestionar stock y Disponibilidad (no cambie el ID).</span>
              </div>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Use las listas desplegables (&quot;Sí&quot;/&quot;No&quot; y &quot;Disponible&quot;/&quot;No disponible&quot;). Deje Precio anterior vacío para quitar oferta.</span>
              </div>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Guarde el archivo (.xlsx) y súbalo en el panel derecho para aplicar los cambios.</span>
              </div>
            </div>

            {/* Columna derecha: Descargar y Subir planilla */}
            <div className="border border-slate-200/80 rounded-xl p-3 flex flex-col justify-between gap-3 bg-white">
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-900 block">
                  1. Descargar planilla actual
                </span>
                <Button
                  type="button"
                  onClick={handleDownloadProductsPlanilla}
                  disabled={products.length === 0 || isDownloadingPlanilla}
                  className="w-full h-10 bg-[#2563eb] hover:bg-blue-700 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl"
                >
                  {isDownloadingPlanilla ? (
                    <>
                      <Spinner className="size-3.5 text-white" />
                      <span>Generando Excel...</span>
                    </>
                  ) : (
                    <>
                      <IoDownloadOutline className="w-4 h-4" />
                      <span>Descargar plantilla Excel ({products.length})</span>
                    </>
                  )}
                </Button>
              </div>

              <div className="border-t border-slate-200/80 pt-3.5 space-y-2.5">
                <span className="text-xs font-bold text-slate-900 block">
                  2. Subir archivo editado
                </span>
                <FileUpload
                  accept=".xlsx,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  multiple={false}
                  maxFiles={1}
                  maxSize={15 * 1024 * 1024}
                  disabled={isSavingPlanilla}
                  value={[]}
                  title="Sube tu archivo Excel o CSV"
                  description=""
                  browseLabel="Seleccionar archivo Excel"
                  onFilesAccepted={(files) => {
                    const f = files[0];
                    if (f) void handlePlanillaFileSelect(f);
                  }}
                />

                {selectedPlanillaFileName && (
                  <div className="text-xs font-semibold text-emerald-700 truncate">
                    ✓ {selectedPlanillaFileName}
                  </div>
                )}

                {planillaError && (
                  <Alert variant="destructive" className="bg-rose-50 border-rose-200 text-rose-700 rounded-xl px-3 py-2">
                    <IoAlertCircleOutline className="size-4" />
                    <AlertDescription className="text-xs font-medium text-rose-700">
                      {planillaError}
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-slate-100 flex-row justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={isSavingPlanilla}
              onClick={() => {
                setShowPlanillaModal(false);
                setSelectedPlanillaFileName(null);
                setPendingPlanillaProducts(null);
                setPlanillaSummary(null);
                setPlanillaError(null);
              }}
              className="flex-1 min-w-0 sm:flex-none rounded-xl text-xs font-bold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPlanillaChanges}
              disabled={!pendingPlanillaProducts || isSavingPlanilla}
              className="flex-1 min-w-0 sm:flex-none px-5 rounded-xl bg-[#1b4d3e] text-white text-xs font-bold hover:bg-[#164034]"
            >
              {isSavingPlanilla ? (
                <>
                  <Spinner className="size-3.5 text-white" />
                  <span>Guardando...</span>
                </>
              ) : (
                'Confirmar cambios'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL 4: IMPORTAR CATÁLOGO
          ======================================================== */}
      <Dialog
        open={showImportCatalogModal}
        onOpenChange={(open) => {
          if (!open && !isImportingCatalog) {
            setShowImportCatalogModal(false);
            setImportCatalogError(null);
          }
        }}
      >
          <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-3">
          <DialogHeader className="text-left pr-8">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Importar catálogo
            </DialogTitle>
          </DialogHeader>

          <FileUpload
            accept=".csv,text/csv"
            multiple={false}
            maxFiles={1}
            maxSize={10 * 1024 * 1024}
            disabled={isImportingCatalog}
            value={[]}
            title={isImportingCatalog ? 'Importando productos al catálogo...' : 'Arrastrá tu archivo CSV aquí'}
            description="Archivo .CSV con columnas del catálogo · Máx. 10 MB"
            browseLabel={isImportingCatalog ? 'Importando...' : 'Seleccionar desde computadora'}
            onFilesAccepted={(files) => {
              const f = files[0];
              if (f && !isImportingCatalog) handleImportCatalogFile(f);
            }}
          />

          {importCatalogError && (
            <Alert variant="destructive" className="bg-rose-50 border-rose-200 text-rose-700 rounded-xl px-3 py-2">
              <IoAlertCircleOutline className="size-4" />
              <AlertDescription className="text-xs font-medium text-rose-700">
                {importCatalogError}
              </AlertDescription>
            </Alert>
          )}

          <p className="text-xs text-slate-600 leading-snug">
            El archivo .CSV tiene que tener un formato particular. Si no sabés cual es{' '}
            <Button
              type="button"
              variant="link"
              onClick={handleDownloadCatalogTemplate}
              className="h-auto p-0 inline-flex items-center gap-1 text-emerald-700 font-bold underline text-xs align-baseline"
            >
              <IoDownloadOutline className="w-3.5 h-3.5" />
              <span>bajá este archivo</span>
            </Button>{' '}
            para usarlo como referencia.
          </p>

          {products.length > 0 && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2.5">
              <span className="text-xs text-slate-500">
                ¿Querés llevar tu catálogo a otra tienda?
              </span>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={handleExportCatalogCsv}
                className="bg-[#edf2f6] hover:bg-[#e2e8f0] text-slate-800 text-xs font-semibold shrink-0"
              >
                <IoDownloadOutline className="w-3.5 h-3.5" />
                <span>Exportar catálogo ({products.length})</span>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL: EDITAR CATEGORÍAS (ÁRBOL JERÁRQUICO)
          ======================================================== */}
      <Dialog open={showEditCategoriesModal} onOpenChange={setShowEditCategoriesModal}>
        <DialogContent className="md:max-w-lg max-h-[90dvh] flex flex-col overflow-hidden p-4 sm:p-5 gap-2.5 sm:gap-3">
          <DialogHeader className="text-left pr-8 shrink-0">
            <DialogTitle className="text-base md:text-lg font-bold text-slate-900 tracking-tight leading-snug">
              Editar categorías
            </DialogTitle>
            <DialogDescription className="hidden md:block text-xs text-slate-500">
              Organiza categorías principales y subcategorías, edita su imagen o copia su enlace público.
            </DialogDescription>
          </DialogHeader>

          <InputGroup className="h-11 md:h-9 rounded-lg border-slate-200 bg-white shrink-0">
            <InputGroupAddon align="inline-start" className="text-slate-400">
              <IoSearchOutline className="w-4 h-4" />
            </InputGroupAddon>
            <InputGroupInput
              type="text"
              placeholder="Buscar categoría o subcategoría..."
              value={editCategoriesSearch}
              onChange={(e) => setEditCategoriesSearch(e.target.value)}
              className="text-base md:text-sm text-slate-800 placeholder:text-slate-400"
            />
            {editCategoriesSearch && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  onClick={() => setEditCategoriesSearch('')}
                  aria-label="Limpiar búsqueda"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="text-xs sm:text-sm text-slate-500 font-medium tabular-nums">
              {filteredEditCategoryRows.length}{' '}
              {filteredEditCategoryRows.length === 1 ? 'categoría' : 'categorías'}
            </div>
            {canManageCatalog && (
              <Button
                type="button"
                size="sm"
                onClick={() => openCreateCategoryModal(null)}
                className="h-8 px-3 rounded-lg bg-[#1b4d3e] hover:bg-[#153e32] text-white text-xs font-semibold gap-1.5"
              >
                <IoAddOutline className="w-3.5 h-3.5" />
                <span>Nueva categoría</span>
              </Button>
            )}
          </div>

          <div ref={editCategoriesScrollRef} className="overflow-y-auto pr-1 flex-1 min-h-0">
            {filteredEditCategoryRows.length === 0 ? (
              <div className="text-center py-6 text-sm text-slate-400">
                {normalizedCategoryItems.length === 0
                  ? 'No hay categorías creadas aún'
                  : 'No se encontraron categorías coincidentes.'}
              </div>
            ) : shouldVirtualizeEditCategories && editCategoriesVirtualItems.length > 0 ? (
              <div
                style={{
                  height: `${editCategoriesVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {editCategoriesVirtualItems.map((vi) => {
                  const row = filteredEditCategoryRows[vi.index];
                  if (!row) return null;
                  const cat = row.item;
                  const isCollapsed = collapsedCategoryKeys.has(cat.id);
                  const isVirtualNameOnly = cat.id.startsWith('cat_name_');
                  return (
                    <div
                      key={cat.id}
                      data-index={vi.index}
                      ref={editCategoriesVirtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${vi.start}px)`,
                      }}
                    >
                      <div style={{ paddingLeft: `${Math.min(row.depth, 3) * 18}px` }}>
                        <Card className="border-slate-200 rounded-xl px-2.5 py-2 bg-white shadow-2xs flex-row items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {row.hasChildren ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedCategoryKeys((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(cat.id)) next.delete(cat.id);
                                    else next.add(cat.id);
                                    return next;
                                  })
                                }
                                className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                                title={isCollapsed ? 'Mostrar subcategorías' : 'Ocultar subcategorías'}
                              >
                                {isCollapsed ? (
                                  <IoChevronForwardOutline className="w-3.5 h-3.5" />
                                ) : (
                                  <IoChevronDownOutline className="w-3.5 h-3.5" />
                                )}
                              </button>
                            ) : row.depth > 0 ? (
                              <span className="w-6 text-center text-slate-300 text-xs shrink-0 select-none">
                                ↳
                              </span>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => openEditCategoryModal(cat)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5 cursor-pointer hover:text-[#1b4d3e] transition-colors"
                              title="Editar categoría"
                            >
                              <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                                {cat.imageUrl ? (
                                  <img
                                    src={cat.imageUrl}
                                    alt={cat.name}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <IoImageOutline className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-semibold text-sm text-slate-800 truncate">
                                    {cat.name}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    size="xs"
                                    className="bg-slate-50 text-slate-600 tabular-nums shrink-0"
                                    title={
                                      row.hasChildren
                                        ? `${row.directCount} directos · ${row.totalCount} incluyendo subcategorías`
                                        : `${row.directCount} productos`
                                    }
                                  >
                                    {row.totalCount}
                                  </Badge>
                                </div>
                                {row.parentName && (
                                  <p className="text-[11px] text-slate-400 truncate leading-tight">
                                    en {row.parentName}
                                  </p>
                                )}
                              </div>
                            </button>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            {canManageCatalog && !isVirtualNameOnly && (
                              <button
                                type="button"
                                onClick={() => openCreateCategoryModal(cat.id)}
                                className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-[#1b4d3e] hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                                title="Agregar subcategoría"
                                aria-label={`Agregar subcategoría en ${cat.name}`}
                              >
                                <IoAddOutline className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopyCategoryLink(cat.name)}
                              className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                              title="Copiar link de categoría"
                              aria-label={`Copiar link de ${cat.name}`}
                            >
                              {copiedId === `cat-${cat.name}` ? (
                                <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <IoLinkOutline className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditCategoryModal(cat)}
                              className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-500 hover:text-[#1b4d3e] hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                              title="Editar categoría"
                              aria-label={`Editar categoría ${cat.name}`}
                            >
                              <SquarePenIcon className="w-4 h-4" />
                            </button>
                            {canManageCatalog && onDeleteCategory && (
                              <button
                                type="button"
                                onClick={() => setCategoryToDelete(cat)}
                                className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                title="Eliminar categoría"
                                aria-label={`Eliminar categoría ${cat.name}`}
                              >
                                <IoTrashOutline className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </Card>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredEditCategoryRows.map((row) => {
                  const cat = row.item;
                  const isCollapsed = collapsedCategoryKeys.has(cat.id);
                  const isVirtualNameOnly = cat.id.startsWith('cat_name_');
                  return (
                    <div
                      key={cat.id}
                      style={{ paddingLeft: `${Math.min(row.depth, 3) * 18}px` }}
                    >
                      <Card className="border-slate-200 rounded-xl px-2.5 py-2 bg-white shadow-2xs flex-row items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          {row.hasChildren ? (
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedCategoryKeys((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(cat.id)) next.delete(cat.id);
                                  else next.add(cat.id);
                                  return next;
                                })
                              }
                              className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                              title={isCollapsed ? 'Mostrar subcategorías' : 'Ocultar subcategorías'}
                            >
                              {isCollapsed ? (
                                <IoChevronForwardOutline className="w-3.5 h-3.5" />
                              ) : (
                                <IoChevronDownOutline className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : row.depth > 0 ? (
                            <span className="w-6 text-center text-slate-300 text-xs shrink-0 select-none">
                              ↳
                            </span>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => openEditCategoryModal(cat)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5 cursor-pointer hover:text-[#1b4d3e] transition-colors"
                            title="Editar categoría"
                          >
                            <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                              {cat.imageUrl ? (
                                <img
                                  src={cat.imageUrl}
                                  alt={cat.name}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <IoImageOutline className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-sm text-slate-800 truncate">
                                  {cat.name}
                                </span>
                                <Badge
                                  variant="outline"
                                  size="xs"
                                  className="bg-slate-50 text-slate-600 tabular-nums shrink-0"
                                  title={
                                    row.hasChildren
                                      ? `${row.directCount} directos · ${row.totalCount} incluyendo subcategorías`
                                      : `${row.directCount} productos`
                                  }
                                >
                                  {row.totalCount}
                                </Badge>
                              </div>
                              {row.parentName && (
                                <p className="text-[11px] text-slate-400 truncate leading-tight">
                                  en {row.parentName}
                                </p>
                              )}
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {canManageCatalog && !isVirtualNameOnly && (
                            <button
                              type="button"
                              onClick={() => openCreateCategoryModal(cat.id)}
                              className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-[#1b4d3e] hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                              title="Agregar subcategoría"
                              aria-label={`Agregar subcategoría en ${cat.name}`}
                            >
                              <IoAddOutline className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyCategoryLink(cat.name)}
                            className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                            title="Copiar link de categoría"
                            aria-label={`Copiar link de ${cat.name}`}
                          >
                            {copiedId === `cat-${cat.name}` ? (
                              <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <IoLinkOutline className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditCategoryModal(cat)}
                            className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-500 hover:text-[#1b4d3e] hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                            title="Editar categoría"
                            aria-label={`Editar categoría ${cat.name}`}
                          >
                            <SquarePenIcon className="w-4 h-4" />
                          </button>
                          {canManageCatalog && onDeleteCategory && (
                            <button
                              type="button"
                              onClick={() => setCategoryToDelete(cat)}
                              className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                              title="Eliminar categoría"
                              aria-label={`Eliminar categoría ${cat.name}`}
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </Card>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100 shrink-0 flex-row justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEditCategoriesModal(false)}
              className="rounded-xl text-sm md:text-xs font-semibold"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL 5: CREAR / EDITAR CATEGORÍA (NOMBRE, IMAGEN Y PADRE)
          ======================================================== */}
      <Dialog
        open={Boolean(categoryModalMode)}
        onOpenChange={(open) => {
          if (!open) handleCloseEditCategoryModal();
        }}
      >
        <DialogContent className="md:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-3.5">
          <DialogHeader className="text-left pr-8">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              {categoryModalMode === 'create'
                ? editingCategoryParentId
                  ? 'Nueva subcategoría'
                  : 'Nueva categoría'
                : 'Editar categoría'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              {categoryModalMode === 'create' ? (
                editingCategoryParentId ? (
                  <>
                    Crea una subcategoría dentro de{' '}
                    <strong className="text-slate-900">
                      {categoryMetaById.get(editingCategoryParentId)?.name || 'la categoría seleccionada'}
                    </strong>
                    .
                  </>
                ) : (
                  'Define el nombre, imagen opcional y jerarquía de tu nueva categoría.'
                )
              ) : (
                <>
                  Actualiza la imagen, nombre o categoría padre de{' '}
                  <strong className="text-slate-900">{renameCategoryTarget}</strong>. Los productos asociados mantendrán su vínculo.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label className="block text-xs font-bold text-slate-700">
              Imagen de categoría
            </Label>
            <input
              ref={categoryImageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/avif,.avif,.webp,.png,.jpg,.jpeg"
              onChange={handleCategoryImageFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="w-16 h-16 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                {editingCategoryImageUrl ? (
                  <img
                    src={editingCategoryImageUrl}
                    alt={newCategoryName || renameCategoryTarget || 'Categoría'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <IoImageOutline className="w-6 h-6 text-slate-400" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingCategoryImage || isSavingCategoryEdit}
                    onClick={() => categoryImageInputRef.current?.click()}
                    className="h-8 rounded-lg text-xs font-semibold bg-white"
                  >
                    {isUploadingCategoryImage ? (
                      <>
                        <Spinner className="w-3.5 h-3.5" />
                        Subiendo...
                      </>
                    ) : editingCategoryImageUrl ? (
                      'Cambiar imagen'
                    ) : (
                      'Subir imagen'
                    )}
                  </Button>
                  {editingCategoryImageUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isUploadingCategoryImage || isSavingCategoryEdit}
                      onClick={handleRemoveEditingCategoryImage}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                    >
                      <IoTrashOutline className="w-3.5 h-3.5" />
                      Quitar
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">
                  PNG, JPG, WEBP o AVIF · Máx. 5 MB
                </p>
              </div>
            </div>
            {categoryImageError && (
              <p className="text-xs text-rose-600 font-medium">{categoryImageError}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rename-category-input" className="block text-xs font-bold text-slate-700">
              Nombre de la categoría <span className="text-rose-500">*</span>
            </Label>
            <Input
              id="rename-category-input"
              type="text"
              placeholder="Ej: Cascos, Modulares, Accesorios..."
              value={newCategoryName}
              disabled={isSavingCategoryEdit}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  newCategoryName.trim() &&
                  !isUploadingCategoryImage &&
                  !isSavingCategoryEdit
                ) {
                  e.preventDefault();
                  void handleConfirmCategorySave();
                }
              }}
              className="h-11 md:h-9 rounded-lg border-slate-300 text-base md:text-xs"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label className="block text-xs font-bold text-slate-700">
              Categoría padre (opcional)
            </Label>
            <Select
              value={editingCategoryParentId || '__root__'}
              onValueChange={(val) =>
                setEditingCategoryParentId(val === '__root__' ? null : val)
              }
              disabled={isSavingCategoryEdit}
            >
              <SelectTrigger className="h-11 md:h-9 rounded-lg border-slate-300 text-sm md:text-xs bg-white">
                <SelectValue placeholder="Ninguna (categoría principal)" />
              </SelectTrigger>
              <SelectContent className="z-[160]">
                <SelectItem value="__root__">Ninguna (categoría principal)</SelectItem>
                {categoryTreeData.allRows
                  .filter((row) => {
                    if (row.item.id.startsWith('cat_name_')) return false;
                    if (categoryModalMode === 'edit' && editingCategoryId) {
                      const excluded = categoryTreeData.descendantIdsByCatId.get(editingCategoryId);
                      if (excluded?.has(row.item.id)) return false;
                      if (row.item.id === editingCategoryId) return false;
                    }
                    return true;
                  })
                  .map((row) => (
                    <SelectItem key={row.item.id} value={row.item.id}>
                      {row.depth > 0 ? `${'— '.repeat(Math.min(row.depth, 3))}${row.item.name}` : row.item.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter className="pt-1 flex-row justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isUploadingCategoryImage || isSavingCategoryEdit}
              onClick={handleCloseEditCategoryModal}
              className="flex-1 min-w-0 sm:flex-none rounded-xl text-xs font-bold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!newCategoryName.trim() || isUploadingCategoryImage || isSavingCategoryEdit}
              onClick={() => void handleConfirmCategorySave()}
              className="flex-1 min-w-0 sm:flex-none px-4 rounded-xl bg-[#1b4d3e] text-white text-xs font-bold hover:bg-[#164034]"
            >
              {isSavingCategoryEdit ? (
                <>
                  <Spinner className="w-3.5 h-3.5" />
                  Guardando...
                </>
              ) : categoryModalMode === 'create' ? (
                'Crear categoría'
              ) : (
                'Guardar cambios'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL: CONFIRMAR ELIMINACIÓN SEGURA DE CATEGORÍA
          ======================================================== */}
      <AlertDialog
        open={Boolean(categoryToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeletingCategory) setCategoryToDelete(null);
        }}
      >
        <AlertDialogContent className="sm:max-w-md p-4 sm:p-5 gap-3">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              ¿Eliminar “{categoryToDelete?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs sm:text-sm text-slate-500 leading-snug">
              Sus productos no se eliminarán: conservarán sus demás categorías asignadas o pasarán a General. Si tiene subcategorías, subirán al nivel superior.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-1 flex-row justify-end gap-2">
            <AlertDialogCancel
              disabled={isDeletingCategory}
              className="flex-1 min-w-0 sm:flex-none rounded-xl text-xs font-semibold mt-0"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingCategory}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDeleteCategory();
              }}
              className="flex-1 min-w-0 sm:flex-none rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {isDeletingCategory ? (
                <>
                  <Spinner className="w-3.5 h-3.5 text-white" />
                  <span>Eliminando...</span>
                </>
              ) : (
                'Eliminar categoría'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================
          MODAL: EDITAR MARCAS (LISTADO CON LOGO)
          ======================================================== */}
      <Dialog open={showEditBrandsModal} onOpenChange={setShowEditBrandsModal}>
        <DialogContent className="md:max-w-lg max-h-[90dvh] flex flex-col overflow-hidden p-4 sm:p-5 gap-2.5 sm:gap-3">
          <DialogHeader className="text-left pr-8 shrink-0">
            <DialogTitle className="text-base md:text-lg font-bold text-slate-900 tracking-tight leading-snug">
              Editar marcas
            </DialogTitle>
            <DialogDescription className="hidden md:block text-xs text-slate-500">
              Administra las marcas de tus productos, agrega su logotipo o actualiza su nombre.
            </DialogDescription>
          </DialogHeader>

          <InputGroup className="h-11 md:h-9 rounded-lg border-slate-200 bg-white shrink-0">
            <InputGroupAddon align="inline-start" className="text-slate-400">
              <IoSearchOutline className="w-4 h-4" />
            </InputGroupAddon>
            <InputGroupInput
              type="text"
              placeholder="Buscar marca..."
              value={editBrandsSearch}
              onChange={(e) => setEditBrandsSearch(e.target.value)}
              className="text-base md:text-sm text-slate-800 placeholder:text-slate-400"
            />
            {editBrandsSearch && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  onClick={() => setEditBrandsSearch('')}
                  aria-label="Limpiar búsqueda"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="text-xs sm:text-sm text-slate-500 font-medium tabular-nums">
              {filteredEditBrands.length}{' '}
              {filteredEditBrands.length === 1 ? 'marca' : 'marcas'}
            </div>
            {canManageCatalog && (
              <Button
                type="button"
                size="sm"
                onClick={openCreateBrandModal}
                className="h-8 px-3 rounded-lg bg-[#1b4d3e] hover:bg-[#153e32] text-white text-xs font-semibold gap-1.5"
              >
                <IoAddOutline className="w-3.5 h-3.5" />
                <span>Nueva marca</span>
              </Button>
            )}
          </div>

          <div className="overflow-y-auto pr-1 flex-1 min-h-0">
            {filteredEditBrands.length === 0 ? (
              <div className="text-center py-6 text-sm text-slate-400">
                {normalizedBrandItems.length === 0
                  ? 'No hay marcas creadas aún'
                  : 'No se encontraron marcas coincidentes.'}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredEditBrands.map((brandItem) => {
                  const count = brandProductCounts.get(brandItem.id) || 0;
                  return (
                    <Card
                      key={brandItem.id}
                      className="border-slate-200 rounded-xl px-2.5 py-2 bg-white shadow-2xs flex-row items-center justify-between gap-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => openEditBrandModal(brandItem)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5 cursor-pointer hover:text-[#1b4d3e] transition-colors"
                        title="Editar marca"
                      >
                        <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                          {brandItem.imageUrl ? (
                            <img
                              src={brandItem.imageUrl}
                              alt={brandItem.name}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <IoImageOutline className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-sm text-slate-800 truncate">
                              {brandItem.name}
                            </span>
                            <Badge
                              variant="outline"
                              size="xs"
                              className="bg-slate-50 text-slate-600 tabular-nums shrink-0"
                              title={`${count} ${count === 1 ? 'producto' : 'productos'}`}
                            >
                              {count}
                            </Badge>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditBrandModal(brandItem)}
                          className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-500 hover:text-[#1b4d3e] hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                          title="Editar marca"
                          aria-label={`Editar marca ${brandItem.name}`}
                        >
                          <SquarePenIcon className="w-4 h-4" />
                        </button>
                        {canManageCatalog && onDeleteBrand && (
                          <button
                            type="button"
                            onClick={() => setBrandToDelete(brandItem)}
                            className="icon-btn inline-flex items-center justify-center size-9 md:size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                            title="Eliminar marca"
                            aria-label={`Eliminar marca ${brandItem.name}`}
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100 shrink-0 flex-row justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEditBrandsModal(false)}
              className="rounded-xl text-sm md:text-xs font-semibold"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL: CREAR / EDITAR MARCA (NOMBRE E IMAGEN)
          ======================================================== */}
      <Dialog
        open={Boolean(brandModalMode)}
        onOpenChange={(open) => {
          if (!open) handleCloseEditBrandModal();
        }}
      >
        <DialogContent className="md:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-3.5">
          <DialogHeader className="text-left pr-8">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              {brandModalMode === 'create' ? 'Nueva marca' : 'Editar marca'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              {brandModalMode === 'create' ? (
                'Define el nombre y el logotipo opcional de tu nueva marca.'
              ) : (
                <>
                  Actualiza el logotipo o el nombre de{' '}
                  <strong className="text-slate-900">{renameBrandTarget}</strong>. Los productos asociados mantendrán su vínculo.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label className="block text-xs font-bold text-slate-700">
              Imagen o logotipo de la marca
            </Label>
            <input
              ref={brandImageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/avif,.avif,.webp,.png,.jpg,.jpeg"
              onChange={handleBrandImageFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="w-16 h-16 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                {editingBrandImageUrl ? (
                  <img
                    src={editingBrandImageUrl}
                    alt={newBrandName || renameBrandTarget || 'Marca'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <IoImageOutline className="w-6 h-6 text-slate-400" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingBrandImage || isSavingBrandEdit}
                    onClick={() => brandImageInputRef.current?.click()}
                    className="h-8 rounded-lg text-xs font-semibold bg-white"
                  >
                    {isUploadingBrandImage ? (
                      <>
                        <Spinner className="w-3.5 h-3.5" />
                        Subiendo...
                      </>
                    ) : editingBrandImageUrl ? (
                      'Cambiar imagen'
                    ) : (
                      'Subir imagen'
                    )}
                  </Button>
                  {editingBrandImageUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isUploadingBrandImage || isSavingBrandEdit}
                      onClick={handleRemoveEditingBrandImage}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                    >
                      <IoTrashOutline className="w-3.5 h-3.5" />
                      Quitar
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">
                  PNG, JPG, WEBP o AVIF · Máx. 5 MB
                </p>
              </div>
            </div>
            {brandImageError && (
              <p className="text-xs text-rose-600 font-medium">{brandImageError}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rename-brand-input" className="block text-xs font-bold text-slate-700">
              Nombre de la marca <span className="text-rose-500">*</span>
            </Label>
            <Input
              id="rename-brand-input"
              type="text"
              placeholder="Ej: Shoei, Alpinestars, KTM..."
              value={newBrandName}
              disabled={isSavingBrandEdit}
              onChange={(e) => setNewBrandName(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  newBrandName.trim() &&
                  !isUploadingBrandImage &&
                  !isSavingBrandEdit
                ) {
                  e.preventDefault();
                  void handleConfirmBrandSave();
                }
              }}
              className="h-11 md:h-9 rounded-lg border-slate-300 text-base md:text-xs"
              autoFocus
            />
          </div>

          <DialogFooter className="pt-1 flex-row justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isUploadingBrandImage || isSavingBrandEdit}
              onClick={handleCloseEditBrandModal}
              className="flex-1 min-w-0 sm:flex-none rounded-xl text-xs font-bold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!newBrandName.trim() || isUploadingBrandImage || isSavingBrandEdit}
              onClick={() => void handleConfirmBrandSave()}
              className="flex-1 min-w-0 sm:flex-none px-4 rounded-xl bg-[#1b4d3e] text-white text-xs font-bold hover:bg-[#164034]"
            >
              {isSavingBrandEdit ? (
                <>
                  <Spinner className="w-3.5 h-3.5" />
                  Guardando...
                </>
              ) : brandModalMode === 'create' ? (
                'Crear marca'
              ) : (
                'Guardar cambios'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          MODAL: CONFIRMAR ELIMINACIÓN SEGURA DE MARCA
          ======================================================== */}
      <AlertDialog
        open={Boolean(brandToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeletingBrand) setBrandToDelete(null);
        }}
      >
        <AlertDialogContent className="sm:max-w-md p-4 sm:p-5 gap-3">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              ¿Eliminar “{brandToDelete?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs sm:text-sm text-slate-500 leading-snug">
              Sus productos no se eliminarán: conservarán sus demás datos y quedarán sin marca asignada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-1 flex-row justify-end gap-2">
            <AlertDialogCancel
              disabled={isDeletingBrand}
              className="flex-1 min-w-0 sm:flex-none rounded-xl text-xs font-semibold mt-0"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingBrand}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDeleteBrand();
              }}
              className="flex-1 min-w-0 sm:flex-none rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {isDeletingBrand ? (
                <>
                  <Spinner className="w-3.5 h-3.5 text-white" />
                  <span>Eliminando...</span>
                </>
              ) : (
                'Eliminar marca'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================
          MODAL: CONFIRMAR ELIMINACIÓN DE PRODUCTO
          ======================================================== */}
      <AlertDialog
        open={Boolean(productToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeletingProduct) setProductToDelete(null);
        }}
      >
        <AlertDialogContent className="sm:max-w-md p-4 sm:p-5 gap-3">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              ¿Eliminar este producto?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs sm:text-sm text-slate-500 leading-snug">
              El producto va a desaparecer de tu tienda y no vas a poder recuperarlo.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {productToDelete && (
            <div className="flex items-center gap-2.5 py-0.5">
              <div className="w-10 h-10 bg-slate-100 rounded-lg overflow-hidden shrink-0 flex items-center justify-center border border-slate-200">
                {resolveProductCoverImage(productToDelete) ? (
                  <img
                    src={resolveProductCoverImage(productToDelete) || undefined}
                    alt={productToDelete.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#edf2f7] flex items-center justify-center text-slate-300">
                    <IoCubeOutline className="w-5 h-5 text-slate-300" />
                  </div>
                )}
              </div>
              <div className="font-bold text-sm text-slate-800 line-clamp-2">
                {productToDelete.name}
              </div>
            </div>
          )}

          <AlertDialogFooter className="pt-1 flex-row justify-end gap-2">
            <AlertDialogCancel disabled={isDeletingProduct} className="flex-1 min-w-0 sm:flex-none rounded-lg text-xs sm:text-sm font-semibold">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingProduct}
              onClick={async (e) => {
                e.preventDefault();
                if (!productToDelete) return;
                try {
                  setIsDeletingProduct(true);
                  const res = (await Promise.resolve(onDeleteProduct(productToDelete.id))) as any;
                  if (res && typeof res === 'object' && 'success' in res && res.success === false) {
                    notifyAction(res.error || 'No se pudo eliminar el producto', 'error');
                    return;
                  }
                  setProductToDelete(null);
                  notifyAction('Producto eliminado');
                } catch (err: any) {
                  console.error('Error al eliminar producto:', err);
                  notifyAction(err?.message || 'No se pudo eliminar el producto', 'error');
                } finally {
                  setIsDeletingProduct(false);
                }
              }}
              className="flex-1 min-w-0 sm:flex-none px-4 bg-[#dc2626] hover:bg-[#b91c1c] text-white rounded-lg text-xs sm:text-sm font-semibold"
            >
              {isDeletingProduct ? (
                <>
                  <Spinner className="size-3.5 text-white" />
                  <span>Eliminando...</span>
                </>
              ) : (
                <span>Sí, eliminar</span>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de Límite de Productos Alcanzado */}
      <Dialog open={showLimitModal} onOpenChange={setShowLimitModal}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
            <IoAlertCircleOutline className="w-6 h-6" />
          </div>

          <DialogHeader className="text-left space-y-1.5">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Límite de productos alcanzado
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-600 leading-snug">
              Tu{' '}
              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-bold tracking-wider uppercase align-middle ${planMeta.badgeClass}`}>
                {planDisplayName}
              </span>{' '}
              permite publicar hasta <strong>{effectiveProductLimit} productos</strong> y ya cuentas con <strong>{products.length} productos</strong> registrados.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-0.5">
            {canManageBilling && onOpenPlanModal && (
              <Button
                type="button"
                onClick={() => {
                  setShowLimitModal(false);
                  onOpenPlanModal();
                }}
                className="w-full sm:flex-1 h-9 bg-[#1b4d3e] hover:bg-[#153e32] text-white rounded-xl text-xs font-bold"
              >
                Mejorar mi Plan
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowLimitModal(false)}
              className="w-full sm:w-auto h-9 rounded-xl text-xs font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Producto archivado bloqueado */}
      <Dialog
        open={Boolean(lockedArchivedProduct)}
        onOpenChange={(open) => {
          if (!open) setLockedArchivedProduct(null);
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
            <IoArchiveOutline className="w-6 h-6" />
          </div>

          <DialogHeader className="text-left space-y-1.5">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Producto archivado por límite de plan
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 leading-snug">
              El producto <strong className="text-slate-900 font-semibold">&quot;{lockedArchivedProduct?.name}&quot;</strong> fue archivado automáticamente porque supera la capacidad de <strong className="text-slate-900 font-semibold">{effectiveProductLimit ?? 15} productos</strong> de tu{' '}
              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs md:text-[0.625rem] font-bold tracking-wider uppercase align-middle ${planMeta.badgeClass}`}>
                {planDisplayName}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2.5 border-t border-slate-100">
            {canManageBilling && onOpenPlanModal && (
              <Button
                type="button"
                onClick={() => {
                  setLockedArchivedProduct(null);
                  onOpenPlanModal();
                }}
                className="w-full sm:flex-1 h-9 bg-[#1b4d3e] hover:bg-[#153e32] text-white rounded-xl text-xs font-bold"
              >
                Mejorar mi Plan
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setLockedArchivedProduct(null)}
              className="w-full sm:w-auto h-9 rounded-xl text-xs font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Tu catálogo público */}
      <Dialog open={showCatalogLinkModal} onOpenChange={setShowCatalogLinkModal}>
        <DialogContent className="sm:max-w-md p-4 sm:p-5 text-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#ecfdf5] text-[#1b4d3e] flex items-center justify-center mx-auto">
            <IoCheckmarkCircle className="w-6 h-6" />
          </div>

          <DialogHeader className="text-center sm:text-center space-y-1">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Tu catálogo público
            </DialogTitle>
            <DialogDescription className="hidden md:block text-xs sm:text-sm text-slate-500 leading-snug">
              Comparte este enlace por WhatsApp o redes sociales para que tus clientes vean tus productos.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl border border-slate-200 p-2.5 bg-slate-50/50 space-y-2 text-left">
            <div className="text-xs sm:text-sm font-medium text-slate-800 break-all px-1">
              {publicCatalogUrl}
            </div>
            <Button
              type="button"
              onClick={async () => {
                await copyTextToClipboard(publicCatalogUrl);
                setCopiedCatalogUrl(true);
                notifyAction('Enlace de catálogo copiado', 'success', { durationMs: 2000 });
                setTimeout(() => setCopiedCatalogUrl(false), 2000);
              }}
              className="w-full h-9 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold"
            >
              {copiedCatalogUrl ? (
                <>
                  <IoCheckmarkOutline className="w-4 h-4" />
                  <span>Enlace copiado</span>
                </>
              ) : (
                <>
                  <IoCopyOutline className="w-4 h-4" />
                  <span>Copiar enlace</span>
                </>
              )}
            </Button>
          </div>

          <DialogFooter className="flex-col sm:flex-row items-center justify-center gap-2 pt-0.5">
            <Button
              asChild
              variant="outline"
              className="w-full sm:flex-1 h-9 rounded-xl text-sm font-medium"
            >
              <a
                href={publicCatalogUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <IoOpenOutline className="w-4 h-4" />
                <span>Abrir catálogo</span>
              </a>
            </Button>
            <Button
              type="button"
              onClick={() => setShowCatalogLinkModal(false)}
              className="w-full sm:w-auto h-9 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              Ok
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mobile Floating Selection Action Bar */}
      {mobileSelectionMode && canManageCatalog && selectedIds.size > 0 && (
        <div className="md:hidden fixed bottom-[max(4.25rem,calc(4.25rem+env(safe-area-inset-bottom)))] left-3 right-3 z-50">
          <Button
            type="button"
            onClick={() => setShowMobileBulkActionsSheet(true)}
            className="w-full h-12 px-4 rounded-2xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-bold shadow-xl justify-between select-none active:scale-[0.98]"
          >
            <span className="tabular-nums">{selectedIds.size} Seleccionados</span>
            <span>Acciones</span>
          </Button>
        </div>
      )}

      {/* Modal: Mobile Actions Sheet */}
      <Sheet open={showMobileActionsSheet} onOpenChange={setShowMobileActionsSheet}>
        <SheetContent
          side="bottom"
          className="md:max-w-md md:mx-auto rounded-t-3xl md:rounded-2xl md:mb-6 max-h-[85dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-2"
        >
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto md:hidden" />
          <SheetHeader className="text-left pb-1.5 border-b border-slate-100 pr-8">
            <SheetTitle className="text-base font-bold text-slate-900">Opciones</SheetTitle>
            <SheetDescription className="sr-only">
              Acciones rápidas del catálogo de productos
            </SheetDescription>
          </SheetHeader>

          <div className="divide-y divide-slate-100">
            {canManageCatalog && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setMobileSelectionMode(true);
                    setSelectedIds(new Set());
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-semibold text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <IoCheckboxOutline className="w-4 h-4 text-[#164e43]" />
                    <span>Seleccionar productos</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setShowImportCatalogModal(true);
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <TrayUploadIcon className="w-4 h-4 text-slate-500" />
                    <span>Importar desde CSV</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setShowPlanillaModal(true);
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <IoDocumentTextOutline className="w-4 h-4 text-slate-500" />
                    <span>Editar por planilla (Excel)</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    handleOpenPriceModal();
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <IoPencilOutline className="w-4 h-4 text-slate-500" />
                    <span>Editar precios masivamente</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    handleOpenStockModal();
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <IoCubeOutline className="w-4 h-4 text-slate-500" />
                    <span>Editar stocks masivamente</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setShowDimensionsModal(true);
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <SquarePenIcon className="w-4 h-4 text-slate-500" />
                    <span>Carga de dimensiones</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                {moduleMayoristas && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setShowMobileActionsSheet(false);
                      setWholesaleTableSearch('');
                      setShowWholesaleTableModal(true);
                    }}
                    className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                  >
                    <span className="flex items-center gap-3">
                      <IoTableRowsOutline className="w-4 h-4 text-slate-500" />
                      <span>Tabla mayorista</span>
                    </span>
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setEditCategoriesSearch('');
                    setShowEditCategoriesModal(true);
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <SquarePenIcon className="w-4 h-4 text-slate-500" />
                    <span>Editar categorías</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setEditBrandsSearch('');
                    setShowEditBrandsModal(true);
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <IoPricetagOutline className="w-4 h-4 text-slate-500" />
                    <span>Editar marcas</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    handleSortAlphabetically();
                  }}
                  className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
                >
                  <span className="flex items-center gap-3">
                    <SortDescendingIcon className="w-4 h-4 text-slate-500" />
                    <span>Ordenar alfabéticamente</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </Button>
              </>
            )}

            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowMobileActionsSheet(false);
                setShowHelpModal(true);
              }}
              className="w-full h-auto rounded-none px-0 py-3 justify-between text-left text-sm font-medium text-slate-800 hover:bg-transparent hover:text-[#1b4d3e]"
            >
              <span className="flex items-center gap-3">
                <IoBookOutline className="w-4 h-4 text-slate-500" />
                <span>Ver guía rápida</span>
              </span>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Mobile Bulk Actions Sheet (for selected products) */}
      <Sheet open={showMobileBulkActionsSheet} onOpenChange={setShowMobileBulkActionsSheet}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-3 md:hidden"
        >
          <SheetHeader className="p-0 border-0">
            <SheetTitle className="tabular-nums">{selectedIds.size} Seleccionados</SheetTitle>
            <SheetDescription className="sr-only">
              Acciones en lote para los productos seleccionados.
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase text-slate-400">CAMBIAR ESTADO</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { key: 'Disponible:', label: 'Disponible', dotClass: 'bg-emerald-500' },
                  { key: 'Sin stock:', label: 'Sin stock', dotClass: 'bg-rose-500' },
                  { key: 'Oculto:', label: 'Oculto', dotClass: 'bg-slate-400' },
                  { key: 'A consultar:', label: 'A consultar', dotClass: 'bg-sky-500' },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.key}
                  type="button"
                  variant="outline"
                  disabled={isBulkProcessing}
                  onClick={() => void handleBulkUpdateAvailability(opt.key)}
                  className="min-h-11 h-auto px-2.5 py-2 rounded-xl border-slate-200 justify-start text-xs font-semibold text-slate-800 select-none active:scale-[0.98]"
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`} />
                  <span className="truncate">{opt.label}</span>
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase text-slate-400">ELIMINAR</div>
            <Button
              type="button"
              variant="outline"
              disabled={isBulkProcessing}
              onClick={() => {
                setShowMobileBulkActionsSheet(false);
                setShowBulkDeleteModal(true);
              }}
              className="w-full min-h-11 h-auto px-3 py-2.5 rounded-xl border-rose-200 bg-rose-50/50 hover:bg-rose-50 text-rose-700 justify-start gap-2.5 text-sm font-semibold select-none active:scale-[0.98]"
            >
              <IoTrashOutline className="w-4 h-4 shrink-0" />
              <span>Eliminar {selectedIds.size} producto(s)</span>
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Modal: Guía rápida de Productos */}
      <Dialog open={showHelpModal} onOpenChange={setShowHelpModal}>
        <DialogContent className="sm:max-w-md p-4 sm:p-5 gap-3">
          <DialogHeader className="text-left pr-8">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#1b4d3e] flex items-center justify-center shrink-0">
                <IoBookOutline className="w-4 h-4" />
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                Guía rápida de Productos
              </DialogTitle>
            </div>
          </DialogHeader>

          <ul className="space-y-2 text-xs sm:text-sm text-slate-600 leading-snug">
            <li className="flex gap-2">
              <span className="font-bold text-[#1b4d3e]">1.</span>
              <span>
                Haz clic en <strong className="text-slate-800">+ Nuevo producto</strong> para cargar fotos, variantes (tallas o colores), stock y opciones avanzadas como SKU o peso.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="font-bold text-[#1b4d3e]">2.</span>
              <span>
                Cambia la disponibilidad (<strong className="text-slate-800">Disponible, Promocional, Sin stock, Oculto</strong>) directo desde la tabla o selecciona varios productos para editar en bloque.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="font-bold text-[#1b4d3e]">3.</span>
              <span>
                Usa el menú <strong className="text-slate-800">...</strong> para importar CSV, actualizar por planilla Excel o <strong className="text-slate-800">editar tus categorías</strong>.
              </span>
            </li>
          </ul>

          <DialogFooter className="pt-1">
            <Button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="px-5 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Confirmación de Eliminación Masiva */}
      <AlertDialog
        open={showBulkDeleteModal}
        onOpenChange={(open) => {
          if (!open && !isBulkProcessing) setShowBulkDeleteModal(false);
        }}
      >
        <AlertDialogContent className="sm:max-w-md p-4 sm:p-5 gap-3">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              Eliminar {selectedIds.size} producto(s)
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs sm:text-sm text-slate-600 leading-snug">
              ¿Estás seguro de eliminar los productos seleccionados? Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-2 flex-row justify-end gap-2.5">
            <AlertDialogCancel disabled={isBulkProcessing} className="flex-1 min-w-0 sm:flex-none rounded-xl text-sm font-semibold">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isBulkProcessing}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmBulkDelete();
              }}
              className="flex-1 min-w-0 sm:flex-none px-5 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white text-sm font-semibold"
            >
              {isBulkProcessing ? (
                <>
                  <Spinner className="size-3.5 text-white" />
                  <span>Eliminando...</span>
                </>
              ) : (
                <span>Sí, eliminar</span>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Native Mobile Bottom Sheet / Modal: Configurar precio promocional */}
      <Sheet
        open={Boolean(promoSheetProduct)}
        onOpenChange={(open) => {
          if (!open && !isSavingPromo) setPromoSheetProduct(null);
        }}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="md:max-w-md md:mx-auto rounded-t-3xl md:rounded-2xl md:mb-6 max-h-[88dvh] overflow-y-auto p-0 gap-0 z-[140]"
        >
          <SheetTitle className="sr-only">Precio promocional</SheetTitle>
          <SheetDescription className="sr-only">
            Configura el precio original tachado y el precio promocional del producto
          </SheetDescription>
          {promoSheetProduct && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveQuickPromo(promoSheetProduct);
              }}
              className="flex flex-col"
            >
              {/* Drag Handle (Mobile native bottom sheet style) */}
              <div className="pt-2.5 pb-1 md:hidden">
                <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto" />
              </div>

              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    Precio promocional
                  </h3>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={isSavingPromo}
                  onClick={() => setPromoSheetProduct(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </Button>
              </div>

              <div className="p-3.5 sm:p-4 space-y-3">
                {/* Product summary & live crossed-out price preview */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {resolveProductCoverImage(promoSheetProduct) ? (
                        <img
                          src={resolveProductCoverImage(promoSheetProduct) || undefined}
                          alt={promoSheetProduct.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <IoCubeOutline className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {promoSheetProduct.name}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                    {Number(promoOriginalPrice) > 0 && (
                      <span className="text-xs text-slate-400 line-through">
                        S/ {formatPriceNumber(promoOriginalPrice)}
                      </span>
                    )}
                    <span className="text-base font-bold text-[#1b4d3e]">
                      {promoSalePrice.trim() !== '' && Number.isFinite(Number(promoSalePrice))
                        ? `S/ ${formatPriceNumber(promoSalePrice)}`
                        : 'S/ --'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700 block">
                      Precio original (tachado)
                    </Label>
                    <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-3 py-2">
                      <span className="text-sm font-medium text-slate-400 mr-2">S/</span>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        inputMode="decimal"
                        value={promoOriginalPrice}
                        onChange={(e) => {
                          setPromoOriginalPrice(e.target.value);
                          if (promoError) setPromoError(null);
                        }}
                        placeholder="Ej: 45.00"
                        className="w-full h-auto p-0 bg-transparent border-0 shadow-none focus-visible:ring-0 text-base text-slate-900 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700 block">
                      Precio promocional (nuevo)
                    </Label>
                    <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-3 py-2">
                      <span className="text-sm font-medium text-slate-400 mr-2">S/</span>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        inputMode="decimal"
                        autoFocus
                        value={promoSalePrice}
                        onChange={(e) => {
                          setPromoSalePrice(e.target.value);
                          if (promoError) setPromoError(null);
                        }}
                        placeholder="Ej: 35.00"
                        className="w-full h-auto p-0 bg-transparent border-0 shadow-none focus-visible:ring-0 text-base text-slate-900 tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {promoError && (
                  <Alert variant="destructive" className="rounded-xl bg-rose-50 border-rose-200 px-3 py-2 text-rose-700">
                    <AlertDescription className="col-span-full text-xs font-medium text-rose-700">
                      {promoError}
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              <div className="px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-100 flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingPromo}
                  onClick={() => setPromoSheetProduct(null)}
                  className="px-4 h-10 rounded-xl text-sm font-semibold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingPromo}
                  className="flex-1 h-10 px-4 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold"
                >
                  {isSavingPromo ? (
                    <>
                      <Spinner className="size-4 text-white" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <span>Aplicar promoción</span>
                  )}
                </Button>
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {/* Modal: Configurar precios al por mayor por producto */}
      <Dialog
        open={Boolean(wholesaleModalProduct)}
        onOpenChange={(open) => {
          if (!open && !isSavingWholesaleModal) setWholesaleModalProduct(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-lg max-h-[90dvh] flex flex-col overflow-hidden p-0 gap-0 z-[145] max-sm:inset-x-0 max-sm:left-0 max-sm:right-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:animate-fade-in"
        >
          <DialogHeader className="px-4 sm:px-5 pt-2 sm:pt-3.5 pb-2.5 border-b border-slate-100 text-left flex-row items-start justify-between gap-2.5 space-y-0 shrink-0">
            <div className="space-y-0.5 min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900">
                Precios al por mayor
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Define pedido mínimo y tramos de precio unitario según la cantidad comprada.
              </DialogDescription>
            </div>
            <button
              type="button"
              disabled={isSavingWholesaleModal}
              onClick={() => setWholesaleModalProduct(null)}
              aria-label="Cerrar"
              className="rounded-lg p-1.5 -mr-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
          </DialogHeader>

          {wholesaleModalProduct && (
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {/* Resumen del producto */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                    {resolveProductCoverImage(wholesaleModalProduct) ? (
                      <img
                        src={resolveProductCoverImage(wholesaleModalProduct) || undefined}
                        alt={wholesaleModalProduct.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <IoCubeOutline className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {wholesaleModalProduct.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {wholesaleModalProduct.category || 'General'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs md:text-[0.6875rem] text-slate-400 block">Precio base</span>
                  <span className="text-sm font-bold text-slate-900 tabular-nums">
                    {currencySymbol} {formatPriceNumber(wholesaleModalProduct.price)}
                  </span>
                </div>
              </div>

              {/* Pedido mínimo de compra y múltiplos */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      Pedido mínimo de compra
                    </p>
                    <p className="text-xs text-slate-500">Por defecto: 1 unidad (precio normal)</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      onClick={() => setWholesaleModalMinQty((prev) => Math.max(1, prev - 1))}
                      disabled={wholesaleModalMinQty <= 1}
                      aria-label="Disminuir pedido mínimo"
                      className="rounded-lg"
                    >
                      <IoRemoveOutline className="w-3.5 h-3.5" />
                    </Button>
                    <Input
                      type="number"
                      min={1}
                      value={wholesaleModalMinQty}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setWholesaleModalMinQty(Number.isFinite(val) && val >= 1 ? val : 1);
                      }}
                      className="w-16 h-11 md:h-8 text-center text-base md:text-sm font-semibold tabular-nums rounded-lg"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      onClick={() => setWholesaleModalMinQty((prev) => prev + 1)}
                      aria-label="Aumentar pedido mínimo"
                      className="rounded-lg"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Múltiplos de compra
                    </p>
                    <p className="text-[0.6875rem] text-slate-500">
                      Ej: 6 para vender de 6 en 6 (por defecto: 1)
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      onClick={() => setWholesaleModalStepQty((prev) => Math.max(1, prev - 1))}
                      disabled={wholesaleModalStepQty <= 1}
                      aria-label="Disminuir múltiplo de compra"
                      className="rounded-lg"
                    >
                      <IoRemoveOutline className="w-3.5 h-3.5" />
                    </Button>
                    <Input
                      type="number"
                      min={1}
                      value={wholesaleModalStepQty}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setWholesaleModalStepQty(Number.isFinite(val) && val >= 1 ? val : 1);
                      }}
                      className="w-16 h-11 md:h-8 text-center text-base md:text-sm font-semibold tabular-nums rounded-lg"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      onClick={() => setWholesaleModalStepQty((prev) => prev + 1)}
                      aria-label="Aumentar múltiplo de compra"
                      className="rounded-lg"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                {wholesaleModalMinQty > 1 && (
                  <div className="space-y-1 pt-2 border-t border-slate-100">
                    <Label className="text-xs font-medium text-slate-600">
                      Mensaje para el cliente (opcional)
                    </Label>
                    <Input
                      type="text"
                      value={wholesaleModalMinMsg}
                      onChange={(e) => setWholesaleModalMinMsg(e.target.value)}
                      placeholder={`Ej: Nuestro pedido mínimo es ${wholesaleModalMinQty} unidades por modelo.`}
                      className="h-9 rounded-xl text-xs sm:text-sm"
                    />
                  </div>
                )}
              </div>

              {/* Tramos de precio */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Tramos de precio
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {wholesaleModalTiers.length} configurado{wholesaleModalTiers.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900">Desde 1 unidad</p>
                    <p className="text-xs md:text-[0.6875rem] text-slate-500">Precio normal</p>
                  </div>
                  <span className="text-xs font-medium text-slate-500 tabular-nums select-none">
                    —
                  </span>
                </div>

                {wholesaleModalTiers.length > 0 && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                    <Table noWrapper>
                      <TableHeader className="bg-slate-50">
                        <TableRow className="border-b border-slate-200 hover:bg-slate-50 text-xs md:text-[0.6875rem] font-semibold text-slate-500">
                          <TableHead className="py-2 px-3">Desde</TableHead>
                          <TableHead className="py-2 px-3">Precio / Desc.</TableHead>
                          <TableHead className="py-2 px-3">Detalle</TableHead>
                          <TableHead className="py-2 px-3 w-10 text-right" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {wholesaleModalTiers.map((tier) => {
                          const isPercent =
                            tier.discountType === 'percent' && tier.discountPercent != null;
                          const basePrice = Number(wholesaleModalProduct.price || 0);
                          const pct =
                            !isPercent && basePrice > 0 && tier.unitPrice < basePrice
                              ? Math.round(((basePrice - tier.unitPrice) / basePrice) * 100)
                              : 0;
                          return (
                            <TableRow key={tier.id} className="text-xs">
                              <TableCell className="py-2 px-3 font-semibold text-slate-900 tabular-nums">
                                {tier.minQuantity} unidades
                              </TableCell>
                              <TableCell
                                className={`py-2 px-3 font-semibold tabular-nums ${
                                  isPercent ? 'text-emerald-700' : 'text-slate-900'
                                }`}
                              >
                                {isPercent
                                  ? `-${tier.discountPercent}%`
                                  : `${currencySymbol} ${formatPriceNumber(tier.unitPrice)}`}
                              </TableCell>
                              <TableCell className="py-2 px-3 text-slate-500 font-medium tabular-nums">
                                {isPercent ? (
                                  'Sobre variante'
                                ) : pct > 0 ? (
                                  <span className="text-emerald-700">-{pct}%</span>
                                ) : (
                                  '—'
                                )}
                              </TableCell>
                              <TableCell className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setWholesaleModalTiers((prev) =>
                                      prev.filter((t) => t.id !== tier.id)
                                    )
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  aria-label={`Eliminar tramo desde ${tier.minQuantity}`}
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {/* Fila inline para agregar tramo */}
                {(() => {
                  const draftCheck = parseDraftTier(
                    wholesaleDraftQty,
                    wholesaleDraftPrice,
                    wholesaleDraftMode
                  );
                  return (
                    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">
                          Tipo de tramo
                        </span>
                        <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setWholesaleDraftMode('fixed');
                              setWholesaleDraftPrice('');
                              if (wholesaleModalError) setWholesaleModalError(null);
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              wholesaleDraftMode === 'fixed'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Precio fijo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setWholesaleDraftMode('percent');
                              setWholesaleDraftPrice('');
                              if (wholesaleModalError) setWholesaleModalError(null);
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              wholesaleDraftMode === 'percent'
                                ? 'bg-white text-[#1b4d3e] shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            % Desc.
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={2}
                          inputMode="numeric"
                          value={wholesaleDraftQty}
                          onChange={(e) => {
                            setWholesaleDraftQty(e.target.value);
                            if (wholesaleModalError) setWholesaleModalError(null);
                          }}
                          placeholder="Ej: 50"
                          className="w-20 h-10 rounded-xl text-center text-sm font-medium tabular-nums"
                        />
                        <InputGroup className="flex-1 h-10 rounded-xl bg-white border-slate-200 shadow-none">
                          <InputGroupAddon align="inline-start">
                            <InputGroupText className="text-xs font-semibold text-slate-400">
                              {wholesaleDraftMode === 'percent' ? '%' : currencyCode}
                            </InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            type="number"
                            min={wholesaleDraftMode === 'percent' ? 0.01 : 0}
                            max={wholesaleDraftMode === 'percent' ? 99.99 : undefined}
                            step="0.01"
                            inputMode="decimal"
                            value={wholesaleDraftPrice}
                            onChange={(e) => {
                              setWholesaleDraftPrice(e.target.value);
                              if (wholesaleModalError) setWholesaleModalError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddWholesaleModalTier();
                              }
                            }}
                            placeholder={wholesaleDraftMode === 'percent' ? '15' : '0,00'}
                            className="text-sm font-medium tabular-nums"
                          />
                        </InputGroup>
                        <button
                          type="button"
                          onClick={handleAddWholesaleModalTier}
                          aria-label="Confirmar tramo"
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            draftCheck.isValid
                              ? 'bg-[#1b4d3e] text-white hover:bg-[#153e32]'
                              : 'bg-[#1b4d3e]/35 text-white/90 hover:bg-[#1b4d3e]/50'
                          }`}
                        >
                          <IoCheckmarkOutline className="w-4 h-4" />
                        </button>
                        {(wholesaleDraftQty || wholesaleDraftPrice) && (
                          <button
                            type="button"
                            onClick={() => {
                              setWholesaleDraftQty('');
                              setWholesaleDraftPrice('');
                              setWholesaleModalError(null);
                            }}
                            aria-label="Limpiar borrador de tramo"
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Sumar variantes si el producto tiene variantes */}
              {Array.isArray(wholesaleModalProduct.variants) &&
                wholesaleModalProduct.variants.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          Sumar cantidades de las variantes
                        </p>
                        <p className="hidden md:block text-xs md:text-[0.6875rem] text-slate-500">
                          Las variantes del mismo producto cuentan juntas para alcanzar el tramo.
                        </p>
                      </div>
                      <Switch
                        checked={wholesaleModalSumVariants}
                        onCheckedChange={setWholesaleModalSumVariants}
                      />
                    </div>
                    {(() => {
                      if (!wholesaleModalSumVariants) return null;
                      const skuPrices = new Set(
                        (wholesaleModalProduct.skus || [])
                          .filter((s) => s.visible !== false && typeof s.price === 'number')
                          .map((s) => Number(s.price))
                      );
                      const hasDiff = skuPrices.size > 1;
                      const hasFixed =
                        wholesaleDraftMode === 'fixed' ||
                        wholesaleModalTiers.some((t) => t.discountType !== 'percent');
                      if (!hasDiff || !hasFixed) return null;
                      return (
                        <p className="text-[0.71875rem] text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-xl px-3 py-2 leading-snug">
                          ¿Tus variantes valen distinto? Usa <span className="font-semibold">% de descuento</span> o configura excepciones en <span className="font-semibold">Variantes → Combinaciones</span>.
                        </p>
                      );
                    })()}
                  </div>
                )}

              {wholesaleModalError && (
                <Alert variant="destructive" className="rounded-xl bg-rose-50 border-rose-200 px-3 py-2 text-rose-700">
                  <AlertDescription className="text-xs font-medium text-rose-700">
                    {wholesaleModalError}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          <DialogFooter className="px-4 sm:px-5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-100 flex-row justify-end gap-2 shrink-0 bg-white">
            <Button
              type="button"
              variant="outline"
              disabled={isSavingWholesaleModal}
              onClick={() => setWholesaleModalProduct(null)}
              className="flex-1 sm:flex-none h-11 sm:h-8.5 rounded-xl text-sm sm:text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isSavingWholesaleModal}
              onClick={() => void handleSaveWholesaleModal()}
              className="flex-1 sm:flex-none h-11 sm:h-8.5 px-4 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm sm:text-xs font-semibold"
            >
              {isSavingWholesaleModal ? (
                <>
                  <Spinner className="size-3.5 text-white" />
                  <span>Guardando...</span>
                </>
              ) : (
                'Guardar'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Tabla general de precios al por mayor */}
      <Dialog open={showWholesaleTableModal} onOpenChange={setShowWholesaleTableModal}>
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-4xl max-h-[90dvh] flex flex-col overflow-hidden p-0 gap-0 z-[135] max-sm:inset-x-0 max-sm:left-0 max-sm:right-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:animate-fade-in"
        >
          <DialogHeader className="px-4 sm:px-5 pt-2 sm:pt-3.5 pb-2.5 border-b border-slate-100 text-left flex-row items-start justify-between gap-2.5 space-y-0 shrink-0">
            <div className="space-y-0.5 min-w-0">
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                Tabla de precios al por mayor
              </DialogTitle>
              <DialogDescription className="hidden md:block text-xs text-slate-500">
                Revisa pedidos mínimos, tramos de precio y configuración por variantes de todo tu catálogo.
              </DialogDescription>
            </div>
            <button
              type="button"
              onClick={() => setShowWholesaleTableModal(false)}
              aria-label="Cerrar"
              className="rounded-lg p-1.5 -mr-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
          </DialogHeader>

          <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 bg-slate-50/50">
            <InputGroup className="h-9 rounded-xl bg-white border-slate-200 shadow-none">
              <InputGroupAddon align="inline-start" className="text-slate-400">
                <IoSearchOutline className="w-4 h-4" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={wholesaleTableSearch}
                onChange={(e) => setWholesaleTableSearch(e.target.value)}
                placeholder="Buscar producto en la tabla mayorista..."
              />
            </InputGroup>
          </div>

          <div ref={wholesaleTableScrollRef} className="flex-1 min-h-0 overflow-auto">
            <Table noWrapper>
              <TableHeader className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                <TableRow className="border-b border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-500">
                  <TableHead className="py-1.5 pl-3.5 sm:pl-4 pr-2.5">Producto</TableHead>
                  <TableHead className="py-1.5 px-2.5">Precio base</TableHead>
                  <TableHead className="py-1.5 px-2.5">Pedido mínimo</TableHead>
                  <TableHead className="py-1.5 px-2.5">Tramos mayoristas</TableHead>
                  <TableHead className="py-1.5 px-2.5">Variantes</TableHead>
                  <TableHead className="py-1.5 pl-2.5 pr-3.5 sm:pr-4 text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {wholesalePaddingTop > 0 && (
                  <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                    <TableCell colSpan={6} style={{ height: `${wholesalePaddingTop}px`, padding: 0, border: 0 }} />
                  </TableRow>
                )}
                {(wholesaleVirtualItems.length > 0
                  ? wholesaleVirtualItems.map((vi) => ({
                      prod: filteredWholesaleProducts[vi.index],
                      index: vi.index,
                    }))
                  : filteredWholesaleProducts.slice(0, 20).map((prod, index) => ({ prod, index }))
                ).map(({ prod, index }) => {
                  if (!prod) return null;
                  const tiers = Array.isArray(prod.wholesaleTiers)
                    ? [...prod.wholesaleTiers].sort((a, b) => a.minQuantity - b.minQuantity)
                    : [];
                  const minQty = Math.max(1, prod.wholesaleMinQuantity ?? 1);
                  const stepQty = Math.max(1, prod.wholesaleStepQuantity ?? 1);
                  const hasVariants = Array.isArray(prod.variants) && prod.variants.length > 0;
                  return (
                    <TableRow
                      key={prod.id}
                      data-index={index}
                      ref={wholesaleVirtualItems.length > 0 ? wholesaleTableVirtualizer.measureElement : undefined}
                      className="text-xs"
                    >
                      <TableCell className="py-2 pl-3.5 sm:pl-4 pr-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7.5 h-7.5 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                            {resolveProductCoverImage(prod) ? (
                              <img
                                src={resolveProductCoverImage(prod) || undefined}
                                alt={prod.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <IoCubeOutline className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate max-w-[12.5rem]">
                              {prod.name}
                            </p>
                            <p className="text-xs md:text-[0.6875rem] text-slate-400 truncate">
                              {prod.category || 'General'}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-2 px-2.5 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {prod.productType === 'A consultar:'
                          ? 'A consultar'
                          : `${currencySymbol} ${formatPriceNumber(prod.price)}`}
                      </TableCell>
                      <TableCell className="py-2 px-2.5 text-slate-700 tabular-nums whitespace-nowrap">
                        <div>
                          {minQty} {minQty === 1 ? 'unidad' : 'unidades'}
                        </div>
                        {stepQty > 1 && (
                          <div className="text-[0.6875rem] text-slate-500">
                            De {stepQty} en {stepQty}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-2 px-2.5 text-slate-700 tabular-nums">
                        {tiers.length === 0 ? (
                          <span className="text-slate-400">Sin tramos</span>
                        ) : (
                          <div className="space-y-0.5">
                            {tiers.map((t) => {
                              const isPercent =
                                t.discountType === 'percent' && t.discountPercent != null;
                              return (
                                <div key={t.id} className="whitespace-nowrap">
                                  Desde {t.minQuantity} →{' '}
                                  <span
                                    className={`font-semibold ${
                                      isPercent ? 'text-emerald-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {isPercent
                                      ? `-${t.discountPercent}%`
                                      : `${currencySymbol} ${formatPriceNumber(t.unitPrice)}`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-2 px-2.5 text-slate-600 whitespace-nowrap">
                        {hasVariants
                          ? prod.wholesaleSumVariants !== false
                            ? 'Se suman juntas'
                            : 'Individual por variante'
                          : '—'}
                      </TableCell>
                      <TableCell className="py-2 pl-2.5 pr-3.5 sm:pr-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={Boolean(prod.isArchived)}
                          onClick={() => openWholesaleModal(prod)}
                          className="rounded-lg text-xs font-semibold text-[#164e43] border-slate-200 hover:bg-[#ecfdf5]"
                        >
                          Configurar
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {wholesalePaddingBottom > 0 && (
                  <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                    <TableCell colSpan={6} style={{ height: `${wholesalePaddingBottom}px`, padding: 0, border: 0 }} />
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <DialogFooter className="px-4 sm:px-5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 border-t border-slate-100 flex-row justify-end shrink-0 bg-white">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowWholesaleTableModal(false)}
              className="w-full sm:w-auto h-11 sm:h-8.5 rounded-xl text-sm sm:text-xs font-semibold"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Product Variants Full Page (/dashboard/productos/:productId/variantes/) */}
      {isVariantsPageOpen && (
        <ProductVariantsPage
          key={`variants-${routeProductId}`}
          product={routeProductId ? products.find((p) => p.id === routeProductId) || null : null}
          catalogReady={catalogReady}
          currency={currency}
          moduleMayoristas={moduleMayoristas}
          readOnly={!canManageCatalog}
          routeVariantSection={routeVariantSection}
          onVariantSectionChange={onVariantSectionChange}
          onSaveProduct={async (savedProduct) => {
            if (onUpdateProduct) {
              const res = await Promise.resolve(onUpdateProduct(savedProduct));
              ensureMutationResult(res, 'No se pudieron guardar las variantes.');
            } else if (onUpdateProducts) {
              const updated = products.map((p) => (p.id === savedProduct.id ? savedProduct : p));
              const res = await Promise.resolve(onUpdateProducts(updated));
              ensureMutationResult(res, 'No se pudieron guardar las variantes.');
            }
          }}
          onBackToProduct={() => {
            if (routeProductId) {
              onRouteProductChange?.('edit', routeProductId, 'push');
            } else {
              onRouteProductChange?.(null, null, 'push');
            }
          }}
          onBackToProducts={() => onRouteProductChange?.(null, null, 'push')}
        />
      )}

      {/* Add / Edit Product Drawer (mounted only while open and keyed by product route) */}
      {isDrawerOpen && (
        <AddProductDrawer
          key={
            editingProduct?.id
              ? `edit-${editingProduct.id}`
              : duplicatingProduct?.id
                ? `dup-${duplicatingProduct.id}`
                : 'new-product'
          }
          isOpen={isDrawerOpen}
          onClose={() => closeProductDrawer('push', true)}
          onAddProduct={async (savedProduct) => {
            if (editingProduct) {
              if (onUpdateProduct) {
                const res = await Promise.resolve(onUpdateProduct(savedProduct));
                ensureMutationResult(res, 'No se pudo actualizar el producto.');
              } else if (onUpdateProducts) {
                const updated = products.map((p) => (p.id === savedProduct.id ? savedProduct : p));
                const res = await Promise.resolve(onUpdateProducts(updated));
                ensureMutationResult(res, 'No se pudo actualizar el producto.');
              }
            } else {
              const res = await Promise.resolve(onAddProduct(savedProduct));
              ensureMutationResult(res, 'No se pudo guardar el producto.');
            }
            const savedCategory = (savedProduct.category || 'General').trim() || 'General';
            if (
              selectedCategoryFilter !== 'Categorías' &&
              selectedCategoryFilter.trim().toLowerCase() !== savedCategory.toLowerCase()
            ) {
              setSelectedCategoryFilter('Categorías');
              onCategoryFilterChange?.(null);
            }
            if (searchTerm && !matchesProductSearch(savedProduct, searchTerm)) {
              setSearchTerm('');
            }
            notifyAction('¡Producto guardado!', 'success');
          }}
          onOpenVariantsPage={(targetProductId) => {
            setIsDrawerOpen(false);
            setEditingProduct(null);
            setDuplicatingProduct(null);
            onRouteProductChange?.('variants', targetProductId, 'push', { force: true });
          }}
          existingCategories={categories}
          categoriesFull={normalizedCategoryItems}
          onCreateCategory={onCreateCategory}
          brandsFull={normalizedBrandItems}
          onCreateBrand={onCreateBrand}
          initialProduct={editingProduct || duplicatingProduct}
          isDuplicating={Boolean(duplicatingProduct && !editingProduct)}
          isLimitReached={isLimitReached}
          effectiveLimit={effectiveProductLimit}
          moduleMayoristas={moduleMayoristas}
          currency={currency}
          readOnly={!canManageCatalog}
        />
      )}
    </div>
  );
};
