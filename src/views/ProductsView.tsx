import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Product } from '../types';
import { AddProductDrawer } from './AddProductDrawer';
import { getActiveSession } from '../services/storeService';
import { notifyAction } from '../components/ActionToast';
import { AnchoredPopover } from '../components/AnchoredPopover';
import { useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { generateProductsPlanillaXlsx, parseProductsPlanillaXlsx } from '../utils/planillaExcel';
import { 
  IoAddOutline, 
  IoSearchOutline, 
  IoPencilOutline, 
  IoCloudUploadOutline, 
  IoDocumentTextOutline, 
  IoSwapVerticalOutline, 
  IoReorderTwoOutline, 
  IoChevronDownOutline, 
  IoChevronUpOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoLinkOutline, 
  IoCopyOutline, 
  IoTrashOutline, 
  IoCubeOutline, 
  IoCheckmarkOutline,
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
  IoStar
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

export const GripDotsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className}>
    <circle cx="5.5" cy="3.5" r="1.2" />
    <circle cx="10.5" cy="3.5" r="1.2" />
    <circle cx="5.5" cy="8" r="1.2" />
    <circle cx="10.5" cy="8" r="1.2" />
    <circle cx="5.5" cy="12.5" r="1.2" />
    <circle cx="10.5" cy="12.5" r="1.2" />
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
        ...(Array.isArray(v?.options) ? v.options.map((o) => o?.name || '') : []),
      ])
    : [];

  const searchableText = normalizeSearchText(
    [
      product.name,
      product.description || '',
      product.category || '',
      product.baseProduct || '',
      ...variantTexts,
    ].join(' ')
  );

  return tokens.every((token) => searchableText.includes(token));
};

interface ProductsViewProps {
  products: Product[];
  categories?: string[];
  storeSlug?: string;
  onAddProduct: (product: Product) => Promise<any> | void;
  onUpdateProduct?: (product: Product) => Promise<any> | void;
  onDeleteProduct: (id: string) => void | Promise<any>;
  onUpdateProducts?: (products: Product[]) => Promise<any> | void;
  onRenameCategory?: (oldName: string, newName: string) => void;
  onAddCategory?: (categoryName: string) => void;
  onSaveCatalogOrder?: (categories: string[], products: Product[]) => Promise<void> | void;
  subscription?: any;
  onOpenPlanModal?: () => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  categories: categoriesProp,
  storeSlug,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateProducts,
  onRenameCategory: _onRenameCategory,
  onAddCategory,
  onSaveCatalogOrder,
  subscription,
  onOpenPlanModal,
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [duplicatingProduct, setDuplicatingProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('Categorías');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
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

  const planDisplayName = (() => {
    if (subscription?.planConfigName) return subscription.planConfigName;
    const raw = (subscription?.planName || '').toUpperCase();
    if (raw === 'PLAN_GRATUITO' || raw.includes('GRATUITO')) return 'Plan Gratuito';
    if (raw.includes('INICIAL')) return 'Plan Inicial';
    if (raw.includes('COMERCIAL')) return 'Plan Comercial';
    if (raw.includes('PREMIUM')) return 'Plan Premium';
    return subscription?.planName || 'Plan Gratuito';
  })();

  const activeUnarchivedCount = products.filter((p) => !p.isArchived).length;
  const archivedCount = products.filter((p) => p.isArchived).length;
  const isLimitReached = effectiveProductLimit !== null && activeUnarchivedCount >= effectiveProductLimit;
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [lockedArchivedProduct, setLockedArchivedProduct] = useState<Product | null>(null);

  // Dropdown states
  const [isEditMenuOpen, setIsEditMenuOpen] = useState(false);
  const [editMenuAnchorEl, setEditMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [isMoreActionsOpen, setIsMoreActionsOpen] = useState(false);
  const moreActionsRef = useRef<HTMLDivElement>(null);

  // Modals state
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [showDimensionsModal, setShowDimensionsModal] = useState(false);
  const [showPlanillaModal, setShowPlanillaModal] = useState(false);
  const [showStockModal, setShowStockModal] = useState(false);
  const [stockSearchTerm, setStockSearchTerm] = useState('');
  const [stockEditItems, setStockEditItems] = useState<Record<string, {
    productType: string;
    manageStock: boolean;
    stockQuantity: number;
    price: string;
    previousPrice: string;
  }>>({});
  const [showImportCatalogModal, setShowImportCatalogModal] = useState(false);
  const catalogFileInputRef = useRef<HTMLInputElement>(null);
  const planillaFileInputRef = useRef<HTMLInputElement>(null);
  const dimensionsFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedPlanillaFileName, setSelectedPlanillaFileName] = useState<string | null>(null);
  const [pendingPlanillaProducts, setPendingPlanillaProducts] = useState<Product[] | null>(null);
  const [planillaSummary, setPlanillaSummary] = useState<{ matched: number; changed: number; unmatched: number } | null>(null);
  const [planillaError, setPlanillaError] = useState<string | null>(null);
  const [isDownloadingPlanilla, setIsDownloadingPlanilla] = useState(false);
  const [isSavingPlanilla, setIsSavingPlanilla] = useState(false);
  const [importCatalogError, setImportCatalogError] = useState<string | null>(null);
  const [isImportingCatalog, setIsImportingCatalog] = useState(false);

  const [renameCategoryTarget, setRenameCategoryTarget] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [isAddingCategory, setIsAddingCategory] = useState(false);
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
    | 'stock_desc'
    | 'manual';
  type StockFilter = 'all' | 'unlimited' | 'in_stock' | 'out_of_stock';
  type AvailabilityFilter = 'all' | 'Disponible:' | 'Promocional:' | 'A consultar:' | 'Sin stock:' | 'Oculto:';

  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [sortMenuAnchorEl, setSortMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [showFiltersRow, setShowFiltersRow] = useState(false);
  const [activeFilterMenu, setActiveFilterMenu] = useState<
    'categories' | 'price' | 'stock' | 'availability' | 'more' | null
  >(null);
  const [filterMenuAnchorEl, setFilterMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [selectedFilterCategories, setSelectedFilterCategories] = useState<string[]>([]);
  const [minPriceFilter, setMinPriceFilter] = useState('');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [onlyWithVariants, setOnlyWithVariants] = useState(false);
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [onlyWithCodes, setOnlyWithCodes] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [statusPopoverState, setStatusPopoverState] = useState<{
    productId: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const [statusPopoverMode, setStatusPopoverMode] = useState<'list' | 'promo'>('list');
  const [promoSheetProduct, setPromoSheetProduct] = useState<Product | null>(null);
  const [promoOriginalPrice, setPromoOriginalPrice] = useState('');
  const [promoSalePrice, setPromoSalePrice] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isSavingPromo, setIsSavingPromo] = useState(false);
  const [rowMenuState, setRowMenuState] = useState<{
    productId: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const [showCatalogLinkModal, setShowCatalogLinkModal] = useState(false);
  const [copiedCatalogUrl, setCopiedCatalogUrl] = useState(false);
  const [showMobileActionsSheet, setShowMobileActionsSheet] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);

  // Mass Price Update state (image_4fba3206.png / image_eabae908.png)
  const [priceAction, setPriceAction] = useState<'aumentar' | 'descontar'>('aumentar');
  const [priceTarget, setPriceTarget] = useState<'todos' | 'categoria'>('todos');
  const [priceSelectedCat, setPriceSelectedCat] = useState('');
  const [priceUnit, setPriceUnit] = useState<'S/' | '%'>('S/');
  const [priceAmount, setPriceAmount] = useState('');
  const [applyBasePrice, setApplyBasePrice] = useState(true);
  const [roundAmounts, setRoundAmounts] = useState(false);

  // Mass Dimensions Update state (image_615112c4.png / image_ad3c1d17.png)
  const [dimTarget, setDimTarget] = useState<'todos' | 'categoria'>('todos');
  const [dimSelectedCat, setDimSelectedCat] = useState('');
  const [massWeight, setMassWeight] = useState('');
  const [massDepth, setMassDepth] = useState('');
  const [massHeight, setMassHeight] = useState('');
  const [massWidth, setMassWidth] = useState('');
  const [showCsvAccordion, setShowCsvAccordion] = useState(false);

  // Estado de borrador para reordenamiento por arrastre / deslizamiento
  const [hasOrderChanges, setHasOrderChanges] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [draftProducts, setDraftProducts] = useState<Product[] | null>(null);
  const [draftCategories, setDraftCategories] = useState<string[] | null>(null);
  const [activeDrag, setActiveDrag] = useState<
    { type: 'category'; cat: string } | { type: 'product'; productId: string } | null
  >(null);
  const [dragOverCat, setDragOverCat] = useState<string | null>(null);
  const [dragGhostMeta, setDragGhostMeta] = useState<
    | { type: 'category'; cat: string; count: number; left: number; width: number; offsetY: number; initialTop: number }
    | { type: 'product'; prod: Product; left: number; width: number; offsetY: number; initialTop: number }
    | null
  >(null);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const flipPrevRectsRef = useRef<Map<string, number>>(new Map());

  const displayedProducts = (hasOrderChanges || activeDrag) && draftProducts ? draftProducts : products;

  // Group products by category (solo categorías con al menos un producto, o temporales durante borrador)
  const usedCategoryKeys = new Set(
    displayedProducts.map((p) => (p.category || 'General').trim().toLowerCase()).filter(Boolean)
  );
  const baseRawCategories = Array.from(new Set([
    ...(categoriesProp || [])
      .map((c) => (c || '').trim())
      .filter((c) => c && usedCategoryKeys.has(c.toLowerCase())),
    ...displayedProducts.map((p) => (p.category || 'General').trim()).filter(Boolean)
  ]));
  const baseCategories = baseRawCategories.length > 0 ? baseRawCategories : (displayedProducts.length > 0 ? ['General'] : []);
  const categories = (hasOrderChanges || activeDrag) && draftCategories ? draftCategories : baseCategories;

  const draftCatsRef = useRef<string[]>(categories);
  const draftProdsRef = useRef<Product[]>(displayedProducts);
  draftCatsRef.current = categories;
  draftProdsRef.current = displayedProducts;

  const dragSessionRef = useRef<{
    type: 'category' | 'product';
    cat?: string;
    productId?: string;
    lastPointerY: number;
    prevPointerY: number;
    lastSwapAt: number;
    lastSwapY: number;
    lockedDir: -1 | 0 | 1;
    ghostLeft: number;
    ghostOffsetY: number;
  } | null>(null);

  const snapshotFlipRects = () => {
    const container = listContainerRef.current;
    if (!container) return;
    const map = new Map<string, number>();
    const items = container.querySelectorAll<HTMLElement>('[data-flip-key]');
    items.forEach((el) => {
      const key = el.dataset.flipKey;
      if (!key) return;
      el.style.transition = 'none';
      el.style.transform = '';
      map.set(key, el.getBoundingClientRect().top);
    });
    flipPrevRectsRef.current = map;
  };

  useLayoutEffect(() => {
    const prevMap = flipPrevRectsRef.current;
    if (prevMap.size === 0) return;
    flipPrevRectsRef.current = new Map();

    const container = listContainerRef.current;
    if (!container) return;

    const activeKey = activeDrag
      ? activeDrag.type === 'category'
        ? `cat-${activeDrag.cat}`
        : `prod-${activeDrag.productId}`
      : null;

    const movedElements: HTMLElement[] = [];
    const items = container.querySelectorAll<HTMLElement>('[data-flip-key]');
    items.forEach((el) => {
      const key = el.dataset.flipKey;
      if (!key || key === activeKey) return;
      const prevTop = prevMap.get(key);
      if (prevTop === undefined) return;
      const nextTop = el.getBoundingClientRect().top;
      const deltaY = prevTop - nextTop;
      if (Math.abs(deltaY) < 0.5) return;
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${deltaY}px, 0)`;
      movedElements.push(el);
    });

    if (movedElements.length === 0) return;
    // Force reflow so starting transform applies before transition
    void container.offsetHeight;

    movedElements.forEach((el) => {
      el.style.transition = 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';
    });
  }, [draftCategories, draftProducts, activeDrag]);

  const serializeOrder = (catsList: string[], prodsList: Product[]) =>
    JSON.stringify({
      cats: catsList.map((c) => c.trim().toLowerCase()),
      prods: prodsList.map((p) => [p.id, (p.category || 'General').trim().toLowerCase()]),
    });

  const handleDiscardOrder = () => {
    flipPrevRectsRef.current.clear();
    setHasOrderChanges(false);
    setDraftCategories(null);
    setDraftProducts(null);
    setActiveDrag(null);
    setDragGhostMeta(null);
    setDragOverCat(null);
  };

  const handleSaveOrder = async () => {
    if (isSavingOrder) return;
    const activeLower = new Set(
      displayedProducts.map((p) => (p.category || 'General').trim().toLowerCase()).filter(Boolean)
    );
    const cleanedCats = categories.filter((c) => activeLower.has((c || '').trim().toLowerCase()));
    const orderedProds = displayedProducts.map((p, idx) => ({ ...p, sortOrder: idx }));

    setIsSavingOrder(true);
    try {
      if (onSaveCatalogOrder) {
        await onSaveCatalogOrder(cleanedCats, orderedProds);
      } else if (onUpdateProducts) {
        await onUpdateProducts(orderedProds);
      }
      setHasOrderChanges(false);
      setDraftCategories(null);
      setDraftProducts(null);
      notifyAction('¡Orden guardado con éxito!', 'success');
    } finally {
      setIsSavingOrder(false);
    }
  };

  useUnsavedGuard({
    isDirty: hasOrderChanges,
    save: async () => {
      await handleSaveOrder();
      return true;
    },
    discard: handleDiscardOrder,
  });

  useEffect(() => {
    if (!activeDrag) return;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const updateGhostPosition = (clientY: number) => {
      const sess = dragSessionRef.current;
      const ghostEl = dragGhostRef.current;
      if (!sess || !ghostEl) return;
      const top = Math.max(8, Math.min(window.innerHeight - 48, clientY - sess.ghostOffsetY));
      ghostEl.style.transform = `translate3d(${sess.ghostLeft}px, ${top}px, 0) scale(1.015)`;
    };

    const evaluateSwapAt = (y: number, forceDirectionNeutral = false) => {
      const sess = dragSessionRef.current;
      const container = listContainerRef.current;
      if (!sess || !container) return;

      const dy = y - sess.prevPointerY;
      sess.prevPointerY = y;

      // Unlock reversal hysteresis once pointer moves clearly (>=10px) in opposite direction
      if (sess.lockedDir === 1 && y - sess.lastSwapY < -10) {
        sess.lockedDir = 0;
      } else if (sess.lockedDir === -1 && y - sess.lastSwapY > 10) {
        sess.lockedDir = 0;
      }

      const now = performance.now();
      if (now - sess.lastSwapAt < 75) return;

      if (sess.type === 'category' && sess.cat) {
        const dragCat = sess.cat;
        const blocks = Array.from(container.querySelectorAll<HTMLElement>('[data-cat-block]'));
        for (const el of blocks) {
          const targetCat = el.dataset.catBlock;
          if (!targetCat || targetCat === dragCat) continue;
          const rect = el.getBoundingClientRect();
          if (y >= rect.top - 4 && y <= rect.bottom + 4) {
            const curCats = [...draftCatsRef.current];
            const fromIdx = curCats.indexOf(dragCat);
            const toIdx = curCats.indexOf(targetCat);
            if (fromIdx === -1 || toIdx === -1) continue;

            const movingDown = fromIdx < toIdx;
            const movingUp = fromIdx > toIdx;
            if (movingDown && sess.lockedDir === -1 && !forceDirectionNeutral) continue;
            if (movingUp && sess.lockedDir === 1 && !forceDirectionNeutral) continue;
            if (!forceDirectionNeutral && dy !== 0) {
              if (movingDown && dy < -1.5) continue;
              if (movingUp && dy > 1.5) continue;
            }

            const downThreshold = rect.top + Math.min(rect.height * 0.42, 48);
            const upThreshold = rect.bottom - Math.min(rect.height * 0.42, 48);
            const shouldMove = (movingDown && y >= downThreshold) || (movingUp && y <= upThreshold);

            if (shouldMove) {
              snapshotFlipRects();
              curCats.splice(fromIdx, 1);
              curCats.splice(toIdx, 0, dragCat);
              draftCatsRef.current = curCats;
              setDraftCategories(curCats);
              setHasOrderChanges(true);
              sess.lastSwapAt = now;
              sess.lastSwapY = y;
              sess.lockedDir = movingDown ? 1 : -1;
            }
            break;
          }
        }
      } else if (sess.type === 'product' && sess.productId) {
        const dragProdId = sess.productId;
        const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-prod-row]'));
        for (const el of rows) {
          const targetId = el.dataset.prodId;
          const targetCat = el.dataset.prodCat || 'General';
          if (!targetId || targetId === dragProdId) continue;
          const rect = el.getBoundingClientRect();
          if (y >= rect.top - 3 && y <= rect.bottom + 3) {
            const mid = rect.top + rect.height / 2;
            const placeAfter = y > mid;
            const curProds = [...draftProdsRef.current];
            const fromIdx = curProds.findIndex((p) => p.id === dragProdId);
            const targetIdx = curProds.findIndex((p) => p.id === targetId);
            if (fromIdx === -1 || targetIdx === -1) continue;

            const dragProd = curProds[fromIdx];
            const curCat = (dragProd.category || 'General').trim();
            const sameCat = curCat.toLowerCase() === targetCat.trim().toLowerCase();

            if (sameCat) {
              const movingDown = fromIdx < targetIdx && placeAfter;
              const movingUp = fromIdx > targetIdx && !placeAfter;
              if (!movingDown && !movingUp) break;
              if (movingDown && sess.lockedDir === -1 && !forceDirectionNeutral) break;
              if (movingUp && sess.lockedDir === 1 && !forceDirectionNeutral) break;
            }

            snapshotFlipRects();
            const without = curProds.filter((_, i) => i !== fromIdx);
            const newTargetIdx = without.findIndex((p) => p.id === targetId);
            if (newTargetIdx === -1) break;
            const insertAt = placeAfter ? newTargetIdx + 1 : newTargetIdx;
            without.splice(insertAt, 0, { ...dragProd, category: targetCat });

            draftProdsRef.current = without;
            setDraftProducts(without);
            setDragOverCat(targetCat);
            setHasOrderChanges(true);
            sess.lastSwapAt = now;
            sess.lastSwapY = y;
            sess.lockedDir = fromIdx < targetIdx ? 1 : -1;
            return;
          }
        }

        // Si el puntero está sobre la cabecera o bloque de otra categoría (incluidas colapsadas o vacías)
        const catBlocks = Array.from(container.querySelectorAll<HTMLElement>('[data-cat-block]'));
        for (const block of catBlocks) {
          const targetCat = block.dataset.catBlock;
          if (!targetCat) continue;
          const rect = block.getBoundingClientRect();
          if (y >= rect.top && y <= rect.bottom) {
            const curProds = [...draftProdsRef.current];
            const fromIdx = curProds.findIndex((p) => p.id === dragProdId);
            if (fromIdx === -1) break;
            const dragProd = curProds[fromIdx];
            const curCat = (dragProd.category || 'General').trim();
            if (curCat.toLowerCase() === targetCat.trim().toLowerCase()) {
              setDragOverCat(targetCat);
              break;
            }

            snapshotFlipRects();
            setExpandedCategories((prev) => (prev[targetCat] === false ? { ...prev, [targetCat]: true } : prev));
            const without = curProds.filter((_, i) => i !== fromIdx);
            const firstInTarget = without.findIndex(
              (p) => (p.category || 'General').trim().toLowerCase() === targetCat.trim().toLowerCase()
            );
            const insertAt = firstInTarget !== -1 ? firstInTarget : without.length;
            without.splice(insertAt, 0, { ...dragProd, category: targetCat });

            draftProdsRef.current = without;
            setDraftProducts(without);
            setDragOverCat(targetCat);
            setHasOrderChanges(true);
            sess.lastSwapAt = now;
            sess.lastSwapY = y;
            sess.lockedDir = 0;
            break;
          }
        }
      }
    };

    let rafId = 0;
    const autoScroll = () => {
      const sess = dragSessionRef.current;
      if (sess) {
        const y = sess.lastPointerY;
        const margin = 84;
        let scrollDelta = 0;
        if (y < margin) {
          scrollDelta = -Math.max(4, Math.round((margin - y) / 5));
        } else if (y > window.innerHeight - margin) {
          scrollDelta = Math.max(4, Math.round((y - (window.innerHeight - margin)) / 5));
        }
        if (scrollDelta !== 0) {
          window.scrollBy(0, scrollDelta);
          evaluateSwapAt(y, true);
        }
      }
      rafId = window.requestAnimationFrame(autoScroll);
    };
    rafId = window.requestAnimationFrame(autoScroll);

    const onPointerMove = (ev: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      const y = ev.clientY;
      sess.lastPointerY = y;
      updateGhostPosition(y);
      evaluateSwapAt(y);
    };

    const preventTouchScroll = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault();
    };

    const finishDrag = () => {
      const sess = dragSessionRef.current;
      if (sess) {
        const currentKey = serializeOrder(draftCatsRef.current, draftProdsRef.current);
        if (currentKey === serializeOrder(
          categoriesProp && categoriesProp.length > 0 ? categoriesProp : baseCategories,
          products
        ) && !hasOrderChanges) {
          setDraftCategories(null);
          setDraftProducts(null);
          setHasOrderChanges(false);
        }
      }
      flipPrevRectsRef.current.clear();
      dragSessionRef.current = null;
      setActiveDrag(null);
      setDragGhostMeta(null);
      setDragOverCat(null);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', preventTouchScroll);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [activeDrag]);

  const startCategoryDrag = (e: React.PointerEvent, cat: string, catCount: number) => {
    e.preventDefault();
    e.stopPropagation();
    const headerEl = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-cat-header]');
    const rect = headerEl?.getBoundingClientRect();
    const ghostLeft = rect ? rect.left : 16;
    const ghostWidth = rect ? rect.width : Math.min(window.innerWidth - 32, 680);
    const ghostOffsetY = rect ? Math.max(10, Math.min(rect.height - 10, e.clientY - rect.top)) : 20;
    const initialTop = rect ? rect.top : e.clientY - 20;

    const initCats = [...categories];
    const initProds = [...displayedProducts];
    if (!draftCategories) setDraftCategories(initCats);
    if (!draftProducts) setDraftProducts(initProds);
    draftCatsRef.current = initCats;
    draftProdsRef.current = initProds;
    dragSessionRef.current = {
      type: 'category',
      cat,
      lastPointerY: e.clientY,
      prevPointerY: e.clientY,
      lastSwapAt: 0,
      lastSwapY: e.clientY,
      lockedDir: 0,
      ghostLeft,
      ghostOffsetY,
    };
    setDragGhostMeta({
      type: 'category',
      cat,
      count: catCount,
      left: ghostLeft,
      width: ghostWidth,
      offsetY: ghostOffsetY,
      initialTop,
    });
    setActiveDrag({ type: 'category', cat });
  };

  const startProductDrag = (e: React.PointerEvent, prod: Product, cat: string) => {
    e.preventDefault();
    e.stopPropagation();
    const rowEl = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-prod-row]');
    const rect = rowEl?.getBoundingClientRect();
    const ghostLeft = rect ? rect.left : 16;
    const ghostWidth = rect ? rect.width : Math.min(window.innerWidth - 32, 680);
    const ghostOffsetY = rect ? Math.max(12, Math.min(rect.height - 12, e.clientY - rect.top)) : 28;
    const initialTop = rect ? rect.top : e.clientY - 28;

    const initCats = [...categories];
    const initProds = [...displayedProducts];
    if (!draftCategories) setDraftCategories(initCats);
    if (!draftProducts) setDraftProducts(initProds);
    draftCatsRef.current = initCats;
    draftProdsRef.current = initProds;
    dragSessionRef.current = {
      type: 'product',
      productId: prod.id,
      lastPointerY: e.clientY,
      prevPointerY: e.clientY,
      lastSwapAt: 0,
      lastSwapY: e.clientY,
      lockedDir: 0,
      ghostLeft,
      ghostOffsetY,
    };
    setDragGhostMeta({
      type: 'product',
      prod,
      left: ghostLeft,
      width: ghostWidth,
      offsetY: ghostOffsetY,
      initialTop,
    });
    setDragOverCat(cat);
    setActiveDrag({ type: 'product', productId: prod.id });
  };

  // Filtered products for mass stock update modal
  const filteredStockProducts = displayedProducts.filter((p) =>
    matchesProductSearch(p, stockSearchTerm)
  );

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  const getDomainBase = () => {
    return 'https://lidini.com';
  };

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
  const publicCatalogUrl = effectiveSlug ? `${getDomainBase()}/${effectiveSlug}` : getDomainBase();
  const publicCatalogRelativeHref = effectiveSlug ? `/${effectiveSlug}` : '/';

  const handleCopyProductLink = async (prodId: string) => {
    const baseDomain = getDomainBase();
    const url = effectiveSlug ? `${baseDomain}/${effectiveSlug}/${prodId}` : `${baseDomain}/${prodId}`;
    await copyTextToClipboard(url);
    setCopiedId(prodId);
    notifyAction('Enlace copiado', 'success', { durationMs: 2000 });
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCopyCategoryLink = async (catName: string) => {
    const baseDomain = getDomainBase();
    const cleanCat = catName.trim();
    const url = effectiveSlug ? `${baseDomain}/${effectiveSlug}/${encodeURIComponent(cleanCat)}` : `${baseDomain}/${encodeURIComponent(cleanCat)}`;
    await copyTextToClipboard(url);
    setCopiedId(`cat-${catName}`);
    notifyAction('Enlace copiado', 'success', { durationMs: 2000 });
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Sort alphabetically
  const handleSortAlphabetically = () => {
    const sorted = [...displayedProducts]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p, idx) => ({ ...p, sortOrder: idx }));
    if (onSaveCatalogOrder) {
      onSaveCatalogOrder(categories, sorted);
    } else if (onUpdateProducts) {
      onUpdateProducts(sorted);
    }
    notifyAction('Productos ordenados alfabéticamente', 'success', { durationMs: 2200 });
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
    manual: 'Orden manual',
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
    (onlyWithCodes ? 1 : 0);

  const clearAllFilters = () => {
    setSelectedFilterCategories([]);
    setMinPriceFilter('');
    setMaxPriceFilter('');
    setStockFilter('all');
    setAvailabilityFilter('all');
    setOnlyWithVariants(false);
    setOnlyFeatured(false);
    setOnlyWithCodes(false);
    setSelectedCategoryFilter('Categorías');
  };

  const allFilterableCategories = useMemo(() => {
    const map = new Map<string, string>();
    [...(categoriesProp || []), ...products.map((p) => (p.category || 'General').trim())].forEach((c) => {
      const clean = (c || '').trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (!map.has(lower)) map.set(lower, clean);
    });
    return Array.from(map.values());
  }, [categoriesProp, products]);

  const filteredAndSortedProducts = useMemo(() => {
    const isSearching = normalizeSearchText(searchTerm).length > 0;
    const minP = minPriceFilter.trim() !== '' && Number.isFinite(Number(minPriceFilter)) ? Number(minPriceFilter) : null;
    const maxP = maxPriceFilter.trim() !== '' && Number.isFinite(Number(maxPriceFilter)) ? Number(maxPriceFilter) : null;
    const selectedCatLower = new Set(selectedFilterCategories.map((c) => c.trim().toLowerCase()));

    const filtered = products.filter((prod) => {
      if (isSearching && !matchesProductSearch(prod, searchTerm)) return false;

      const prodCat = (prod.category || 'General').trim().toLowerCase();
      if (selectedCatLower.size > 0 && !selectedCatLower.has(prodCat)) return false;
      if (
        selectedCategoryFilter !== 'Categorías' &&
        prodCat !== selectedCategoryFilter.trim().toLowerCase()
      ) {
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
      if (onlyWithCodes && !((prod.sku || '').trim() || (prod.barcode || '').trim())) return false;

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
    minPriceFilter,
    maxPriceFilter,
    stockFilter,
    availabilityFilter,
    onlyWithVariants,
    onlyFeatured,
    onlyWithCodes,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedProducts.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * rowsPerPage;
    return filteredAndSortedProducts.slice(start, start + rowsPerPage);
  }, [filteredAndSortedProducts, safePage, rowsPerPage]);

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

  const selectableOnPage = paginatedProducts.filter((p) => !p.isArchived);
  const allOnPageSelected =
    selectableOnPage.length > 0 && selectableOnPage.every((p) => selectedIds.has(p.id));

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        selectableOnPage.forEach((p) => next.delete(p.id));
      } else {
        selectableOnPage.forEach((p) => next.add(p.id));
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
    const duplicatedProduct: Product = {
      ...prod,
      id: `prod-${now}`,
      name: copyName,
      images: Array.isArray(prod.images) ? [...prod.images] : undefined,
      badges: Array.isArray(prod.badges) ? [...prod.badges] : [],
      variants: Array.isArray(prod.variants)
        ? prod.variants.map((v, vIdx) => ({
            ...v,
            id: `v-${now}-${vIdx}`,
            options: Array.isArray(v.options)
              ? v.options.map((o, oIdx) => ({
                  ...o,
                  id: `opt-${now}-${vIdx}-${oIdx}`,
                }))
              : [],
          }))
        : [],
    };
    setEditingProduct(null);
    setDuplicatingProduct(duplicatedProduct);
    setIsDrawerOpen(true);
  };

  const handleQuickStatusChange = async (
    prod: Product,
    nextType: 'Disponible:' | 'Sin stock:' | 'Oculto:' | 'Promocional:' | 'A consultar:'
  ) => {
    setStatusPopoverState(null);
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
        await Promise.resolve(onUpdateProduct(nextProd));
      } else if (onUpdateProducts) {
        await Promise.resolve(
          onUpdateProducts(products.map((p) => (p.id === prod.id ? nextProd : p)))
        );
      }
      notifyAction('Disponibilidad actualizada', 'success', { durationMs: 1800 });
    } catch (err) {
      console.error('Error al actualizar disponibilidad:', err);
      notifyAction('No se pudo actualizar el estado', 'error');
    }
  };

  const openPromoPriceConfigurator = (prod: Product) => {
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
      setStatusPopoverState(null);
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
        await Promise.resolve(onUpdateProduct(nextProd));
      } else if (onUpdateProducts) {
        await Promise.resolve(
          onUpdateProducts(products.map((p) => (p.id === targetProd.id ? nextProd : p)))
        );
      }
      setStatusPopoverState(null);
      setStatusPopoverMode('list');
      setPromoSheetProduct(null);
      notifyAction('Promoción aplicada al producto', 'success', { durationMs: 2000 });
    } catch (err) {
      console.error('Error al guardar promoción:', err);
      setPromoError('No se pudo guardar la promoción. Intenta nuevamente.');
    } finally {
      setIsSavingPromo(false);
    }
  };

  const handleBulkStatusChange = async (nextType: 'Disponible:' | 'Sin stock:' | 'Oculto:') => {
    if (selectedIds.size === 0 || isBulkProcessing) return;
    const nextIsAvailable = nextType !== 'Sin stock:' && nextType !== 'Oculto:';
    const targets = products.filter((p) => selectedIds.has(p.id) && !p.isArchived);
    if (targets.length === 0) return;

    setIsBulkProcessing(true);
    try {
      if (onUpdateProducts) {
        const updated = products.map((p) =>
          selectedIds.has(p.id) && !p.isArchived
            ? { ...p, productType: nextType, isAvailable: nextIsAvailable }
            : p
        );
        await Promise.resolve(onUpdateProducts(updated));
      } else if (onUpdateProduct) {
        for (const p of targets) {
          await Promise.resolve(
            onUpdateProduct({ ...p, productType: nextType, isAvailable: nextIsAvailable })
          );
        }
      }
      setSelectedIds(new Set());
      notifyAction(`Estado actualizado en ${targets.length} producto(s)`, 'success');
    } catch (err) {
      console.error('Error en acción masiva:', err);
      notifyAction('No se pudieron actualizar los productos seleccionados', 'error');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedIds.size === 0 || isBulkProcessing) return;
    const ids = Array.from(selectedIds);
    setIsBulkProcessing(true);
    try {
      for (const id of ids) {
        await Promise.resolve(onDeleteProduct(id));
      }
      setSelectedIds(new Set());
      setShowBulkDeleteModal(false);
      notifyAction(`${ids.length} producto(s) eliminado(s)`, 'success');
    } catch (err) {
      console.error('Error eliminando productos:', err);
      notifyAction('Ocurrió un error al eliminar algunos productos', 'error');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // Handle Save Mass Prices
  const handleSaveMassPrices = async () => {
    if (!onUpdateProducts || !priceAmount || isSavingMassPrices) return;
    if (priceTarget === 'categoria' && !priceSelectedCat) return;
    const num = parseFloat(priceAmount) || 0;
    if (num <= 0) return;

    const updated = products.map((prod) => {
      if (priceTarget === 'categoria' && prod.category !== priceSelectedCat) {
        return prod;
      }
      let newPrice = prod.price;
      if (priceUnit === 'S/') {
        newPrice = priceAction === 'aumentar' ? prod.price + num : Math.max(0, prod.price - num);
      } else {
        const factor = num / 100;
        newPrice = priceAction === 'aumentar' ? prod.price * (1 + factor) : Math.max(0, prod.price * (1 - factor));
      }
      if (roundAmounts) {
        newPrice = Math.round(newPrice);
      }
      return { ...prod, price: newPrice };
    });

    setIsSavingMassPrices(true);
    try {
      await Promise.resolve(onUpdateProducts(updated));
      setShowPriceModal(false);
      notifyAction('¡Precios actualizados masivamente con éxito!', 'success');
    } finally {
      setIsSavingMassPrices(false);
    }
  };

  // Handle Save Mass Dimensions
  const handleSaveMassDimensions = async () => {
    if (!onUpdateProducts || isSavingMassDimensions) return;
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
      await Promise.resolve(onUpdateProducts(updated));
      setShowDimensionsModal(false);
      notifyAction('¡Dimensiones actualizadas masivamente!', 'success');
    } finally {
      setIsSavingMassDimensions(false);
    }
  };

  // Stock Mass Update Handlers (image_f042a759.png)
  const handleOpenStockModal = () => {
    setIsEditMenuOpen(false);
    const initialItems: Record<string, {
      productType: string;
      manageStock: boolean;
      stockQuantity: number;
      price: string;
      previousPrice: string;
    }> = {};
    products.forEach((p) => {
      const isManaged =
        Boolean(p.manageStock) ||
        (Boolean(p.hasStock) && typeof p.stockQuantity === 'number' && p.stockQuantity > 0);
      initialItems[p.id] = {
        productType: p.productType || (p.isAvailable ? 'Disponible:' : 'Sin stock:'),
        manageStock: isManaged,
        stockQuantity: isManaged ? (p.stockQuantity ?? 0) : 0,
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
      stockQuantity: number;
      price: string;
      previousPrice: string;
    }>
  ) => {
    setStockEditItems((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {
          productType: 'Disponible:',
          manageStock: false,
          stockQuantity: 0,
          price: '',
          previousPrice: '',
        }),
        ...partial,
      },
    }));
  };

  const handleSaveStockChanges = async () => {
    if (!onUpdateProducts || isSavingMassStock) return;
    const updated = products.map((prod) => {
      const edited = stockEditItems[prod.id];
      if (!edited) return prod;
      const isPromo = edited.productType === 'Promocional:';
      const isConsult = edited.productType === 'A consultar:';
      const isAvailable =
        edited.productType === 'Disponible:' || isPromo || edited.productType === 'Variante:';
      const tracks = !isConsult && edited.productType !== 'Sin stock:' && Boolean(edited.manageStock);
      const safeQty = Math.max(0, Math.trunc(Number(edited.stockQuantity) || 0));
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
      await Promise.resolve(onUpdateProducts(updated));
      setShowStockModal(false);
      notifyAction('¡Stocks actualizados con éxito!', 'success');
    } finally {
      setIsSavingMassStock(false);
    }
  };

  // Handle Category Rename
  const handleConfirmCategoryRename = async () => {
    if (!renameCategoryTarget || !newCategoryName.trim() || !onUpdateProducts) return;
    const cleanNewName = newCategoryName.trim();
    const updated = products.map((p) => {
      if (p.category === renameCategoryTarget) {
        return { ...p, category: cleanNewName };
      }
      return p;
    });
    setRenameCategoryTarget(null);
    setNewCategoryName('');
    await Promise.resolve(onUpdateProducts(updated));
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
  const handlePlanillaFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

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
    if (!pendingPlanillaProducts || !onUpdateProducts || isSavingPlanilla) {
      setShowPlanillaModal(false);
      return;
    }
    setIsSavingPlanilla(true);
    setPlanillaError(null);
    try {
      await Promise.resolve(onUpdateProducts(pendingPlanillaProducts));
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
      const imgs = (p.images && p.images.length > 0 ? p.images : p.imageUrl ? [p.imageUrl] : []).filter(Boolean);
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
    if (isImportingCatalog) return;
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
          await Promise.resolve(onUpdateProducts([...products, ...newProds]));
        } else {
          for (const np of newProds) {
            await Promise.resolve(onAddProduct(np));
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

  const handleDimensionsFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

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
          await Promise.resolve(onUpdateProducts(updated));
          setShowDimensionsModal(false);
          notifyAction(`¡Dimensiones de ${count} productos actualizadas en la base de datos!`, 'success');
        }
      } catch (err) {
        console.error('Error al procesar dimensiones CSV:', err);
        notifyAction('Error al leer el archivo de dimensiones.', 'error');
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  const statusPopoverProduct = statusPopoverState
    ? products.find((p) => p.id === statusPopoverState.productId) || null
    : null;
  const rowMenuProduct = rowMenuState
    ? products.find((p) => p.id === rowMenuState.productId) || null
    : null;

  return (
    <div
      className={
        isDrawerOpen
          ? 'w-full flex-1 min-h-0 min-w-0 flex flex-col md:px-6 md:py-3 overflow-hidden'
          : 'w-full flex-1 min-h-0 min-w-0 flex flex-col px-3 sm:px-6 pt-3 pb-2 md:pb-4 overflow-hidden'
      }
    >
      {!isDrawerOpen && (
        <>
          {/* Header & Controls (pinned - never scrolls away) */}
          <div className={`${hasOrderChanges ? 'mb-3' : 'mb-4'} space-y-3 shrink-0`}>
            {/* Mobile Header */}
            <div className="flex md:hidden items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">Productos</h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-[#ecfdf5] text-[#164e43] tabular-nums">
                  {products.length}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMobileActionsSheet(true)}
                  aria-label="Más acciones"
                  title="Más acciones"
                  className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <MoreDotsIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isLimitReached) {
                      setShowLimitModal(true);
                    } else {
                      setEditingProduct(null);
                      setDuplicatingProduct(null);
                      setIsDrawerOpen(true);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white cursor-pointer transition-colors shadow-2xs ${
                    isLimitReached ? 'bg-amber-700 hover:bg-amber-800' : 'bg-[#1b4d3e] hover:bg-[#153e32]'
                  }`}
                >
                  <BoldPlusIcon className="w-3.5 h-3.5 text-white shrink-0" />
                  <span>Nuevo</span>
                </button>
              </div>
            </div>

            {/* Desktop Header */}
            <div className="hidden md:flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">Productos</h1>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#ecfdf5] text-[#164e43] tabular-nums">
                    {products.length}
                  </span>
                </div>
                <p className="text-sm text-slate-500 mt-1">
                  Añade, edita, ordena o importa tus productos.
                </p>
              </div>

              <div className="flex items-center flex-wrap gap-2 shrink-0 pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowHelpModal(true)}
                  aria-label="Guía rápida de productos"
                  title="Guía rápida"
                  className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <IoHelpCircleOutline className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowCatalogLinkModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
                >
                  <IoStorefrontOutline className="w-4 h-4 shrink-0" />
                  <span>Ver mi catálogo</span>
                </button>

                {/* Overflow (...) menu */}
                <div ref={moreActionsRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSortMenuOpen(false);
                      setActiveFilterMenu(null);
                      setIsMoreActionsOpen((v) => !v);
                    }}
                    aria-label="Más acciones"
                    title="Más acciones"
                    className="w-9 h-9 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
                  >
                    <MoreDotsIcon className="w-4 h-4" />
                  </button>

                  <AnchoredPopover
                    open={isMoreActionsOpen}
                    anchorRef={moreActionsRef}
                    onClose={() => setIsMoreActionsOpen(false)}
                    placement="bottom-end"
                    zIndex={130}
                    className="w-60 bg-white border border-slate-200/90 rounded-2xl shadow-xl p-1.5 animate-scale-in"
                  >
                    <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Importar y edición masiva
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setShowImportCatalogModal(true);
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <TrayUploadIcon className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Importar desde CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setShowPlanillaModal(true);
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <IoDocumentTextOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Editar por planilla (Excel)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setShowPriceModal(true);
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <IoPencilOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Editar precios</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        handleOpenStockModal();
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <IoCubeOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Editar stocks</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setShowDimensionsModal(true);
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <SquarePenIcon className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Carga de dimensiones</span>
                    </button>

                    <div className="my-1 border-t border-slate-100" />
                    <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Catálogo
                    </div>
                    {onAddCategory && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMoreActionsOpen(false);
                          setNewCategoryInput('');
                          setShowAddCategoryModal(true);
                        }}
                        className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                      >
                        <IoAddOutline className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>Nueva categoría</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        handleSortAlphabetically();
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <SortDescendingIcon className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Ordenar alfabéticamente</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setSortBy((prev) => (prev === 'manual' ? 'recent' : 'manual'));
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                    >
                      <IoReorderTwoOutline className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>
                        {sortBy === 'manual' ? 'Ver tabla estándar' : 'Orden manual por categorías'}
                      </span>
                    </button>
                  </AnchoredPopover>
                </div>

                {/* Primary CTA */}
                <button
                  type="button"
                  onClick={() => {
                    if (isLimitReached) {
                      setShowLimitModal(true);
                    } else {
                      setEditingProduct(null);
                      setDuplicatingProduct(null);
                      setIsDrawerOpen(true);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-colors shadow-2xs cursor-pointer whitespace-nowrap ${
                    isLimitReached ? 'bg-amber-700 hover:bg-amber-800' : 'bg-[#1b4d3e] hover:bg-[#153e32]'
                  }`}
                  title={isLimitReached ? 'Límite de productos alcanzado' : 'Nuevo producto'}
                >
                  <BoldPlusIcon className="w-3.5 h-3.5 text-white shrink-0" />
                  <span>Nuevo producto</span>
                </button>
              </div>
            </div>

            {/* Search + Sort + Filter Controls Row */}
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center bg-white border border-slate-200 focus-within:border-[#1b4d3e] rounded-xl px-3.5 py-2 transition-colors min-w-0">
                <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2.5 shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar producto"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchTerm) setSearchTerm('');
                  }}
                  className="text-sm bg-transparent text-slate-800 placeholder-slate-400 outline-none w-full min-w-0"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Limpiar búsqueda"
                    title="Limpiar búsqueda"
                    className="text-slate-400 hover:text-slate-600 ml-1.5 shrink-0 cursor-pointer transition-colors"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Sort Trigger Button (Icon on mobile, labeled button on desktop) */}
              <button
                type="button"
                onClick={(e) => {
                  setSortMenuAnchorEl(e.currentTarget);
                  setActiveFilterMenu(null);
                  setIsMoreActionsOpen(false);
                  setIsSortMenuOpen((v) => !v);
                }}
                aria-label="Ordenar productos"
                title={`Ordenar: ${sortLabels[sortBy]}`}
                className={`h-[38px] px-2.5 md:px-3.5 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  sortBy === 'manual'
                    ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <IoSwapVerticalOutline className="w-4 h-4 md:hidden text-slate-600" />
                <span className="hidden md:inline text-slate-500 font-normal">Ordenar:</span>
                <span className="hidden md:inline text-slate-900 font-medium">{sortLabels[sortBy]}</span>
                <IoChevronDownOutline className="hidden md:inline w-3.5 h-3.5 text-slate-400" />
              </button>

              {/* Filter Toggle Trigger Button */}
              <button
                type="button"
                onClick={() => setShowFiltersRow((v) => !v)}
                aria-label="Filtrar productos"
                title="Filtrar productos"
                className={`h-[38px] px-2.5 md:px-3.5 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  showFiltersRow || activeFiltersCount > 0
                    ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <IoFunnelOutline className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Filtrar</span>
                {activeFiltersCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#1b4d3e] text-white text-[11px] font-bold tabular-nums">
                    {activeFiltersCount}
                  </span>
                )}
                {showFiltersRow ? (
                  <IoChevronUpOutline className="hidden md:inline w-3.5 h-3.5 opacity-70" />
                ) : (
                  <IoChevronDownOutline className="hidden md:inline w-3.5 h-3.5 opacity-70" />
                )}
              </button>
            </div>

            {/* Collapsible Filter Chips Row (matching image_81ef7ebf.png / image_4fae37bb.png) */}
            {showFiltersRow && (
              <div className="flex items-center flex-wrap gap-2 pt-0.5 animate-fade-in">
                {/* Categorías chip */}
                <button
                  type="button"
                  onClick={(e) => {
                    setFilterMenuAnchorEl(e.currentTarget);
                    setActiveFilterMenu((m) => (m === 'categories' ? null : 'categories'));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    selectedFilterCategories.length > 0
                      ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>
                    {selectedFilterCategories.length > 0
                      ? `Categorías (${selectedFilterCategories.length})`
                      : 'Categorías'}
                  </span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                </button>

                {/* Precio chip */}
                <button
                  type="button"
                  onClick={(e) => {
                    setFilterMenuAnchorEl(e.currentTarget);
                    setActiveFilterMenu((m) => (m === 'price' ? null : 'price'));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    minPriceFilter.trim() !== '' || maxPriceFilter.trim() !== ''
                      ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>Precio</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                </button>

                {/* Stock chip */}
                <button
                  type="button"
                  onClick={(e) => {
                    setFilterMenuAnchorEl(e.currentTarget);
                    setActiveFilterMenu((m) => (m === 'stock' ? null : 'stock'));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    stockFilter !== 'all'
                      ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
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
                </button>

                {/* Disponibilidad chip */}
                <button
                  type="button"
                  onClick={(e) => {
                    setFilterMenuAnchorEl(e.currentTarget);
                    setActiveFilterMenu((m) => (m === 'availability' ? null : 'availability'));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    availabilityFilter !== 'all'
                      ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>
                    {availabilityFilter === 'all'
                      ? 'Disponibilidad'
                      : `Estado: ${availabilityFilter.replace(':', '')}`}
                  </span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                </button>

                {/* Más chip */}
                <button
                  type="button"
                  onClick={(e) => {
                    setFilterMenuAnchorEl(e.currentTarget);
                    setActiveFilterMenu((m) => (m === 'more' ? null : 'more'));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    onlyWithVariants || onlyFeatured || onlyWithCodes
                      ? 'bg-[#ecfdf5] border-[#1b4d3e]/40 text-[#164e43]'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>Más</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 opacity-70" />
                </button>

                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-2.5 py-1.5 text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}

            {/* Mobile Public Catalog Banner Card (matching image_b991fdcc.png) */}
            <div className="flex md:hidden items-center justify-between gap-3 rounded-2xl bg-[#f2f7f4] border border-[#dcebe2] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <IoStorefrontOutline className="w-5 h-5 text-[#1b4d3e] shrink-0" />
                <span className="text-sm font-semibold text-slate-800 truncate">
                  Catálogo publicado
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCatalogLinkModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
              >
                <IoStorefrontOutline className="w-3.5 h-3.5" />
                <span>Mi catálogo</span>
              </button>
            </div>
          </div>

          {/* Sort Popover */}
          <AnchoredPopover
            open={isSortMenuOpen}
            anchorEl={sortMenuAnchorEl}
            onClose={() => setIsSortMenuOpen(false)}
            placement="bottom-end"
            zIndex={130}
            className="w-60 bg-white border border-slate-200/90 rounded-2xl shadow-xl p-1.5 animate-scale-in"
          >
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
              <button
                key={option}
                type="button"
                onClick={() => {
                  setSortBy(option);
                  setIsSortMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left cursor-pointer transition-colors ${
                  sortBy === option
                    ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                <span className="w-4 h-4 flex items-center justify-center shrink-0">
                  {sortBy === option && <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e]" />}
                </span>
                <span>{sortLabels[option]}</span>
              </button>
            ))}
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => {
                setSortBy('manual');
                setIsSortMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left cursor-pointer transition-colors ${
                sortBy === 'manual'
                  ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                  : 'text-slate-700 hover:bg-slate-50 font-medium'
              }`}
            >
              <span className="w-4 h-4 flex items-center justify-center shrink-0">
                {sortBy === 'manual' ? (
                  <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e]" />
                ) : (
                  <IoReorderTwoOutline className="w-4 h-4 text-slate-400" />
                )}
              </span>
              <span>Orden manual por categorías</span>
            </button>
          </AnchoredPopover>

          {/* Filter Chips Anchored Popover */}
          <AnchoredPopover
            open={activeFilterMenu !== null}
            anchorEl={filterMenuAnchorEl}
            onClose={() => setActiveFilterMenu(null)}
            placement="bottom-start"
            zIndex={130}
            className="w-72 bg-white border border-slate-200/90 rounded-2xl shadow-xl overflow-hidden animate-scale-in"
          >
            {activeFilterMenu === 'categories' && (
              <div className="p-3 space-y-2">
                {allFilterableCategories.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2 text-center">No hay categorías creadas aún</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                    {allFilterableCategories.map((cat) => {
                      const checked = selectedFilterCategories.some(
                        (c) => c.toLowerCase() === cat.toLowerCase()
                      );
                      return (
                        <label
                          key={cat}
                          className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedFilterCategories((prev) =>
                                checked
                                  ? prev.filter((c) => c.toLowerCase() !== cat.toLowerCase())
                                  : [...prev, cat]
                              );
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                          />
                          <span className="truncate">{cat}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedFilterCategories([])}
                    className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveFilterMenu(null)}
                    className="font-semibold text-[#1b4d3e] hover:text-[#153e32] cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}

            {activeFilterMenu === 'price' && (
              <div className="p-3.5 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500">Mínimo (S/)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={minPriceFilter}
                      onChange={(e) => setMinPriceFilter(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-800 outline-none focus:border-[#1b4d3e]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500">Máximo (S/)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Sin límite"
                      value={maxPriceFilter}
                      onChange={(e) => setMaxPriceFilter(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-800 outline-none focus:border-[#1b4d3e]"
                    />
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMinPriceFilter('');
                      setMaxPriceFilter('');
                    }}
                    className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveFilterMenu(null)}
                    className="font-semibold text-[#1b4d3e] hover:text-[#153e32] cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}

            {activeFilterMenu === 'stock' && (
              <div className="p-3 space-y-1.5">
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
                  <button
                    type="button"
                    onClick={() => setStockFilter('all')}
                    className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveFilterMenu(null)}
                    className="font-semibold text-[#1b4d3e] hover:text-[#153e32] cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}

            {activeFilterMenu === 'availability' && (
              <div className="p-3 space-y-1.5">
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
                  <button
                    type="button"
                    onClick={() => setAvailabilityFilter('all')}
                    className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveFilterMenu(null)}
                    className="font-semibold text-[#1b4d3e] hover:text-[#153e32] cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}

            {activeFilterMenu === 'more' && (
              <div className="p-3 space-y-1.5">
                <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={onlyWithVariants}
                    onChange={(e) => setOnlyWithVariants(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                  />
                  <span>Con variantes</span>
                </label>
                <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={onlyFeatured}
                    onChange={(e) => setOnlyFeatured(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                  />
                  <span>Productos destacados</span>
                </label>
                <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={onlyWithCodes}
                    onChange={(e) => setOnlyWithCodes(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                  />
                  <span>Con SKU o código de barras</span>
                </label>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyWithVariants(false);
                      setOnlyFeatured(false);
                      setOnlyWithCodes(false);
                    }}
                    className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveFilterMenu(null)}
                    className="font-semibold text-[#1b4d3e] hover:text-[#153e32] cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}
          </AnchoredPopover>

          {/* Barra oscura para guardar o descartar cambios de orden manual */}
          {hasOrderChanges && (
            <div className="shrink-0 mb-3 w-fit ml-auto sm:w-full sm:ml-0 rounded-2xl bg-[#263238] text-white px-3 py-2 sm:px-4 sm:py-2.5 shadow-lg animate-fade-in">
              <div className="flex items-center justify-end sm:justify-between gap-3">
                <span className="hidden sm:inline text-sm font-semibold leading-snug">
                  Tenés cambios de orden sin guardar
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSavingOrder}
                    onClick={handleDiscardOrder}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-50"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={isSavingOrder}
                    onClick={handleSaveOrder}
                    className="px-3.5 py-1.5 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] text-white text-sm font-bold cursor-pointer transition-colors inline-flex items-center gap-1.5 disabled:opacity-80"
                  >
                    {isSavingOrder ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      'Guardar orden'
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Main Product Listing or Empty State */}
          {products.length === 0 ? (
            <div className="max-w-xl mx-auto my-14 bg-[#f2f7f4] border border-[#dcebe2] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-center gap-5 text-center sm:text-left">
              <div className="w-20 h-20 bg-white border border-slate-200 rounded-2xl flex items-center justify-center shrink-0 shadow-xs">
                <IoCubeOutline className="w-10 h-10 text-[#1b4d3e]" />
              </div>
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">Publica tu primer producto</h3>
                <p className="text-xs sm:text-sm text-slate-600">
                  para comenzar a vender desde tu catálogo y recibir pedidos.
                </p>
                <div className="flex items-center justify-center sm:justify-start gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isLimitReached) {
                        setShowLimitModal(true);
                      } else {
                        setEditingProduct(null);
                        setDuplicatingProduct(null);
                        setIsDrawerOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1b4d3e] text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-[#153e32] transition-colors cursor-pointer"
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Nuevo producto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportCatalogModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-medium rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <TrayUploadIcon className="w-4 h-4" />
                    <span>Importar CSV</span>
                  </button>
                </div>
              </div>
            </div>
          ) : sortBy === 'manual' ? (
            /* Manual Category Drag & Drop Mode */
            <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#f2f7f4] border border-[#dcebe2] px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm text-[#164e43] font-medium">
                  <GripDotsIcon className="w-4 h-4 shrink-0" />
                  <span>
                    Modo orden manual: arrastra categorías o productos para organizar tu catálogo público.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSortBy('recent')}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#dcebe2] text-xs font-semibold text-[#1b4d3e] hover:bg-emerald-50 cursor-pointer transition-colors"
                >
                  Volver a vista tabla
                </button>
              </div>

              {(() => {
                const isSearching = normalizeSearchText(searchTerm).length > 0;
                const visibleGroups = categories
                  .filter(
                    (c) =>
                      selectedFilterCategories.length === 0 ||
                      selectedFilterCategories.some(
                        (fc) => fc.toLowerCase().trim() === c.toLowerCase().trim()
                      )
                  )
                  .map((cat) => {
                    const catProducts = displayedProducts.filter(
                      (p) =>
                        ((p.category || 'General').trim().toLowerCase() === cat.toLowerCase().trim() ||
                          p.category === cat) &&
                        (!isSearching || matchesProductSearch(p, searchTerm))
                    );
                    return { cat, catProducts };
                  })
                  .filter(({ catProducts }) => !isSearching || catProducts.length > 0);

                if (visibleGroups.length === 0) {
                  return (
                    <div className="my-12 py-10 px-4 text-center bg-white border border-slate-200 rounded-2xl">
                      <IoSearchOutline className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
                      <p className="text-sm font-medium text-slate-600">
                        No se encontraron productos con los filtros actuales
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          clearAllFilters();
                        }}
                        className="mt-2.5 text-xs font-semibold text-[#1b4d3e] hover:underline cursor-pointer"
                      >
                        Limpiar búsqueda y filtros
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    ref={listContainerRef}
                    className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-0.5 pb-2 select-none sm:select-auto"
                  >
                    {visibleGroups.map(({ cat, catProducts }) => {
                      const isExpanded = isSearching || expandedCategories[cat] !== false;
                      const isDraggingThisCat =
                        activeDrag?.type === 'category' && activeDrag.cat === cat;
                      const isDropTargetCat =
                        activeDrag?.type === 'product' && dragOverCat === cat;

                      return (
                        <div
                          key={cat}
                          data-cat-block={cat}
                          data-flip-key={`cat-${cat}`}
                          className={`rounded-2xl overflow-hidden will-change-transform ${
                            isDraggingThisCat
                              ? 'border-2 border-dashed border-emerald-400 bg-emerald-50/35 opacity-45'
                              : isDropTargetCat
                                ? 'border border-emerald-400 ring-2 ring-emerald-400/25 bg-emerald-50/20 transition-colors'
                                : 'border border-slate-200/90 bg-white'
                          }`}
                        >
                          <div
                            data-cat-header={cat}
                            className={`flex items-center justify-between px-3.5 sm:px-4 py-2.5 bg-[#f8fafc]/80 text-sm sm:text-base font-bold text-slate-800 ${
                              isExpanded ? 'border-b border-slate-100' : ''
                            }`}
                          >
                            <div className="flex items-center gap-1.5 sm:gap-2">
                              <button
                                type="button"
                                onPointerDown={(e) => startCategoryDrag(e, cat, catProducts.length)}
                                className="icon-btn touch-none select-none text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing p-1.5 -ml-1 rounded-lg hover:bg-slate-200/60 transition-colors shrink-0"
                                aria-label="Deslizar para ordenar categoría"
                              >
                                <GripDotsIcon className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleCategory(cat)}
                                className="flex items-center gap-2 hover:text-slate-900 cursor-pointer text-sm sm:text-base font-bold"
                              >
                                <span>{cat}</span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-white border border-slate-200/80 text-slate-600 tabular-nums">
                                  {catProducts.length}
                                </span>
                                {isExpanded ? (
                                  <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
                                ) : (
                                  <IoChevronDownOutline className="w-4 h-4 text-slate-400" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setRenameCategoryTarget(cat);
                                  setNewCategoryName(cat);
                                }}
                                className="icon-btn text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 rounded-lg ml-0.5 cursor-pointer p-1.5 transition-colors"
                                title="Cambiar nombre de categoría"
                              >
                                <SquarePenIcon className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleCopyCategoryLink(cat)}
                                className="icon-btn text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 rounded-lg cursor-pointer p-1.5 transition-colors"
                                title="Copiar link de categoría"
                              >
                                {copiedId === `cat-${cat}` ? (
                                  <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <IoLinkOutline className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="divide-y divide-slate-100">
                              {catProducts.length === 0 ? (
                                activeDrag?.type === 'product' ? (
                                  <div className="m-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 py-3 px-4 text-center text-sm text-emerald-800 font-medium">
                                    Suelta aquí para mover a {cat}
                                  </div>
                                ) : (
                                  <div className="py-4 px-4 text-xs text-slate-400">Sin productos</div>
                                )
                              ) : (
                                catProducts.map((prod) => {
                                  const isArchived = Boolean(prod.isArchived);
                                  const isDraggingThisProd =
                                    activeDrag?.type === 'product' && activeDrag.productId === prod.id;
                                  return (
                                    <div
                                      key={prod.id}
                                      data-prod-row="true"
                                      data-prod-id={prod.id}
                                      data-prod-cat={cat}
                                      data-flip-key={`prod-${prod.id}`}
                                      className={`px-3.5 sm:px-4 py-3 flex items-center justify-between will-change-transform transition-colors ${
                                        isDraggingThisProd
                                          ? 'bg-emerald-50/45 border-2 border-dashed border-emerald-400 opacity-40 rounded-xl'
                                          : isArchived
                                            ? 'bg-amber-50/35 hover:bg-amber-50/60'
                                            : 'bg-white hover:bg-slate-50/80'
                                      }`}
                                    >
                                      <div
                                        className="flex items-center gap-2.5 sm:gap-3 cursor-pointer flex-1 min-w-0"
                                        onClick={() => {
                                          if (activeDrag) return;
                                          if (isArchived) {
                                            setLockedArchivedProduct(prod);
                                            return;
                                          }
                                          setDuplicatingProduct(null);
                                          setEditingProduct(prod);
                                          setIsDrawerOpen(true);
                                        }}
                                      >
                                        <button
                                          type="button"
                                          onPointerDown={(e) => startProductDrag(e, prod, cat)}
                                          onClick={(e) => e.stopPropagation()}
                                          className="icon-btn touch-none select-none text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing p-1.5 -ml-1 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
                                          aria-label="Deslizar para ordenar o mover de categoría"
                                        >
                                          <GripDotsIcon className="w-4 h-4" />
                                        </button>
                                        <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden relative">
                                          {prod.images?.[0] || prod.imageUrl ? (
                                            <img
                                              src={prod.images?.[0] || prod.imageUrl}
                                              alt={prod.name}
                                              className="w-full h-full object-cover"
                                            />
                                          ) : (
                                            <IoCubeOutline className="w-5 h-5 text-slate-400" />
                                          )}
                                          {isArchived && (
                                            <div
                                              className="absolute inset-0 bg-black/35 flex items-center justify-center text-amber-300"
                                              title="Archivado"
                                            >
                                              <IoLockClosedOutline className="w-4 h-4" />
                                            </div>
                                          )}
                                        </div>
                                        <div className="space-y-0.5 min-w-0">
                                          <span
                                            className={`text-sm sm:text-base font-medium truncate block ${
                                              isArchived ? 'text-slate-600' : 'text-slate-800'
                                            }`}
                                          >
                                            {prod.name}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2 sm:gap-5">
                                        <span
                                          className={`hidden sm:inline text-sm sm:text-base font-semibold tabular-nums ${
                                            isArchived ? 'text-slate-400 line-through' : 'text-slate-800'
                                          }`}
                                        >
                                          S/ {prod.price.toFixed(2)}
                                        </span>

                                        <div className="flex items-center gap-1 text-slate-400">
                                          <button
                                            type="button"
                                            onClick={() => handleCopyProductLink(prod.id)}
                                            className="hover:text-slate-700 hover:bg-slate-100 rounded-lg p-1.5 cursor-pointer transition-colors"
                                            title="Copiar link del producto"
                                          >
                                            {copiedId === prod.id ? (
                                              <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" />
                                            ) : (
                                              <IoLinkOutline className="w-4 h-4" />
                                            )}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDuplicateProduct(prod)}
                                            className="hover:text-slate-700 hover:bg-slate-100 rounded-lg p-1.5 cursor-pointer transition-colors"
                                            title="Duplicar producto"
                                          >
                                            <IoCopyOutline className="w-4 h-4" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (isArchived) {
                                                setLockedArchivedProduct(prod);
                                                return;
                                              }
                                              setProductToDelete(prod);
                                            }}
                                            className="hover:text-red-600 hover:bg-red-50/70 rounded-lg p-1.5 cursor-pointer transition-colors"
                                            title="Eliminar producto"
                                          >
                                            <IoTrashOutline className="w-4 h-4" />
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          ) : filteredAndSortedProducts.length === 0 ? (
            <div className="my-8 py-12 px-4 text-center bg-white border border-slate-200 rounded-2xl">
              <IoSearchOutline className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-700">
                No se encontraron productos
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Prueba ajustando la búsqueda o limpiando los filtros aplicados.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  clearAllFilters();
                }}
                className="mt-3 px-4 py-1.5 rounded-xl bg-[#ecfdf5] text-[#164e43] text-xs font-semibold hover:bg-emerald-100 cursor-pointer transition-colors"
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
              {/* Bulk Selection Action Bar */}
              {selectedIds.size > 0 && (
                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#164e43] text-white px-4 py-2.5 shadow-sm animate-fade-in">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
                    <span>{selectedIds.size} seleccionado(s)</span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-emerald-200 hover:text-white underline text-xs font-medium cursor-pointer"
                    >
                      Deseleccionar
                    </button>
                  </div>
                  <div className="flex items-center flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBulkProcessing}
                      onClick={() => handleBulkStatusChange('Disponible:')}
                      className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    >
                      Marcar disponible
                    </button>
                    <button
                      type="button"
                      disabled={isBulkProcessing}
                      onClick={() => handleBulkStatusChange('Sin stock:')}
                      className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    >
                      Marcar sin stock
                    </button>
                    <button
                      type="button"
                      disabled={isBulkProcessing}
                      onClick={() => handleBulkStatusChange('Oculto:')}
                      className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    >
                      Ocultar
                    </button>
                    <button
                      type="button"
                      disabled={isBulkProcessing}
                      onClick={() => setShowBulkDeleteModal(true)}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              )}

              {/* DESKTOP TABLE (scrolls inside while header, filters, and pagination stay fixed) */}
              <div className="hidden md:flex md:flex-col md:flex-1 md:min-h-0 rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full min-w-[780px] text-left border-collapse">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-100">
                      <tr className="text-xs font-medium text-slate-500">
                        <th className="w-11 py-3.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={allOnPageSelected}
                            onChange={toggleSelectAllOnPage}
                            aria-label="Seleccionar todos los productos de la página"
                            className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer align-middle"
                          />
                        </th>
                        <th className="w-14 py-3.5 px-2" />
                        <th className="py-3.5 px-3 font-medium">Producto</th>
                        <th className="py-3.5 px-3 font-medium whitespace-nowrap">Categorías</th>
                        <th className="py-3.5 px-3 font-medium whitespace-nowrap">Precio</th>
                        <th className="py-3.5 px-3 font-medium whitespace-nowrap">Stock</th>
                        <th className="py-3.5 px-3 font-medium w-36" />
                        <th className="py-3.5 px-2 font-medium w-20" />
                        <th className="py-3.5 pr-4 pl-1 w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedProducts.map((prod) => {
                        const isArchived = Boolean(prod.isArchived);
                        const statusInfo = getProductStatusInfo(prod);
                        const isChecked = selectedIds.has(prod.id);
                        const variantCount = Array.isArray(prod.variants) ? prod.variants.length : 0;
                        const stockText =
                          statusInfo.key === 'Sin stock:'
                            ? 'Sin stock'
                            : prod.manageStock
                              ? (prod.stockQuantity ?? 0) > 0
                                ? `${prod.stockQuantity} uds`
                                : 'Sin stock'
                              : 'Ilimitado';

                        return (
                          <tr
                            key={prod.id}
                            className={`transition-colors ${
                              isArchived
                                ? 'bg-amber-50/35 hover:bg-amber-50/60'
                                : isChecked
                                  ? 'bg-[#ecfdf5]/40'
                                  : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3.5 pl-4 pr-2 align-middle">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectProduct(prod)}
                                aria-label={`Seleccionar ${prod.name}`}
                                className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer align-middle"
                              />
                            </td>

                            <td className="py-3.5 px-2 align-middle">
                              <div
                                onClick={() => {
                                  if (isArchived) {
                                    setLockedArchivedProduct(prod);
                                    return;
                                  }
                                  setDuplicatingProduct(null);
                                  setEditingProduct(prod);
                                  setIsDrawerOpen(true);
                                }}
                                className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center overflow-hidden relative cursor-pointer"
                              >
                                {prod.images?.[0] || prod.imageUrl ? (
                                  <img
                                    src={prod.images?.[0] || prod.imageUrl}
                                    alt={prod.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <IoCubeOutline className="w-5 h-5 text-slate-400" />
                                )}
                                {isArchived && (
                                  <div
                                    className="absolute inset-0 bg-black/35 flex items-center justify-center text-amber-300"
                                    title="Archivado"
                                  >
                                    <IoLockClosedOutline className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-3 align-middle max-w-[260px]">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isArchived) {
                                      setLockedArchivedProduct(prod);
                                      return;
                                    }
                                    setDuplicatingProduct(null);
                                    setEditingProduct(prod);
                                    setIsDrawerOpen(true);
                                  }}
                                  className={`text-sm font-semibold text-left truncate cursor-pointer hover:text-[#1b4d3e] transition-colors ${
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
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onOpenPlanModal) onOpenPlanModal();
                                      else setLockedArchivedProduct(prod);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer"
                                  >
                                    <IoLockClosedOutline className="w-3 h-3" />
                                    <span>Mejorar Plan</span>
                                  </button>
                                )}
                              </div>
                              {(variantCount > 0 || prod.sku) && (
                                <p className="text-xs text-slate-400 mt-0.5 truncate">
                                  {[
                                    variantCount > 0
                                      ? `${variantCount} grupo${variantCount > 1 ? 's' : ''} de variantes`
                                      : '',
                                    prod.sku ? `SKU: ${prod.sku}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </td>

                            <td className="py-3.5 px-3 align-middle text-sm text-slate-600 max-w-[180px] truncate">
                              {prod.category?.trim() ? prod.category : '-'}
                            </td>

                            <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                              {prod.productType === 'A consultar:' ? (
                                <span className="text-sm font-medium text-sky-700">A consultar</span>
                              ) : (
                                <div className="flex flex-col">
                                  <span
                                    className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                                      isArchived ? 'text-slate-400 line-through' : 'text-slate-900'
                                    }`}
                                  >
                                    S/ {Number(prod.price || 0).toFixed(2)} c/u
                                  </span>
                                  {prod.productType === 'Promocional:' &&
                                    typeof prod.previousPrice === 'number' &&
                                    prod.previousPrice > prod.price && (
                                      <span className="text-xs text-slate-400 line-through tabular-nums whitespace-nowrap">
                                        S/ {prod.previousPrice.toFixed(2)}
                                      </span>
                                    )}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-3 align-middle text-sm font-medium text-slate-800 tabular-nums whitespace-nowrap">
                              {stockText}
                            </td>

                            <td className="py-3.5 px-3 align-middle">
                              <button
                                type="button"
                                onClick={(e) => {
                                  if (isArchived) {
                                    setLockedArchivedProduct(prod);
                                    return;
                                  }
                                  const btn = e.currentTarget;
                                  setStatusPopoverMode('list');
                                  setPromoError(null);
                                  setStatusPopoverState((prev) =>
                                    prev?.productId === prod.id ? null : { productId: prod.id, anchorEl: btn }
                                  );
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${statusInfo.pillClass}`}
                              >
                                <span className={`w-2 h-2 rounded-full ${statusInfo.dotClass}`} />
                                <span>{statusInfo.label}</span>
                                <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                              </button>
                            </td>

                            <td className="py-3.5 px-2 align-middle text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isArchived) {
                                    setLockedArchivedProduct(prod);
                                    return;
                                  }
                                  setDuplicatingProduct(null);
                                  setEditingProduct(prod);
                                  setIsDrawerOpen(true);
                                }}
                                className="text-sm font-semibold text-[#1b4d3e] hover:text-[#153e32] hover:underline cursor-pointer"
                              >
                                Editar
                              </button>
                            </td>

                            <td className="py-3.5 pr-4 pl-1 align-middle text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  const btn = e.currentTarget;
                                  setRowMenuState((prev) =>
                                    prev?.productId === prod.id ? null : { productId: prod.id, anchorEl: btn }
                                  );
                                }}
                                aria-label={`Más opciones para ${prod.name}`}
                                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <MoreDotsIcon className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Desktop Pagination Footer (pinned at bottom) */}
                <div className="shrink-0 flex items-center justify-between gap-4 px-4 py-3 border-t border-slate-100 bg-white text-sm text-slate-600">
                  <div>
                    Total de <strong className="font-semibold text-slate-900">{filteredAndSortedProducts.length}</strong> productos
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Filas por página</span>
                    <select
                      value={rowsPerPage}
                      onChange={(e) => setRowsPerPage(Number(e.target.value))}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 outline-none cursor-pointer"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 tabular-nums mr-1">
                      Página {safePage} de {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage(1)}
                      aria-label="Primera página"
                      className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <span className="text-xs font-bold tracking-tighter">&laquo;</span>
                    </button>
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      aria-label="Página anterior"
                      className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <IoChevronBackOutline className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Página siguiente"
                      className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <IoChevronForwardOutline className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage(totalPages)}
                      aria-label="Última página"
                      className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <span className="text-xs font-bold tracking-tighter">&raquo;</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* MOBILE PRODUCT CARDS (scrollable list with fixed header & pagination) */}
              <div className="md:hidden flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
                <label className="shrink-0 inline-flex items-center gap-2.5 px-1 py-0.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAllOnPage}
                    className="w-4 h-4 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer"
                  />
                  <span className="text-sm font-medium text-slate-800">Seleccionar todos</span>
                </label>

                <div className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100">
                  {paginatedProducts.map((prod) => {
                    const isArchived = Boolean(prod.isArchived);
                    const statusInfo = getProductStatusInfo(prod);
                    const isChecked = selectedIds.has(prod.id);
                    const stockText =
                      statusInfo.key === 'Sin stock:'
                        ? 'Sin stock'
                        : prod.manageStock
                          ? (prod.stockQuantity ?? 0) > 0
                            ? `${prod.stockQuantity} uds`
                            : 'Sin stock'
                          : 'Ilimitado';

                    return (
                      <div
                        key={prod.id}
                        className={`p-3.5 flex items-start justify-between gap-2.5 ${
                          isArchived ? 'bg-amber-50/35' : isChecked ? 'bg-[#ecfdf5]/35' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectProduct(prod)}
                            aria-label={`Seleccionar ${prod.name}`}
                            className="w-4 h-4 mt-3 rounded border-slate-300 text-[#1b4d3e] accent-[#1b4d3e] cursor-pointer shrink-0"
                          />

                          <div
                            onClick={() => {
                              if (isArchived) {
                                setLockedArchivedProduct(prod);
                                return;
                              }
                              setDuplicatingProduct(null);
                              setEditingProduct(prod);
                              setIsDrawerOpen(true);
                            }}
                            className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden relative cursor-pointer mt-0.5"
                          >
                            {prod.images?.[0] || prod.imageUrl ? (
                              <img
                                src={prod.images?.[0] || prod.imageUrl}
                                alt={prod.name}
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

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isArchived) {
                                  setLockedArchivedProduct(prod);
                                  return;
                                }
                                setDuplicatingProduct(null);
                                setEditingProduct(prod);
                                setIsDrawerOpen(true);
                              }}
                              className="text-sm font-semibold text-slate-900 text-left truncate block w-full cursor-pointer"
                            >
                              {prod.name}
                            </button>

                            <div className="flex items-center flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  if (isArchived) {
                                    setLockedArchivedProduct(prod);
                                    return;
                                  }
                                  const btn = e.currentTarget;
                                  setStatusPopoverMode('list');
                                  setPromoError(null);
                                  setStatusPopoverState((prev) =>
                                    prev?.productId === prod.id
                                      ? null
                                      : { productId: prod.id, anchorEl: btn }
                                  );
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold cursor-pointer ${statusInfo.pillClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                                <span>{statusInfo.label}</span>
                                <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                              </button>

                              {prod.productType === 'A consultar:' ? (
                                <span className="text-sm font-semibold text-sky-700">A consultar</span>
                              ) : (
                                <div className="flex items-baseline gap-1.5 flex-wrap">
                                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                                    S/ {Number(prod.price || 0).toFixed(2)}
                                  </span>
                                  {prod.productType === 'Promocional:' &&
                                    typeof prod.previousPrice === 'number' &&
                                    prod.previousPrice > prod.price && (
                                      <span className="text-xs text-slate-400 line-through tabular-nums">
                                        S/ {prod.previousPrice.toFixed(2)}
                                      </span>
                                    )}
                                </div>
                              )}
                            </div>

                            <p className="text-xs text-slate-500">
                              Stock: <span className="italic text-slate-700">{stockText}</span>
                              {prod.category?.trim() ? ` · ${prod.category}` : ''}
                            </p>
                          </div>
                        </div>

                        {/* Right Vertical Icon Stack: Edit, Duplicate, Delete */}
                        <div className="flex flex-col items-center gap-1 shrink-0 text-slate-400">
                          <button
                            type="button"
                            onClick={() => {
                              if (isArchived) {
                                setLockedArchivedProduct(prod);
                                return;
                              }
                              setDuplicatingProduct(null);
                              setEditingProduct(prod);
                              setIsDrawerOpen(true);
                            }}
                            aria-label="Editar producto"
                            className="p-1.5 rounded-lg hover:bg-slate-100 hover:text-[#1b4d3e] cursor-pointer transition-colors"
                          >
                            <IoPencilOutline className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateProduct(prod)}
                            aria-label="Duplicar producto"
                            className="p-1.5 rounded-lg hover:bg-slate-100 hover:text-slate-700 cursor-pointer transition-colors"
                          >
                            <IoCopyOutline className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isArchived) {
                                setLockedArchivedProduct(prod);
                                return;
                              }
                              setProductToDelete(prod);
                            }}
                            aria-label="Eliminar producto"
                            className="p-1.5 rounded-lg hover:bg-rose-50 hover:text-rose-600 cursor-pointer transition-colors"
                          >
                            <IoTrashOutline className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mobile Pagination Footer (pinned at bottom) */}
                <div className="shrink-0 space-y-2 pt-1 text-xs text-slate-600">
                  <div>
                    Total de <strong className="font-semibold text-slate-900">{filteredAndSortedProducts.length}</strong> productos
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={rowsPerPage}
                      onChange={(e) => setRowsPerPage(Number(e.target.value))}
                      className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 outline-none cursor-pointer"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>

                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500 tabular-nums mr-1">
                        Página {safePage} de {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setCurrentPage(1)}
                        className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-35"
                      >
                        &laquo;
                      </button>
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-35"
                      >
                        <IoChevronBackOutline className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-35"
                      >
                        <IoChevronForwardOutline className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setCurrentPage(totalPages)}
                        className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-35"
                      >
                        &raquo;
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick Status Dropdown Popover (Desktop expands inline below for Promocional; Mobile opens native Bottom Sheet) */}
          <AnchoredPopover
            open={Boolean(statusPopoverProduct && statusPopoverState)}
            anchorEl={statusPopoverState?.anchorEl || null}
            onClose={() => {
              setStatusPopoverState(null);
              setStatusPopoverMode('list');
              setPromoError(null);
            }}
            placement="bottom-start"
            zIndex={135}
            className={`${
              statusPopoverMode === 'promo' ? 'w-80' : 'w-44'
            } bg-white border border-slate-200/90 rounded-2xl shadow-xl p-1.5 animate-scale-in transition-all`}
          >
            {statusPopoverProduct && statusPopoverMode === 'list' &&
              (
                [
                  { key: 'Disponible:', label: 'Disponible', dot: 'bg-emerald-500' },
                  { key: 'Promocional:', label: 'Promocional', dot: 'bg-amber-500' },
                  { key: 'A consultar:', label: 'A consultar', dot: 'bg-sky-500' },
                  { key: 'Sin stock:', label: 'Sin stock', dot: 'bg-rose-500' },
                  { key: 'Oculto:', label: 'Oculto', dot: 'bg-slate-400' },
                ] as const
              ).map((opt) => {
                const currentKey = getProductStatusInfo(statusPopoverProduct).key;
                const active = currentKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      if (opt.key === 'Promocional:') {
                        openPromoPriceConfigurator(statusPopoverProduct);
                      } else {
                        handleQuickStatusChange(statusPopoverProduct, opt.key);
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
              })}

            {statusPopoverProduct && statusPopoverMode === 'promo' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveQuickPromo(statusPopoverProduct);
                }}
                className="p-2.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusPopoverMode('list');
                      setPromoError(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1b4d3e] hover:text-[#153e32] cursor-pointer"
                  >
                    <IoChevronBackOutline className="w-3.5 h-3.5" />
                    <span>Estados</span>
                  </button>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    Precio promocional
                  </span>
                </div>

                {/* Live crossed-out vs promo price preview */}
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 truncate">
                    {statusPopoverProduct.name}
                  </span>
                  <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                    {Number(promoOriginalPrice) > 0 && (
                      <span className="text-xs text-slate-400 line-through">
                        S/ {Number(promoOriginalPrice).toFixed(2)}
                      </span>
                    )}
                    <span className="text-sm font-bold text-[#1b4d3e]">
                      {promoSalePrice.trim() !== '' && Number.isFinite(Number(promoSalePrice))
                        ? `S/ ${Number(promoSalePrice).toFixed(2)}`
                        : 'S/ --'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">
                      Precio original (tachado)
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] bg-white px-3 py-2">
                      <span className="text-xs font-medium text-slate-400 mr-1.5">S/</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={promoOriginalPrice}
                        onChange={(e) => {
                          setPromoOriginalPrice(e.target.value);
                          if (promoError) setPromoError(null);
                        }}
                        placeholder="Ej: 45.00"
                        className="w-full text-sm text-slate-900 bg-transparent outline-none tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">
                      Precio promocional (nuevo)
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] bg-white px-3 py-2">
                      <span className="text-xs font-medium text-slate-400 mr-1.5">S/</span>
                      <input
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
                        className="w-full text-sm text-slate-900 bg-transparent outline-none tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {promoError && (
                  <p className="text-[11px] font-medium text-rose-600 leading-snug">{promoError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSavingPromo}
                    onClick={() => {
                      setStatusPopoverState(null);
                      setStatusPopoverMode('list');
                      setPromoError(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingPromo}
                    className="px-3.5 py-1.5 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {isSavingPromo ? (
                      <>
                        <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      'Aplicar promoción'
                    )}
                  </button>
                </div>
              </form>
            )}
          </AnchoredPopover>

          {/* Row (...) Action Menu Popover */}
          <AnchoredPopover
            open={Boolean(rowMenuProduct && rowMenuState)}
            anchorEl={rowMenuState?.anchorEl || null}
            onClose={() => setRowMenuState(null)}
            placement="bottom-end"
            zIndex={135}
            className="w-48 bg-white border border-slate-200/90 rounded-2xl shadow-xl p-1.5 animate-scale-in"
          >
            {rowMenuProduct && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const id = rowMenuProduct.id;
                    setRowMenuState(null);
                    handleCopyProductLink(id);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <IoLinkOutline className="w-4 h-4 text-slate-400" />
                  <span>Copiar enlace</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = rowMenuProduct;
                    setRowMenuState(null);
                    handleDuplicateProduct(p);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <IoCopyOutline className="w-4 h-4 text-slate-400" />
                  <span>Duplicar</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    const p = rowMenuProduct;
                    setRowMenuState(null);
                    if (p.isArchived) {
                      setLockedArchivedProduct(p);
                      return;
                    }
                    setProductToDelete(p);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                >
                  <IoTrashOutline className="w-4 h-4" />
                  <span>Eliminar</span>
                </button>
              </>
            )}
          </AnchoredPopover>

          {/* Floating 60fps Drag Ghost Preview (manual sort mode) */}
          {dragGhostMeta && (
            <div
              ref={dragGhostRef}
              className="fixed top-0 left-0 z-50 pointer-events-none will-change-transform"
              style={{
                width: `${dragGhostMeta.width}px`,
                transform: `translate3d(${dragGhostMeta.left}px, ${dragGhostMeta.initialTop}px, 0) scale(1.015)`,
              }}
            >
              {dragGhostMeta.type === 'category' ? (
                <div className="bg-white/95 backdrop-blur-xs border-2 border-emerald-500 rounded-xl py-2.5 px-3 shadow-2xl flex items-center gap-2 text-slate-900">
                  <span className="text-emerald-600 p-1">
                    <GripDotsIcon className="w-4 h-4" />
                  </span>
                  <span className="text-base sm:text-lg font-bold truncate">{dragGhostMeta.cat}</span>
                  <span className="text-sm text-slate-500 font-semibold tabular-nums">
                    ({dragGhostMeta.count})
                  </span>
                </div>
              ) : (
                <div className="bg-white/95 backdrop-blur-xs border-2 border-emerald-500 rounded-xl p-3 shadow-2xl flex items-center justify-between">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span className="text-emerald-600 p-1 shrink-0">
                      <GripDotsIcon className="w-4 h-4" />
                    </span>
                    <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                      {dragGhostMeta.prod.images?.[0] || dragGhostMeta.prod.imageUrl ? (
                        <img
                          src={dragGhostMeta.prod.images?.[0] || dragGhostMeta.prod.imageUrl}
                          alt={dragGhostMeta.prod.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <IoCubeOutline className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <span className="text-base font-medium text-slate-900 truncate">
                      {dragGhostMeta.prod.name}
                    </span>
                  </div>
                  <span className="hidden sm:inline text-base font-bold tabular-nums text-slate-800 ml-3 shrink-0">
                    S/ {dragGhostMeta.prod.price.toFixed(2)}
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ========================================================
          MODAL 1: ACTUALIZACIÓN MASIVA DE PRECIOS (image_4fba3206.png)
          ======================================================== */}
      {showPriceModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-100 relative space-y-3.5 sm:space-y-4 animate-scale-in max-h-[90dvh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-lg md:text-xl font-bold text-slate-900 leading-snug">
                Actualización masiva de precios
              </h3>
              <button
                type="button"
                aria-label="close"
                onClick={() => setShowPriceModal(false)}
                className="icon-btn shrink-0 text-slate-400 hover:text-slate-600 cursor-pointer p-1 -mt-1 -mr-1"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {/* ¿Qué vas a hacer? */}
            <div className="space-y-1.5">
              <label className="text-sm font-bold text-slate-800 block">
                ¿Qué vas a hacer? <span className="text-emerald-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriceAction('aumentar')}
                  className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-sm flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
                    priceAction === 'aumentar'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                      : 'bg-slate-100 text-slate-600 border border-transparent'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${priceAction === 'aumentar' ? 'border-[#1b4d3e] bg-[#1b4d3e]' : 'border-slate-400'}`}>
                    {priceAction === 'aumentar' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="truncate">Aumentar</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPriceAction('descontar')}
                  className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-sm flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
                    priceAction === 'descontar'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                      : 'bg-slate-100 text-slate-600 border border-transparent'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${priceAction === 'descontar' ? 'border-[#1b4d3e] bg-[#1b4d3e]' : 'border-slate-400'}`}>
                    {priceAction === 'descontar' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="truncate">Descontar</span>
                </button>
              </div>
            </div>

            {/* ¿A cuántos productos? */}
            <div className="space-y-1.5">
              <label className="text-sm font-bold text-slate-800 block">
                ¿A cuántos productos? <span className="text-emerald-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriceTarget('todos')}
                  className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-sm flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
                    priceTarget === 'todos'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                      : 'bg-slate-100 text-slate-600 border border-transparent'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${priceTarget === 'todos' ? 'border-[#1b4d3e] bg-[#1b4d3e]' : 'border-slate-400'}`}>
                    {priceTarget === 'todos' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="truncate">Productos</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPriceTarget('categoria')}
                  className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-sm flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
                    priceTarget === 'categoria'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                      : 'bg-slate-100 text-slate-600 border border-transparent'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${priceTarget === 'categoria' ? 'border-[#1b4d3e] bg-[#1b4d3e]' : 'border-slate-400'}`}>
                    {priceTarget === 'categoria' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="truncate">Categoría</span>
                </button>
              </div>
            </div>

            {/* Category Dropdown if 'Categoría' */}
            {priceTarget === 'categoria' && (
              <div className="space-y-1.5 animate-fade-in">
                <label className="text-sm font-bold text-slate-800 block">
                  Seleccioná una categoría <span className="text-emerald-600">*</span>
                </label>
                <select
                  value={priceSelectedCat}
                  onChange={(e) => setPriceSelectedCat(e.target.value)}
                  className="w-full px-3 sm:px-3.5 py-2 sm:py-2.5 bg-[#edf2f7] rounded-xl md:text-base text-slate-800 outline-none cursor-pointer"
                >
                  <option value="">Elegir</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Ingresá el monto o porcentaje */}
            <div className="space-y-1.5">
              <label className="text-sm font-bold text-slate-800 block">
                {priceUnit === 'S/' ? 'Ingresá el monto' : 'Ingresá el porcentaje'} <span className="text-emerald-600">*</span>
              </label>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                <input
                  type="number"
                  placeholder={priceUnit === 'S/' ? (priceAction === 'aumentar' ? 'S/ de aumento' : 'S/ de descuento') : (priceAction === 'aumentar' ? '% de aumento' : '% de descuento')}
                  value={priceAmount}
                  onChange={(e) => setPriceAmount(e.target.value)}
                  className="min-w-0 w-full flex-1 px-3 sm:px-3.5 py-2.5 sm:py-3 bg-transparent md:text-base text-slate-900 outline-none"
                />
                <div className="flex border-l border-slate-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPriceUnit('S/')}
                    className={`px-3.5 sm:px-4 py-2.5 sm:py-3 font-bold text-base cursor-pointer transition-colors ${priceUnit === 'S/' ? 'bg-[#1b4d3e] text-white' : 'bg-white text-slate-700'}`}
                  >
                    S/
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriceUnit('%')}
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
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 text-sm pb-2 border-b border-slate-100">
                <input
                  type="checkbox"
                  checked={applyBasePrice}
                  onChange={(e) => setApplyBasePrice(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] shrink-0"
                />
                <span>Precio base del producto</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 text-sm pt-0.5">
                <input
                  type="checkbox"
                  checked={roundAmounts}
                  onChange={(e) => setRoundAmounts(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] shrink-0"
                />
                <span>Redondear montos</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleSaveMassPrices}
              disabled={isSavingMassPrices}
              className="w-full py-2.5 sm:py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm sm:text-base rounded-xl shadow-md cursor-pointer transition-transform active:scale-95 disabled:opacity-80 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              {isSavingMassPrices ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                'Guardar'
              )}
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          MODAL 2: ACTUALIZACIÓN MASIVA DE DIMENSIONES (image_615112c4.png)
          ======================================================== */}
      {showDimensionsModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-100 relative space-y-3 sm:space-y-4 animate-scale-in max-h-[90dvh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-lg md:text-xl font-bold text-slate-900 leading-snug">
                Actualización masiva de dimensiones
              </h3>
              <button
                type="button"
                aria-label="close"
                onClick={() => setShowDimensionsModal(false)}
                className="icon-btn shrink-0 text-slate-400 hover:text-slate-600 cursor-pointer p-1 -mt-1 -mr-1"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {/* ¿A cuántos productos? */}
            <div className="space-y-1.5">
              <label className="text-sm font-bold text-slate-800 block">¿A cuántos productos?</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDimTarget('todos')}
                  className={`py-2 px-2.5 sm:px-3 rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 cursor-pointer leading-tight ${
                    dimTarget === 'todos'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                      : 'bg-slate-100 text-slate-600 border border-transparent'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border shrink-0 flex items-center justify-center ${dimTarget === 'todos' ? 'border-[#1b4d3e] bg-[#1b4d3e]' : 'border-slate-400'}`}>
                    {dimTarget === 'todos' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="truncate">Todos los productos</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDimTarget('categoria')}
                  className={`py-2 px-2.5 sm:px-3 rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 cursor-pointer leading-tight ${
                    dimTarget === 'categoria'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-500 font-bold'
                      : 'bg-slate-100 text-slate-600 border border-transparent'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border shrink-0 flex items-center justify-center ${dimTarget === 'categoria' ? 'border-[#1b4d3e] bg-[#1b4d3e]' : 'border-slate-400'}`}>
                    {dimTarget === 'categoria' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="truncate">Por categoría</span>
                </button>
              </div>
            </div>

            {dimTarget === 'categoria' && (
              <div className="space-y-1">
                <select
                  value={dimSelectedCat}
                  onChange={(e) => setDimSelectedCat(e.target.value)}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-xl md:text-base text-slate-800 outline-none cursor-pointer"
                >
                  <option value="">Elegir</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Peso + Isometric Cube Graphic */}
            <div className="grid grid-cols-12 gap-2 sm:gap-3 items-center pt-0.5">
              <div className="col-span-7 space-y-1 min-w-0">
                <label className="text-sm font-bold text-slate-800 block">
                  Peso <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massWeight}
                    onChange={(e) => setMassWeight(e.target.value)}
                    placeholder="0,500"
                    className="min-w-0 w-full flex-1 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-transparent md:text-base text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-2.5 sm:px-3 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                    Kg.
                  </span>
                </div>
                <span className="text-xs text-slate-400 block">Ej: 0,500 Kg</span>
              </div>

              <div className="col-span-5 flex justify-center py-0.5">
                <svg className="w-full max-w-[112px] sm:max-w-[124px] h-auto text-[#1e5144]" viewBox="0 0 124 92" fill="none" stroke="currentColor">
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
                <label className="text-xs sm:text-sm font-bold text-slate-800 block truncate">
                  Profundidad <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massDepth}
                    onChange={(e) => setMassDepth(e.target.value)}
                    placeholder="10"
                    className="min-w-0 w-full flex-1 px-2 py-1.5 sm:py-2 bg-transparent md:text-base text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                    Cm.
                  </span>
                </div>
                <span className="text-xs text-slate-400 block truncate">Ej: 10 cm</span>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs sm:text-sm font-bold text-slate-800 block truncate">
                  Altura <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massHeight}
                    onChange={(e) => setMassHeight(e.target.value)}
                    placeholder="30"
                    className="min-w-0 w-full flex-1 px-2 py-1.5 sm:py-2 bg-transparent md:text-base text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                    Cm.
                  </span>
                </div>
                <span className="text-xs text-slate-400 block truncate">Ej: 30 cm</span>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs sm:text-sm font-bold text-slate-800 block truncate">
                  Ancho <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massWidth}
                    onChange={(e) => setMassWidth(e.target.value)}
                    placeholder="20"
                    className="min-w-0 w-full flex-1 px-2 py-1.5 sm:py-2 bg-transparent md:text-base text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-xs sm:text-sm flex items-center justify-center shrink-0">
                    Cm.
                  </span>
                </div>
                <span className="text-xs text-slate-400 block truncate">Ej: 20 cm</span>
              </div>
            </div>

            {/* Accordion: Importar desde archivo csv matching image_ad3c1d17.png */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCsvAccordion(!showCsvAccordion)}
                className="w-full p-2.5 sm:p-3 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-900 font-bold text-sm flex items-center justify-between cursor-pointer"
              >
                <span>Importar desde archivo csv.</span>
                <IoChevronDownOutline className={`w-4 h-4 text-emerald-800 transition-transform ${showCsvAccordion ? 'rotate-180' : ''}`} />
              </button>

              {showCsvAccordion && (
                <div className="p-3 sm:p-4 bg-white space-y-3 animate-fade-in border-t border-slate-100">
                  <p className="text-slate-600 leading-relaxed text-sm">
                    Agrega peso y dimensiones masivamente descargando y completando{' '}
                    <button type="button" onClick={handleDownloadDimensionsReference} className="text-emerald-700 font-bold underline cursor-pointer text-sm">
                      este archivo
                    </button>{' '}
                    siguiendo la fila de referencia.
                  </p>
                  <input
                    type="file"
                    ref={dimensionsFileInputRef}
                    accept=".csv"
                    className="hidden"
                    onChange={handleDimensionsFileSelect}
                  />
                  <div 
                    onClick={() => dimensionsFileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 rounded-xl p-4 sm:p-5 text-center bg-[#edf2f7]/50 hover:bg-[#edf2f7] cursor-pointer transition-colors"
                  >
                    <IoCloudUploadOutline className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                    <p className="text-slate-600 font-medium text-xs sm:text-sm">
                      Arrastra tu listado en formato .csv o{' '}
                      <span className="text-emerald-700 font-bold underline">Seleccionala desde tu computadora</span>
                    </p>
                  </div>
                </div>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-500 leading-snug">
              Ten en cuenta que esta funcionalidad esta sujeta a que los productos no excedan el peso y dimensiones máximas permitidas por la empresa de envío, si te excedes del limite no se podrá realizar el mismo.
            </p>

            <button
              type="button"
              onClick={handleSaveMassDimensions}
              disabled={isSavingMassDimensions}
              className="w-full py-2.5 sm:py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm sm:text-base rounded-xl shadow-md cursor-pointer transition-transform active:scale-95 disabled:opacity-80 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              {isSavingMassDimensions ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                'Guardar'
              )}
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          MODAL 3: ACTUALIZACIÓN MASIVA DE STOCK (image_f042a759.png)
          ======================================================== */}
      {showStockModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-100 relative space-y-3 sm:space-y-4 animate-scale-in max-h-[90dvh] flex flex-col overflow-hidden">
            {/* Header matching image_423ee134.png */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <h3 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight leading-snug">
                Actualización masiva de stock
              </h3>
              <button
                type="button"
                aria-label="close"
                onClick={() => setShowStockModal(false)}
                className="icon-btn shrink-0 w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 flex items-center justify-center cursor-pointer transition-colors -mr-1"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="relative shrink-0">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar producto por nombre..."
                value={stockSearchTerm}
                onChange={(e) => setStockSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 md:text-sm border border-slate-200 rounded-lg outline-none text-slate-800 placeholder-slate-400 focus:border-emerald-600 transition-colors"
              />
            </div>

            {/* Products count */}
            <div className="text-xs sm:text-sm text-slate-500 font-medium shrink-0 tabular-nums">
              {filteredStockProducts.length} {filteredStockProducts.length === 1 ? 'producto' : 'productos'}
            </div>

            {/* Products list scrollable area */}
            <div className="space-y-2.5 sm:space-y-3 overflow-y-auto pr-1 flex-1">
              {filteredStockProducts.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-400">
                  No se encontraron productos coincidentes.
                </div>
              ) : (
                filteredStockProducts.map((prod) => {
                  const item = stockEditItems[prod.id] || {
                    productType: prod.productType || (prod.isAvailable ? 'Disponible:' : 'Sin stock:'),
                    manageStock: prod.manageStock ?? false,
                    stockQuantity: prod.stockQuantity ?? 0,
                    price: prod.price !== undefined && prod.price !== null ? String(prod.price) : '',
                    previousPrice: prod.previousPrice !== undefined && prod.previousPrice !== null ? String(prod.previousPrice) : '',
                  };

                  return (
                    <div
                      key={prod.id}
                      className="border border-slate-200 rounded-lg p-3.5 sm:p-4 bg-white space-y-2.5 sm:space-y-3 shadow-2xs"
                    >
                      {/* Product Name bold */}
                      <div className="font-bold text-sm sm:text-base text-slate-900">
                        {prod.name}
                      </div>

                      {/* Tipo de producto */}
                      <div className="space-y-1">
                        <label className="block text-xs sm:text-sm text-slate-600 font-medium">
                          Tipo de producto:
                        </label>
                        <div className="relative w-52 max-w-full sm:w-56">
                          <select
                            value={item.productType}
                            onChange={(e) =>
                              handleUpdateStockItem(prod.id, { productType: e.target.value })
                            }
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 sm:py-2 md:text-sm text-slate-800 appearance-none outline-none focus:border-emerald-600 cursor-pointer pr-8"
                          >
                            <option value="Disponible:">Disponible:</option>
                            <option value="Sin stock:">Sin stock:</option>
                            <option value="Promocional:">Promocional:</option>
                            <option value="A consultar:">A consultar:</option>
                            <option value="Variante:">Variante:</option>
                            <option value="Oculto:">Oculto:</option>
                          </select>
                          <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      {/* Campos de promoción cuando el tipo es Promocional: */}
                      {item.productType === 'Promocional:' && (
                        <div className="grid grid-cols-2 gap-3 pt-0.5 animate-fade-in">
                          <div>
                            <label className="block font-bold text-slate-800 text-xs mb-1">
                              Precio <span className="text-emerald-600 font-bold">*</span>
                            </label>
                            <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                              <span className="text-xs font-medium text-slate-500 mr-2">S/</span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={item.price}
                                onChange={(e) =>
                                  handleUpdateStockItem(prod.id, { price: e.target.value })
                                }
                                placeholder="0"
                                className="w-full bg-transparent md:text-sm text-slate-900 outline-none"
                              />
                            </div>
                            <p className="mt-1 text-xs text-slate-500">Precio base</p>
                          </div>

                          <div>
                            <label className="block font-bold text-slate-800 text-xs mb-1">
                              Precio original <span className="text-emerald-600 font-bold">*</span>
                            </label>
                            <div className="flex items-center bg-[#edf2f7] rounded-md px-3 py-2 border border-transparent focus-within:border-slate-300 focus-within:bg-white">
                              <span className="text-xs font-medium text-slate-500 mr-2">S/</span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={item.previousPrice}
                                onChange={(e) =>
                                  handleUpdateStockItem(prod.id, { previousPrice: e.target.value })
                                }
                                placeholder="0"
                                className="w-full bg-transparent md:text-sm text-slate-900 outline-none"
                              />
                            </div>
                            <p className="mt-1 text-xs text-slate-500">Valor sin promoción</p>
                          </div>
                        </div>
                      )}

                      {/* Gestionar stock y Stock actual (ocultos en tipo "A consultar:") */}
                      {item.productType !== 'A consultar:' && (
                        <>
                          <div className="flex items-center justify-start gap-3 pt-0.5">
                            <div className="flex items-center gap-1.5 text-sm text-slate-700">
                              <span>Gestionar stock</span>
                              <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateStockItem(prod.id, { manageStock: !item.manageStock })
                              }
                              className={`w-11 h-6 flex items-center rounded-full p-0.5 cursor-pointer transition-colors shrink-0 ${
                                item.manageStock ? 'bg-[#1b4d3e]' : 'bg-slate-300'
                              }`}
                            >
                              <div
                                className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform ${
                                  item.manageStock ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          <div className="flex items-center justify-start gap-3 pt-0.5">
                            <span className="text-sm text-slate-700 font-medium">
                              Stock actual:
                            </span>
                            <input
                              type="number"
                              min="0"
                              value={item.stockQuantity}
                              onChange={(e) =>
                                handleUpdateStockItem(prod.id, {
                                  stockQuantity: Math.max(0, parseInt(e.target.value) || 0),
                                })
                              }
                              className="w-24 px-2.5 py-1.5 md:text-sm border border-slate-200 rounded-lg text-center text-slate-800 outline-none focus:border-emerald-600"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2.5 sm:gap-3 pt-3 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => setShowStockModal(false)}
                className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 rounded-lg cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveStockChanges}
                disabled={isSavingMassStock}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white text-sm font-bold rounded-lg cursor-pointer shadow-xs transition-colors disabled:opacity-80 disabled:cursor-not-allowed"
              >
                {isSavingMassStock ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  'Guardar'
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          MODAL 3: ACTUALIZACIÓN MASIVA POR PLANILLA (image_2b24d02a.png)
          ======================================================== */}
      {showPlanillaModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900">
                Actualización masiva por planilla
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (isSavingPlanilla) return;
                  setShowPlanillaModal(false);
                  setSelectedPlanillaFileName(null);
                  setPendingPlanillaProducts(null);
                  setPlanillaSummary(null);
                  setPlanillaError(null);
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 -mr-1"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {/* Columna izquierda: Instrucciones */}
              <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-2 text-xs text-slate-700 leading-relaxed">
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
              <div className="border border-slate-200/80 rounded-xl p-4 flex flex-col justify-between gap-4 bg-white">
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-900 block">
                    1. Descargar planilla actual
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadProductsPlanilla}
                    disabled={products.length === 0 || isDownloadingPlanilla}
                    className="w-full px-4 py-2.5 bg-[#2563eb] hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-2 transition-colors"
                  >
                    {isDownloadingPlanilla ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Generando Excel...</span>
                      </>
                    ) : (
                      <>
                        <IoDownloadOutline className="w-4 h-4" />
                        <span>Descargar plantilla Excel ({products.length})</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="border-t border-slate-200/80 pt-3.5 space-y-2.5">
                  <span className="text-xs font-bold text-slate-900 block">
                    2. Subir archivo editado
                  </span>
                  <input
                    type="file"
                    ref={planillaFileInputRef}
                    accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                    className="hidden"
                    onChange={handlePlanillaFileSelect}
                  />
                  <button
                    type="button"
                    disabled={isSavingPlanilla}
                    onClick={() => planillaFileInputRef.current?.click()}
                    className="w-full px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
                  >
                    <IoCloudUploadOutline className="w-4 h-4" />
                    <span>Seleccionar archivo Excel / CSV</span>
                  </button>

                  {selectedPlanillaFileName && (
                    <div className="text-xs font-semibold text-emerald-700 truncate">
                      ✓ {selectedPlanillaFileName}
                    </div>
                  )}

                  {planillaError && (
                    <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3 py-2 font-medium flex items-start gap-2">
                      <IoAlertCircleOutline className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{planillaError}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSavingPlanilla}
                onClick={() => {
                  setShowPlanillaModal(false);
                  setSelectedPlanillaFileName(null);
                  setPendingPlanillaProducts(null);
                  setPlanillaSummary(null);
                  setPlanillaError(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPlanillaChanges}
                disabled={!pendingPlanillaProducts || isSavingPlanilla}
                className="px-5 py-2 rounded-xl bg-[#1b4d3e] text-white text-xs font-bold hover:bg-[#164034] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {isSavingPlanilla ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  'Confirmar cambios'
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          MODAL 4: IMPORTAR CATÁLOGO (image_970ebc8c.png)
          ======================================================== */}
      {showImportCatalogModal && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            <button
              type="button"
              onClick={() => {
                if (isImportingCatalog) return;
                setShowImportCatalogModal(false);
                setImportCatalogError(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-slate-900">
              Importar catálogo
            </h3>

            <input
              type="file"
              ref={catalogFileInputRef}
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleImportCatalogFile(f);
              }}
            />

            <div 
              onClick={() => {
                if (!isImportingCatalog) catalogFileInputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isImportingCatalog) return;
                const f = e.dataTransfer.files?.[0];
                if (f) handleImportCatalogFile(f);
              }}
              className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center bg-[#f8fafc] hover:bg-slate-100 cursor-pointer transition-colors space-y-2"
            >
              {isImportingCatalog ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <span className="w-7 h-7 border-3 border-emerald-200 border-t-[#1b4d3e] rounded-full animate-spin" />
                  <p className="text-xs text-slate-700 font-semibold">Importando productos al catálogo...</p>
                </div>
              ) : (
                <>
                  <IoCloudUploadOutline className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600 font-medium">
                    Arrastrá tu archivo CSV o{' '}
                    <span className="text-emerald-700 font-bold underline">Seleccionalo desde tu computadora</span>
                  </p>
                </>
              )}
            </div>

            {importCatalogError && (
              <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3 py-2 font-medium flex items-start gap-2">
                <IoAlertCircleOutline className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{importCatalogError}</span>
              </div>
            )}

            <p className="text-xs text-slate-600 leading-relaxed">
              El archivo .CSV tiene que tener un formato particular. Si no sabés cual es{' '}
              <button
                type="button"
                onClick={handleDownloadCatalogTemplate}
                className="inline-flex items-center gap-1 text-emerald-700 font-bold underline cursor-pointer"
              >
                <IoDownloadOutline className="w-3.5 h-3.5" />
                <span>bajá este archivo</span>
              </button>{' '}
              para usarlo como referencia.
            </p>

            {products.length > 0 && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  ¿Querés llevar tu catálogo a otra tienda?
                </span>
                <button
                  type="button"
                  onClick={handleExportCatalogCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#edf2f6] hover:bg-[#e2e8f0] text-slate-800 text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                >
                  <IoDownloadOutline className="w-3.5 h-3.5" />
                  <span>Exportar catálogo ({products.length})</span>
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          MODAL 5: CAMBIAR NOMBRE DE CATEGORÍA (image_0ef1d753.png)
          ======================================================== */}
      {renameCategoryTarget && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            <button
              onClick={() => setRenameCategoryTarget(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-slate-900">
              Cambiar nombre de categoría
            </h3>

            <p className="text-xs text-slate-600">
              Este cambio se aplicará a todos los productos asignados actualmente a <strong className="text-slate-900">{renameCategoryTarget}</strong>.
            </p>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700">
                Nuevo nombre de la categoría <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg md:text-xs outline-none focus:border-blue-500"
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRenameCategoryTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmCategoryRename}
                className="px-5 py-2 rounded-xl bg-[#1b4d3e] text-white text-xs font-bold hover:bg-[#164034] transition-colors cursor-pointer"
              >
                Confirmar cambio
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ========================================================
          MODAL: CONFIRMAR ELIMINACIÓN DE PRODUCTO (image (3).png)
          ======================================================== */}
      {productToDelete && createPortal(
        <div className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4">
            {/* Header: Title and Close button */}
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                ¿Eliminar este producto?
              </h3>
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-md transition-colors"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            {/* Product thumbnail & name */}
            <div className="flex items-center gap-3 py-1">
              <div className="w-12 h-12 bg-slate-100 rounded-lg overflow-hidden shrink-0 flex items-center justify-center border border-slate-200">
                {(productToDelete.images?.[0] || productToDelete.imageUrl) ? (
                  <img
                    src={productToDelete.images?.[0] || productToDelete.imageUrl}
                    alt={productToDelete.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#edf2f7] flex items-center justify-center text-slate-300">
                    <IoCubeOutline className="w-6 h-6 text-slate-300" />
                  </div>
                )}
              </div>
              <div className="font-bold text-sm text-slate-800 line-clamp-2">
                {productToDelete.name}
              </div>
            </div>

            {/* Warning Message */}
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              El producto va a desaparecer de tu tienda y no vas a poder recuperarlo.
            </p>

            {/* Action buttons */}
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                type="button"
                disabled={isDeletingProduct}
                onClick={() => setProductToDelete(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingProduct}
                onClick={async () => {
                  try {
                    setIsDeletingProduct(true);
                    await onDeleteProduct(productToDelete.id);
                  } catch (e) {
                    console.error('Error al eliminar producto:', e);
                  } finally {
                    setIsDeletingProduct(false);
                    setProductToDelete(null);
                  }
                }}
                className="px-5 py-2 bg-[#dc2626] hover:bg-[#b91c1c] text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors shadow-xs cursor-pointer flex items-center gap-2 disabled:opacity-75"
              >
                {isDeletingProduct ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Eliminando...</span>
                  </>
                ) : (
                  <span>Sí, eliminar</span>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal de Límite de Productos Alcanzado */}
      {showLimitModal && createPortal(
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-5 animate-scale-in">
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <IoAlertCircleOutline className="w-7 h-7" />
              </div>
              <button
                type="button"
                onClick={() => setShowLimitModal(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-slate-900">
                Límite de productos alcanzado
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Tu <strong>{planDisplayName}</strong> permite publicar hasta <strong>{effectiveProductLimit} productos</strong> y ya cuentas con <strong>{products.length} productos</strong> registrados.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowLimitModal(false);
                  if (onOpenPlanModal) onOpenPlanModal();
                }}
                className="w-full sm:flex-1 py-2.5 px-4 bg-[#1b4d3e] hover:bg-[#153e32] text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center text-center shadow-xs"
              >
                Mejorar mi Plan
              </button>
              <button
                type="button"
                onClick={() => setShowLimitModal(false)}
                className="w-full sm:w-auto py-2.5 px-4 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-center"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Producto archivado bloqueado */}
      {lockedArchivedProduct && createPortal(
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <IoArchiveOutline className="w-7 h-7" />
              </div>
              <button
                type="button"
                onClick={() => setLockedArchivedProduct(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                title="Cerrar"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-slate-900">
                Producto archivado por límite de plan
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                El producto <strong className="text-slate-900 font-semibold">"{lockedArchivedProduct.name}"</strong> fue archivado automáticamente porque supera la capacidad de <strong className="text-slate-900 font-semibold">{effectiveProductLimit ?? 15} productos</strong> de tu {planDisplayName}.
              </p>

            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-slate-100">
              {onOpenPlanModal && (
                <button
                  type="button"
                  onClick={() => {
                    setLockedArchivedProduct(null);
                    onOpenPlanModal();
                  }}
                  className="w-full sm:flex-1 py-2.5 px-4 bg-[#1b4d3e] hover:bg-[#153e32] text-white rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center justify-center text-center"
                >
                  Mejorar mi Plan
                </button>
              )}
              <button
                type="button"
                onClick={() => setLockedArchivedProduct(null)}
                className="w-full sm:w-auto py-2.5 px-4 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-center"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Tu catálogo público (matching image_d2dc043c.png & image_033d8696.png with LIDINI green) */}
      {showCatalogLinkModal && createPortal(
        <div
          onClick={() => setShowCatalogLinkModal(false)}
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative text-center space-y-4 animate-scale-in"
          >
            <button
              type="button"
              onClick={() => setShowCatalogLinkModal(false)}
              aria-label="Cerrar"
              className="absolute top-4 right-4 w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-full bg-[#ecfdf5] text-[#1b4d3e] flex items-center justify-center mx-auto">
              <IoCheckmarkCircle className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-slate-900">Tu catálogo público</h3>
              <p className="text-sm text-slate-500 leading-relaxed">
                Comparte este enlace por WhatsApp o redes sociales para que tus clientes vean tus productos.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 p-3 bg-slate-50/50 space-y-2.5 text-left">
              <div className="text-xs sm:text-sm font-medium text-slate-800 break-all px-1">
                {publicCatalogUrl}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await copyTextToClipboard(publicCatalogUrl);
                  setCopiedCatalogUrl(true);
                  notifyAction('Enlace de catálogo copiado', 'success', { durationMs: 2000 });
                  setTimeout(() => setCopiedCatalogUrl(false), 2000);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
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
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
              <a
                href={publicCatalogRelativeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <IoOpenOutline className="w-4 h-4" />
                <span>Abrir catálogo</span>
              </a>
              <button
                type="button"
                onClick={() => setShowCatalogLinkModal(false)}
                className="w-full sm:w-auto py-2.5 px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                Ok
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Mobile Actions Sheet (matching image_57cf82e6.png) */}
      {showMobileActionsSheet && createPortal(
        <div
          onClick={() => setShowMobileActionsSheet(false)}
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-end md:items-center justify-center animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full md:max-w-md rounded-t-3xl md:rounded-2xl max-h-[85dvh] overflow-y-auto p-5 shadow-2xl space-y-3 animate-scale-in"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Acciones</h3>
              <button
                type="button"
                onClick={() => setShowMobileActionsSheet(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  setShowImportCatalogModal(true);
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <TrayUploadIcon className="w-4 h-4 text-slate-500" />
                  <span>Importar desde CSV</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  setShowPlanillaModal(true);
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <IoDocumentTextOutline className="w-4 h-4 text-slate-500" />
                  <span>Editar por planilla (Excel)</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  setShowPriceModal(true);
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <IoPencilOutline className="w-4 h-4 text-slate-500" />
                  <span>Editar precios masivamente</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  handleOpenStockModal();
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <IoCubeOutline className="w-4 h-4 text-slate-500" />
                  <span>Editar stocks masivamente</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  setShowDimensionsModal(true);
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <SquarePenIcon className="w-4 h-4 text-slate-500" />
                  <span>Carga de dimensiones</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              {onAddCategory && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileActionsSheet(false);
                    setNewCategoryInput('');
                    setShowAddCategoryModal(true);
                  }}
                  className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <IoAddOutline className="w-4 h-4 text-slate-500" />
                    <span>Nueva categoría</span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  handleSortAlphabetically();
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <SortDescendingIcon className="w-4 h-4 text-slate-500" />
                  <span>Ordenar alfabéticamente</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  setSortBy((prev) => (prev === 'manual' ? 'recent' : 'manual'));
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <IoReorderTwoOutline className="w-4 h-4 text-slate-500" />
                  <span>
                    {sortBy === 'manual' ? 'Ver tabla estándar' : 'Orden manual por categorías'}
                  </span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  setShowHelpModal(true);
                }}
                className="w-full flex items-center justify-between py-3 text-left text-sm font-medium text-slate-800 hover:text-[#1b4d3e] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <IoBookOutline className="w-4 h-4 text-slate-500" />
                  <span>Ver guía rápida</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Guía rápida de Productos */}
      {showHelpModal && createPortal(
        <div
          onClick={() => setShowHelpModal(false)}
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-scale-in"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#1b4d3e] flex items-center justify-center">
                  <IoBookOutline className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Guía rápida de Productos</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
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
                  Usa el menú <strong className="text-slate-800">...</strong> para importar CSV, actualizar por planilla Excel o activar el <strong className="text-slate-800">Orden manual por categorías</strong>.
                </span>
              </li>
            </ul>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-5 py-2 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Nueva Categoría */}
      {showAddCategoryModal && createPortal(
        <div
          onClick={() => !isAddingCategory && setShowAddCategoryModal(false)}
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-100 space-y-4 animate-scale-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Nueva categoría</h3>
              <button
                type="button"
                onClick={() => setShowAddCategoryModal(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <input
              type="text"
              placeholder="Ej: Poleras, Accesorios, Bebidas..."
              value={newCategoryInput}
              onChange={(e) => setNewCategoryInput(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === 'Enter' && newCategoryInput.trim() && onAddCategory && !isAddingCategory) {
                  setIsAddingCategory(true);
                  try {
                    await Promise.resolve(onAddCategory(newCategoryInput.trim()));
                    notifyAction('Categoría creada', 'success');
                    setShowAddCategoryModal(false);
                    setNewCategoryInput('');
                  } finally {
                    setIsAddingCategory(false);
                  }
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#1b4d3e] text-sm text-slate-900 outline-none"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCategoryModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!newCategoryInput.trim() || isAddingCategory}
                onClick={async () => {
                  if (!newCategoryInput.trim() || !onAddCategory) return;
                  setIsAddingCategory(true);
                  try {
                    await Promise.resolve(onAddCategory(newCategoryInput.trim()));
                    notifyAction('Categoría creada', 'success');
                    setShowAddCategoryModal(false);
                    setNewCategoryInput('');
                  } finally {
                    setIsAddingCategory(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Crear
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Confirmación de Eliminación Masiva */}
      {showBulkDeleteModal && createPortal(
        <div
          onClick={() => !isBulkProcessing && setShowBulkDeleteModal(false)}
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-scale-in"
          >
            <h3 className="text-lg font-bold text-slate-900">
              Eliminar {selectedIds.size} producto(s)
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              ¿Estás seguro de eliminar los productos seleccionados? Esta acción no se puede deshacer.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isBulkProcessing}
                onClick={() => setShowBulkDeleteModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkProcessing}
                onClick={handleConfirmBulkDelete}
                className="px-5 py-2 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white text-sm font-semibold cursor-pointer inline-flex items-center gap-2 disabled:opacity-70"
              >
                {isBulkProcessing ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Eliminando...</span>
                  </>
                ) : (
                  <span>Sí, eliminar</span>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Native Mobile Bottom Sheet / Modal: Configurar precio promocional */}
      {promoSheetProduct && createPortal(
        <div
          onClick={() => !isSavingPromo && setPromoSheetProduct(null)}
          className="fixed inset-0 z-[140] bg-black/50 backdrop-blur-xs flex items-end md:items-center justify-center animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full md:max-w-md rounded-t-3xl md:rounded-2xl max-h-[88dvh] overflow-y-auto shadow-2xl animate-scale-in"
          >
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

              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    Precio promocional
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isSavingPromo}
                  onClick={() => setPromoSheetProduct(null)}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Product summary & live crossed-out price preview */}
                <div className="rounded-2xl bg-[#f8fafc] border border-slate-200/80 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {promoSheetProduct.images?.[0] || promoSheetProduct.imageUrl ? (
                        <img
                          src={promoSheetProduct.images?.[0] || promoSheetProduct.imageUrl}
                          alt={promoSheetProduct.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <IoCubeOutline className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {promoSheetProduct.name}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                    {Number(promoOriginalPrice) > 0 && (
                      <span className="text-xs text-slate-400 line-through">
                        S/ {Number(promoOriginalPrice).toFixed(2)}
                      </span>
                    )}
                    <span className="text-base font-bold text-[#1b4d3e]">
                      {promoSalePrice.trim() !== '' && Number.isFinite(Number(promoSalePrice))
                        ? `S/ ${Number(promoSalePrice).toFixed(2)}`
                        : 'S/ --'}
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Precio original (tachado)
                    </label>
                    <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-3.5 py-3">
                      <span className="text-sm font-medium text-slate-400 mr-2">S/</span>
                      <input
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
                        className="w-full bg-transparent text-base text-slate-900 outline-none tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Precio promocional (nuevo)
                    </label>
                    <div className="flex items-center bg-white rounded-xl border border-slate-300 focus-within:border-[#1b4d3e] focus-within:ring-2 focus-within:ring-[#1b4d3e]/10 px-3.5 py-3">
                      <span className="text-sm font-medium text-slate-400 mr-2">S/</span>
                      <input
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
                        className="w-full bg-transparent text-base text-slate-900 outline-none tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {promoError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
                    {promoError}
                  </div>
                )}
              </div>

              <div className="px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-slate-100 flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={isSavingPromo}
                  onClick={() => setPromoSheetProduct(null)}
                  className="px-4 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingPromo}
                  className="flex-1 py-3 px-4 rounded-xl bg-[#1b4d3e] hover:bg-[#153e32] text-white text-sm font-semibold cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {isSavingPromo ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <span>Aplicar promoción</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Add / Edit Product Drawer */}
      <AddProductDrawer
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setEditingProduct(null);
          setDuplicatingProduct(null);
        }}
        onAddProduct={async (savedProduct) => {
          if (editingProduct) {
            if (onUpdateProduct) {
              await onUpdateProduct(savedProduct);
            } else if (onUpdateProducts) {
              const updated = products.map((p) => (p.id === savedProduct.id ? savedProduct : p));
              await onUpdateProducts(updated);
            }
            if (hasOrderChanges && draftProducts) {
              setDraftProducts((prev) => (prev ? prev.map((p) => (p.id === savedProduct.id ? savedProduct : p)) : prev));
            }
          } else {
            await onAddProduct(savedProduct);
            if (hasOrderChanges && draftProducts) {
              setDraftProducts((prev) => (prev ? [...prev, savedProduct] : prev));
              const savedCat = (savedProduct.category || 'General').trim() || 'General';
              if (draftCategories && !draftCategories.some((c) => c.trim().toLowerCase() === savedCat.toLowerCase())) {
                setDraftCategories((prev) => (prev ? [...prev, savedCat] : prev));
              }
            }
          }
          const savedCategory = (savedProduct.category || 'General').trim() || 'General';
          setExpandedCategories((prev) => ({ ...prev, [savedCategory]: true }));
          if (
            selectedCategoryFilter !== 'Categorías' &&
            selectedCategoryFilter.trim().toLowerCase() !== savedCategory.toLowerCase()
          ) {
            setSelectedCategoryFilter('Categorías');
          }
          if (searchTerm && !matchesProductSearch(savedProduct, searchTerm)) {
            setSearchTerm('');
          }
          setEditingProduct(null);
          setDuplicatingProduct(null);
          setIsDrawerOpen(false);
          notifyAction('¡Producto guardado!', 'success');
        }}
        existingCategories={categories}
        initialProduct={editingProduct || duplicatingProduct}
        isDuplicating={Boolean(duplicatingProduct && !editingProduct)}
        isLimitReached={isLimitReached}
        effectiveLimit={effectiveProductLimit}
      />
    </div>
  );
};
