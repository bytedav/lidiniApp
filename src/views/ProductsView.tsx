import React, { useState, useRef } from 'react';
import { Product } from '../types';
import { AddProductDrawer } from './AddProductDrawer';
import { getActiveSession } from '../services/storeService';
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
  IoLockClosedOutline
} from 'react-icons/io5';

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
  onRenameCategory,
  onAddCategory,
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

  // Cálculo de límite de productos según el plan activo
  const effectiveProductLimit: number | null = (() => {
    if (typeof subscription?.productLimit === 'number') {
      return subscription.productLimit;
    }
    const rawPlan = (subscription?.planName || '').toUpperCase();
    if (rawPlan === 'PRUEBA_GRATUITA' || rawPlan.includes('GRATUITO')) {
      return 15;
    }
    if (rawPlan.includes('INICIAL')) {
      return 25;
    }
    if (rawPlan.includes('COMERCIAL')) {
      return 50;
    }
    if (rawPlan.includes('PREMIUM')) {
      return null;
    }
    return 15; // Por defecto el plan es gratuito (límite 15)
  })();

  const planDisplayName = (() => {
    const raw = (subscription?.planName || '').toUpperCase();
    if (raw === 'PRUEBA_GRATUITA' || raw.includes('GRATUITO')) return 'Plan Gratuito';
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
  }>>({});
  const [showImportCatalogModal, setShowImportCatalogModal] = useState(false);
  const catalogFileInputRef = useRef<HTMLInputElement>(null);
  const planillaFileInputRef = useRef<HTMLInputElement>(null);
  const dimensionsFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedPlanillaFileName, setSelectedPlanillaFileName] = useState<string | null>(null);
  const [pendingPlanillaProducts, setPendingPlanillaProducts] = useState<Product[] | null>(null);

  const [renameCategoryTarget, setRenameCategoryTarget] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [isSavingMassPrices, setIsSavingMassPrices] = useState(false);
  const [isSavingMassDimensions, setIsSavingMassDimensions] = useState(false);
  const [isSavingMassStock, setIsSavingMassStock] = useState(false);

  // Mass Price Update state (image_4fba3206.png / image_eabae908.png)
  const [priceAction, setPriceAction] = useState<'aumentar' | 'descontar'>('aumentar');
  const [priceTarget, setPriceTarget] = useState<'todos' | 'categoria'>('todos');
  const [priceSelectedCat, setPriceSelectedCat] = useState('');
  const [priceUnit, setPriceUnit] = useState<'S/' | '%'>('S/');
  const [priceAmount, setPriceAmount] = useState('');
  const [applyBasePrice, setApplyBasePrice] = useState(true);
  const [roundAmounts, setRoundAmounts] = useState(false);
  const [priceNotification, setPriceNotification] = useState<string | null>(null);

  // Mass Dimensions Update state (image_615112c4.png / image_ad3c1d17.png)
  const [dimTarget, setDimTarget] = useState<'todos' | 'categoria'>('todos');
  const [dimSelectedCat, setDimSelectedCat] = useState('');
  const [massWeight, setMassWeight] = useState('');
  const [massDepth, setMassDepth] = useState('');
  const [massHeight, setMassHeight] = useState('');
  const [massWidth, setMassWidth] = useState('');
  const [showCsvAccordion, setShowCsvAccordion] = useState(false);

  // Group products by category (solo categorías con al menos un producto)
  const usedCategoryKeys = new Set(
    products.map((p) => (p.category || 'General').trim().toLowerCase()).filter(Boolean)
  );
  const rawCategories = Array.from(new Set([
    ...(categoriesProp || [])
      .map((c) => (c || '').trim())
      .filter((c) => c && usedCategoryKeys.has(c.toLowerCase())),
    ...products.map((p) => (p.category || 'General').trim()).filter(Boolean)
  ]));
  const categories = rawCategories.length > 0 ? rawCategories : (products.length > 0 ? ['General'] : []);

  // Filtered products for mass stock update modal
  const filteredStockProducts = products.filter((p) =>
    p.name.toLowerCase().includes(stockSearchTerm.toLowerCase())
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

  const handleCopyProductLink = async (prodId: string) => {
    const baseDomain = getDomainBase();
    const url = effectiveSlug ? `${baseDomain}/${effectiveSlug}/${prodId}` : `${baseDomain}/${prodId}`;
    await copyTextToClipboard(url);
    setCopiedId(prodId);
    setPriceNotification('Copiado');
    setTimeout(() => setCopiedId(null), 1800);
    setTimeout(() => setPriceNotification((prev) => (prev === 'Copiado' ? null : prev)), 2000);
  };

  const handleCopyCategoryLink = async (catName: string) => {
    const baseDomain = getDomainBase();
    const cleanCat = catName.trim();
    const url = effectiveSlug ? `${baseDomain}/${effectiveSlug}/${encodeURIComponent(cleanCat)}` : `${baseDomain}/${encodeURIComponent(cleanCat)}`;
    await copyTextToClipboard(url);
    setCopiedId(`cat-${catName}`);
    setPriceNotification('Copiado');
    setTimeout(() => setCopiedId(null), 1800);
    setTimeout(() => setPriceNotification((prev) => (prev === 'Copiado' ? null : prev)), 2000);
  };

  // Sort alphabetically
  const handleSortAlphabetically = () => {
    if (!onUpdateProducts) return;
    const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name));
    onUpdateProducts(sorted);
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
      await Promise.all([
        Promise.resolve(onUpdateProducts(updated)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
      setShowPriceModal(false);
      setPriceNotification('¡Precios actualizados masivamente con éxito!');
      setTimeout(() => setPriceNotification(null), 3000);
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
      await Promise.all([
        Promise.resolve(onUpdateProducts(updated)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
      setShowDimensionsModal(false);
      setPriceNotification('¡Dimensiones actualizadas masivamente!');
      setTimeout(() => setPriceNotification(null), 3000);
    } finally {
      setIsSavingMassDimensions(false);
    }
  };

  // Stock Mass Update Handlers (image_f042a759.png)
  const handleOpenStockModal = () => {
    setIsEditMenuOpen(false);
    const initialItems: Record<string, { productType: string; manageStock: boolean; stockQuantity: number }> = {};
    products.forEach((p) => {
      initialItems[p.id] = {
        productType: p.productType || (p.isAvailable ? 'Disponible:' : 'Sin stock:'),
        manageStock: p.manageStock ?? (p.stockQuantity !== undefined && p.stockQuantity > 0),
        stockQuantity: p.stockQuantity ?? 0,
      };
    });
    setStockEditItems(initialItems);
    setStockSearchTerm('');
    setShowStockModal(true);
  };

  const handleUpdateStockItem = (
    id: string,
    partial: Partial<{ productType: string; manageStock: boolean; stockQuantity: number }>
  ) => {
    setStockEditItems((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { productType: 'Disponible:', manageStock: false, stockQuantity: 0 }),
        ...partial,
      },
    }));
  };

  const handleSaveStockChanges = async () => {
    if (!onUpdateProducts || isSavingMassStock) return;
    const updated = products.map((prod) => {
      const edited = stockEditItems[prod.id];
      if (!edited) return prod;
      const isAvailable = edited.productType === 'Disponible:';
      return {
        ...prod,
        productType: edited.productType,
        manageStock: edited.manageStock,
        stockQuantity: edited.stockQuantity,
        isAvailable,
        hasStock: !edited.manageStock || edited.stockQuantity > 0,
      };
    });
    setIsSavingMassStock(true);
    try {
      await Promise.all([
        Promise.resolve(onUpdateProducts(updated)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
      setShowStockModal(false);
      setPriceNotification('¡Stocks actualizados con éxito!');
      setTimeout(() => setPriceNotification(null), 3000);
    } finally {
      setIsSavingMassStock(false);
    }
  };

  // Handle Category Rename
  const handleConfirmCategoryRename = () => {
    if (!renameCategoryTarget || !newCategoryName.trim() || !onUpdateProducts) return;
    const cleanNewName = newCategoryName.trim();
    const updated = products.map((p) => {
      if (p.category === renameCategoryTarget) {
        return { ...p, category: cleanNewName };
      }
      return p;
    });
    onUpdateProducts(updated);
    if (onRenameCategory) {
      onRenameCategory(renameCategoryTarget, cleanNewName);
    }
    setRenameCategoryTarget(null);
    setNewCategoryName('');
  };

  // Helper to parse CSV rows
  const parseCSVRows = (text: string): string[][] => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    return lines.map((line) => {
      const row: string[] = [];
      let inQuotes = false;
      let currentField = '';
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"' || char === "'") {
          inQuotes = !inQuotes;
        } else if ((char === ',' || char === ';') && !inQuotes) {
          row.push(currentField.trim());
          currentField = '';
        } else {
          currentField += char;
        }
      }
      row.push(currentField.trim());
      return row;
    });
  };

  // 1. Download Planilla with actual Database Products
  const handleDownloadProductsPlanilla = () => {
    const headers = ['ID', 'Nombre', 'Precio', 'Precio anterior', 'Stock', 'Gestionar stock', 'Disponibilidad', 'Categoria'];
    const rows = products.length > 0 
      ? products.map((p) => [
          p.id,
          `"${(p.name || '').replace(/"/g, '""')}"`,
          p.price ?? 0,
          p.previousPrice ?? '',
          p.stockQuantity ?? 0,
          p.manageStock ? 'Sí' : 'No',
          p.isAvailable !== false ? 'Disponible' : 'No disponible',
          `"${(p.category || 'General').replace(/"/g, '""')}"`
        ])
      : [
          ['prod_ejemplo', '"Producto Ejemplo"', '1500', '1800', '10', 'Sí', 'Disponible', '"General"']
        ];
    
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `planilla_productos_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // 2. Handle Planilla File Upload & Parse
  const handlePlanillaFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedPlanillaFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) return;
        const parsed = parseCSVRows(text);
        if (parsed.length < 2) {
          alert('El archivo no contiene suficientes filas.');
          return;
        }

        const headers = parsed[0].map((h) => h.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        const idIdx = headers.findIndex((h) => h === 'id');
        const nameIdx = headers.findIndex((h) => h.includes('nombre') || h.includes('name') || h.includes('titulo'));
        const priceIdx = headers.findIndex((h) => h === 'precio' || h === 'price');
        const prevPriceIdx = headers.findIndex((h) => h.includes('anterior') || h.includes('prev'));
        const stockIdx = headers.findIndex((h) => h.includes('stock') && !h.includes('gestionar'));
        const manageStockIdx = headers.findIndex((h) => h.includes('gestionar'));
        const availIdx = headers.findIndex((h) => h.includes('disponib') || h.includes('status'));

        const updatedProducts = [...products];
        let changesCount = 0;

        for (let i = 1; i < parsed.length; i++) {
          const row = parsed[i];
          const rowId = idIdx !== -1 ? row[idIdx]?.trim() : '';
          const rowName = nameIdx !== -1 ? row[nameIdx]?.trim().replace(/^"|"$/g, '') : '';

          const pIdx = updatedProducts.findIndex((p) => 
            (rowId && p.id === rowId) || 
            (rowName && p.name.toLowerCase() === rowName.toLowerCase())
          );

          if (pIdx !== -1) {
            const current = updatedProducts[pIdx];
            const updated = { ...current };

            if (priceIdx !== -1 && row[priceIdx]) {
              const num = parseFloat(row[priceIdx].replace(/[^0-9.]/g, ''));
              if (!isNaN(num)) updated.price = num;
            }
            if (prevPriceIdx !== -1 && row[prevPriceIdx]) {
              const num = parseFloat(row[prevPriceIdx].replace(/[^0-9.]/g, ''));
              if (!isNaN(num)) updated.previousPrice = num;
            }
            if (stockIdx !== -1 && row[stockIdx] !== undefined) {
              const num = parseInt(row[stockIdx].replace(/[^0-9]/g, ''), 10);
              if (!isNaN(num)) updated.stockQuantity = num;
            }
            if (manageStockIdx !== -1 && row[manageStockIdx]) {
              const val = row[manageStockIdx].toLowerCase();
              updated.manageStock = val.includes('si') || val.includes('sí') || val === 'true' || val === '1';
            }
            if (availIdx !== -1 && row[availIdx]) {
              const val = row[availIdx].toLowerCase();
              updated.isAvailable = !val.includes('no') && !val.includes('sin') && !val.includes('oculto');
            }

            updatedProducts[pIdx] = updated;
            changesCount++;
          }
        }

        setPendingPlanillaProducts(updatedProducts);
        setPriceNotification(`Se detectaron ${changesCount} productos para actualizar de "${file.name}". Haz clic en "Confirmar cambios" para guardar.`);
      } catch (err) {
        console.error('Error al procesar planilla:', err);
        alert('Error al leer el archivo CSV. Verifica el formato e inténtalo de nuevo.');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmPlanillaChanges = () => {
    if (pendingPlanillaProducts && onUpdateProducts) {
      onUpdateProducts(pendingPlanillaProducts);
      setPriceNotification(`¡Planilla sincronizada con éxito en la base de datos!`);
      setShowPlanillaModal(false);
      setPendingPlanillaProducts(null);
      setSelectedPlanillaFileName(null);
      setTimeout(() => setPriceNotification(null), 3500);
    } else {
      setShowPlanillaModal(false);
    }
  };

  // 3. Import new catalog CSV directly into Database
  const handleImportCatalogFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) return;
        const parsed = parseCSVRows(text);
        if (parsed.length < 2) {
          alert('El archivo no contiene filas de productos.');
          return;
        }

        const headers = parsed[0].map((h) => h.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        const nameIdx = headers.findIndex((h) => h.includes('nombre') || h.includes('name') || h.includes('title') || h.includes('titulo'));
        const descIdx = headers.findIndex((h) => h.includes('desc'));
        const priceIdx = headers.findIndex((h) => h.includes('precio') || h.includes('price'));
        const prevPriceIdx = headers.findIndex((h) => h.includes('anterior') || h.includes('prev'));
        const catIdx = headers.findIndex((h) => h.includes('cat'));
        const stockIdx = headers.findIndex((h) => h.includes('stock'));

        let newProds: Product[] = [];
        const newCategories = new Set<string>();

        for (let i = 1; i < parsed.length; i++) {
          const row = parsed[i];
          const name = nameIdx !== -1 ? row[nameIdx]?.replace(/^"|"$/g, '').trim() : `Producto #${i}`;
          if (!name) continue;

          const price = priceIdx !== -1 ? parseFloat(row[priceIdx]?.replace(/[^0-9.]/g, '') || '0') : 0;
          const prevPrice = prevPriceIdx !== -1 ? parseFloat(row[prevPriceIdx]?.replace(/[^0-9.]/g, '') || '') : undefined;
          const desc = descIdx !== -1 ? row[descIdx]?.replace(/^"|"$/g, '').trim() : '';
          const category = catIdx !== -1 && row[catIdx] ? row[catIdx].replace(/^"|"$/g, '').trim() : 'General';
          const stock = stockIdx !== -1 ? parseInt(row[stockIdx]?.replace(/[^0-9]/g, '') || '0', 10) : 10;

          if (category && onAddCategory && !categories.includes(category)) {
            newCategories.add(category);
          }

          const prod: Product = {
            id: `prod_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            name,
            description: desc,
            price: isNaN(price) ? 0 : price,
            previousPrice: !isNaN(Number(prevPrice)) ? Number(prevPrice) : undefined,
            category: category || 'General',
            stockQuantity: isNaN(stock) ? 0 : stock,
            manageStock: stock > 0,
            isAvailable: true,
            hasStock: stock > 0,
            imageUrl: '',
            isFeatured: false,
            badges: [],
            variants: [],
          };

          newProds.push(prod);
        }

        // Validar límite de productos del plan antes de importar
        if (effectiveProductLimit !== null) {
          const remainingSlots = Math.max(0, effectiveProductLimit - products.length);
          if (remainingSlots <= 0) {
            setShowImportCatalogModal(false);
            setShowLimitModal(true);
            alert(`No es posible importar nuevos productos. Tu ${planDisplayName} permite hasta ${effectiveProductLimit} productos y ya cuentas con ${products.length} productos registrados. Mejora tu plan para ampliar tu catálogo.`);
            return;
          }
          if (newProds.length > remainingSlots) {
            alert(`El archivo contiene ${newProds.length} productos, pero tu plan dispone de ${remainingSlots} cupo(s) disponible(s) (máximo: ${effectiveProductLimit}). Solo se importarán los primeros ${remainingSlots} productos.`);
            newProds = newProds.slice(0, remainingSlots);
          }
        }

        // Register new categories in Supabase
        newCategories.forEach((cat) => {
          if (onAddCategory) onAddCategory(cat);
        });

        // Add products to state and sync to Supabase
        if (onUpdateProducts) {
          onUpdateProducts([...products, ...newProds]);
        } else {
          newProds.forEach((np) => onAddProduct(np));
        }

        setShowImportCatalogModal(false);
        setPriceNotification(`¡${newProds.length} productos importados y guardados en tu catálogo!`);
        setTimeout(() => setPriceNotification(null), 3500);
      } catch (err) {
        console.error('Error importando catálogo CSV:', err);
        alert('Error al leer el archivo CSV de catálogo.');
      }
    };
    reader.readAsText(file);
  };

  // 4. Dimensions CSV download & upload
  const handleDownloadDimensionsReference = () => {
    const headers = ['ID', 'Nombre', 'Peso_kg', 'Profundidad_cm', 'Alto_cm', 'Ancho_cm'];
    const rows = products.length > 0
      ? products.map((p) => [
          p.id,
          `"${(p.name || '').replace(/"/g, '""')}"`,
          p.weight || '',
          p.depth || '',
          p.height || '',
          p.width || ''
        ])
      : [
          ['prod_1', '"Producto Ejemplo"', '1.5', '20', '30', '15']
        ];
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `dimensiones_productos_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDimensionsFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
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
          const rowName = nameIdx !== -1 ? row[nameIdx]?.trim().replace(/^"|"$/g, '') : '';

          const pIdx = updated.findIndex((p) => 
            (rowId && p.id === rowId) || 
            (rowName && p.name.toLowerCase() === rowName.toLowerCase())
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
          onUpdateProducts(updated);
          setShowDimensionsModal(false);
          setPriceNotification(`¡Dimensiones de ${count} productos actualizadas en la base de datos!`);
          setTimeout(() => setPriceNotification(null), 3000);
        }
      } catch (err) {
        console.error('Error al procesar dimensiones CSV:', err);
        alert('Error al leer el archivo de dimensiones.');
      }
    };
    reader.readAsText(file);
  };

  // Download Catalog CSV Template Reference
  const handleDownloadCsvReference = () => {
    handleDownloadProductsPlanilla();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-6">
      
      {/* Floating Toast Notification */}
      {priceNotification && (
        <div className="fixed top-5 right-5 z-50 bg-[#10b981] text-white px-4 py-3 rounded-md shadow-2xl text-xs font-medium flex items-center gap-2.5 animate-fade-in border border-emerald-400/40 pointer-events-none">
          <div className="w-4 h-4 rounded-full border-2 border-white flex items-center justify-center shrink-0">
            <IoCheckmarkOutline className="w-3 h-3 stroke-[3]" />
          </div>
          <span className="font-bold text-xs">{priceNotification}</span>
        </div>
      )}

      {/* Action Toolbar matching screenshot 13/14 and image_7ef5ef76.png */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3 mb-6">
        
        {/* Left filters: Category dropdown & search input */}
        {/* Mobile Toolbar (matching image_4a8fc3ea.png) */}
        <div className="flex md:hidden items-center justify-between gap-1.5 w-full">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="px-1 py-1.5 bg-transparent border-none text-base font-semibold text-slate-800 outline-none cursor-pointer shrink-0 w-[108px] max-w-[108px] truncate"
            >
              <option value="Categorías">Categoría:</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <div className="flex items-center bg-transparent px-1 flex-1 min-w-0">
              <IoSearchOutline className="w-4 h-4 text-slate-400 mr-1.5 shrink-0" />
              <input
                type="text"
                placeholder="Buscar..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="text-base bg-transparent text-slate-800 outline-none w-full"
              />
            </div>
          </div>

          {/* Action Buttons on mobile matching image_dee2ad36.png */}
          <div className="flex items-start gap-1 shrink-0 relative">
            {/* Column 1: Carga de dimensiones (Grey square button) */}
            <button
              type="button"
              onClick={() => setShowDimensionsModal(true)}
              className="w-8 h-8 rounded-lg bg-[#edf2f6] border border-slate-200/80 hover:bg-[#e2e8f0] text-slate-800 flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
              title="Carga de dimensiones"
            >
              <SquarePenIcon className="w-4 h-4 text-slate-800" />
            </button>

            {/* Column 2: Editar (top) and Ordenar (bottom) */}
            <div className={`flex flex-col gap-1 relative ${isEditMenuOpen ? 'z-50' : 'z-20'}`}>
              <button
                type="button"
                onClick={() => setIsEditMenuOpen(!isEditMenuOpen)}
                className={`w-8 h-8 rounded-lg border-[1.5px] border-[#2e5b4f] bg-white text-[#1b4d3e] hover:bg-emerald-50/50 flex items-center justify-center cursor-pointer transition-colors ${
                  isEditMenuOpen ? 'ring-2 ring-[#2e5b4f]/30' : ''
                }`}
                title="Editar"
              >
                <SquarePenIcon className="w-4 h-4 text-[#1b4d3e]" />
              </button>

              {/* Mobile Dropdown menu */}
              {isEditMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-lg shadow-2xl z-50 py-1.5 text-base animate-scale-in">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditMenuOpen(false);
                      setShowPriceModal(true);
                    }}
                    className="w-full text-left px-3.5 py-2.5 text-slate-700 font-medium hover:bg-slate-50 cursor-pointer text-base"
                  >
                    Editar precios
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenStockModal}
                    className="w-full text-left px-3.5 py-2.5 text-slate-700 font-medium hover:bg-slate-50 cursor-pointer text-base"
                  >
                    Editar stocks
                  </button>
                </div>
              )}

              {/* Sort button: Ordenar alfabéticamente */}
              <button
                type="button"
                onClick={handleSortAlphabetically}
                className="w-8 h-8 rounded-lg border-[1.5px] border-[#2e5b4f] bg-white text-[#1b4d3e] hover:bg-emerald-50/50 flex items-center justify-center cursor-pointer transition-colors"
                title="Ordenar alfabéticamente"
              >
                <SortDescendingIcon className="w-4 h-4 text-[#1b4d3e]" />
              </button>
            </div>

            {/* Column 3: Carga inicial (top) and Agregar (+) (bottom) */}
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => setShowImportCatalogModal(true)}
                className="w-8 h-8 rounded-lg border-[1.5px] border-[#2e5b4f] bg-white text-[#1b4d3e] hover:bg-emerald-50/50 flex items-center justify-center cursor-pointer transition-colors"
                title="Carga inicial"
              >
                <TrayUploadIcon className="w-4 h-4 text-[#1b4d3e]" />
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
                className={`w-8 h-8 rounded-lg ${
                  isLimitReached ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#1b4d3e] hover:bg-[#153e32]'
                } text-white flex items-center justify-center cursor-pointer shadow-xs transition-colors`}
                title={isLimitReached ? "Límite de productos alcanzado" : "Agregar producto"}
              >
                <BoldPlusIcon className="w-4 h-4 text-white" />
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Left Filters (borderless inline look matching reference) */}
        <div className="hidden md:flex items-center gap-3 pt-1.5 flex-1 min-w-[200px] max-w-sm">
          <select
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            className="px-1 py-1 bg-transparent border-none text-[15px]! font-semibold text-slate-800 outline-none cursor-pointer shrink-0"
          >
            <option value="Categorías">Categorías</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <span className="h-5 w-px bg-slate-200 shrink-0" />

          <div className="flex items-center bg-transparent px-1 py-1 flex-1 min-w-0">
            <IoSearchOutline className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              placeholder="Buscar..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-[15px]! bg-transparent text-slate-800 placeholder-slate-400 outline-none w-full"
            />
          </div>
        </div>

        {/* Desktop Right Utility Buttons: 2 right-aligned rows */}
        <div className="hidden md:flex flex-col items-end gap-2 shrink-0">
          {/* Row 1: Carga de dimensiones, Carga inicial, Editar, Editar por planilla */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Carga de dimensiones */}
            <button
              type="button"
              onClick={() => setShowDimensionsModal(true)}
              title="Carga de dimensiones"
              className="no-text-btn flex items-center gap-1.5 px-3 py-1.5 bg-[#edf2f6] hover:bg-[#e2e8f0] text-slate-900 text-[13px]! lg:text-[14px]! font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <SquarePenIcon className="w-4 h-4 text-slate-900 shrink-0" />
              <span>Carga de dimensiones</span>
            </button>

            {/* Carga inicial */}
            <button
              type="button"
              onClick={() => setShowImportCatalogModal(true)}
              title="Carga inicial"
              className="no-text-btn flex items-center gap-1.5 px-3 py-1.5 bg-[#edf2f6] hover:bg-[#e2e8f0] text-slate-900 text-[13px]! lg:text-[14px]! font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <TrayUploadIcon className="w-4 h-4 text-slate-900 shrink-0" />
              <span>Carga inicial</span>
            </button>

            {/* Editar dropdown menu */}
            <div className={`relative ${isEditMenuOpen ? 'z-50' : 'z-20'}`}>
              <button
                type="button"
                onClick={() => setIsEditMenuOpen(!isEditMenuOpen)}
                className="no-text-btn flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-emerald-50/40 border border-[#2e5b4f] text-[#1b4d3e] text-[13px]! lg:text-[14px]! font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <SquarePenIcon className="w-4 h-4 text-[#1b4d3e] shrink-0" />
                <span>Editar</span>
              </button>

              {isEditMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-2xl z-50 py-1.5 animate-scale-in">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditMenuOpen(false);
                      setShowPriceModal(true);
                    }}
                    className="no-text-btn w-full text-left px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-[14px]!"
                  >
                    Editar precios
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenStockModal}
                    className="no-text-btn w-full text-left px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-[14px]!"
                  >
                    Editar stocks
                  </button>
                </div>
              )}
            </div>

            {/* Editar por planilla */}
            <button
              type="button"
              onClick={() => setShowPlanillaModal(true)}
              title="Editar por planilla"
              className="no-text-btn flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-emerald-50/40 border border-[#2e5b4f] text-[#1b4d3e] text-[13px]! lg:text-[14px]! font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <TrayUploadIcon className="w-4 h-4 text-[#1b4d3e] shrink-0" />
              <span>Editar por planilla</span>
            </button>
          </div>

          {/* Row 2: Ordenar alfabéticamente, + Agregar */}
          <div className="flex items-center justify-end gap-2">
            {/* Ordenar alfabéticamente */}
            <button
              type="button"
              onClick={handleSortAlphabetically}
              title="Ordenar alfabéticamente"
              className="no-text-btn flex items-center gap-1.5 px-3.5 py-1.5 bg-white hover:bg-emerald-50/40 border border-[#2e5b4f] text-[#1b4d3e] text-[13px]! lg:text-[14px]! font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <SortDescendingIcon className="w-4 h-4 text-[#1b4d3e] shrink-0" />
              <span>Ordenar alfabéticamente</span>
            </button>

            {/* + Agregar */}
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
              className={`no-text-btn flex items-center gap-1.5 px-4 py-1.5 ${
                isLimitReached ? 'bg-amber-700 hover:bg-amber-800' : 'bg-[#1b4d3e] hover:bg-[#153e32]'
              } text-white text-[13px]! lg:text-[14px]! font-bold rounded-lg transition-colors shadow-xs cursor-pointer whitespace-nowrap`}
              title={isLimitReached ? "Límite de productos alcanzado" : "Agregar producto"}
            >
              <BoldPlusIcon className="w-4 h-4 text-white shrink-0" />
              <span>Agregar</span>
            </button>
          </div>
        </div>
      </div>


      {/* Main product list or Empty State */}
      {products.length === 0 ? (
        <div className="max-w-xl mx-auto my-16 bg-[#eff7f3] border border-[#d6ebe0] rounded-2xl p-8 flex items-center justify-center gap-6 text-center sm:text-left">
          <div className="w-20 h-20 bg-white border border-slate-300 rounded-xl flex items-center justify-center shrink-0 shadow-xs">
            <IoCubeOutline className="w-10 h-10 text-slate-500" />
          </div>
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              Publica tu primer producto
            </h3>
            <p className="text-xs text-slate-600">
              para comenzar a recibir pedidos.
            </p>
            <button
              onClick={() => {
                if (isLimitReached) {
                  setShowLimitModal(true);
                } else {
                  setEditingProduct(null);
                  setDuplicatingProduct(null);
                  setIsDrawerOpen(true);
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#1b4d3e] text-white text-xs font-bold rounded-lg hover:bg-[#164034] transition-colors cursor-pointer"
            >
              <IoAddOutline className="w-3.5 h-3.5" />
              <span>Agregar producto</span>
            </button>
          </div>
        </div>
      ) : (
        /* Category accordion and product row matching screenshot 13/14 and mobile screenshot image_e4bbf590.png */
        <div className="space-y-4">
          {categories
            .filter((c) => selectedCategoryFilter === 'Categorías' || c.toLowerCase().trim() === selectedCategoryFilter.toLowerCase().trim())
            .map((cat) => {
              const catProducts = products.filter(
                (p) => 
                  (((p.category || 'General').trim().toLowerCase() === cat.toLowerCase().trim()) || p.category === cat) && 
                  (p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                   (p.description && p.description.toLowerCase().includes(searchTerm.toLowerCase())))
              );
              const isExpanded = expandedCategories[cat] !== false;

              return (
                <div key={cat} className="space-y-2">
                  {/* Category Header Row matching image_0ef1d753.png */}
                  <div className="flex items-center justify-between py-2 px-1 text-base sm:text-lg font-bold text-slate-800">
                    <div className="flex items-center gap-2">
                      <IoReorderTwoOutline className="w-4 h-4 text-slate-400 cursor-grab" />
                      <button
                        onClick={() => toggleCategory(cat)}
                        className="flex items-center gap-1.5 hover:text-slate-900 cursor-pointer"
                      >
                        <span>{cat}</span>
                        <span className="text-sm text-slate-500 font-semibold">({catProducts.length})</span>
                        {isExpanded ? (
                          <IoChevronUpOutline className="w-4 h-4 text-slate-500 ml-1" />
                        ) : (
                          <IoChevronDownOutline className="w-4 h-4 text-slate-500 ml-1" />
                        )}
                      </button>

                      {/* Edit category name icon */}
                      <button 
                        onClick={() => {
                          setRenameCategoryTarget(cat);
                          setNewCategoryName(cat);
                        }}
                        className="text-slate-400 hover:text-slate-700 ml-1 cursor-pointer p-1"
                        title="Cambiar nombre de categoría"
                      >
                        <SquarePenIcon className="w-3.5 h-3.5" />
                      </button>

                      {/* Link icon */}
                      <button 
                        onClick={() => handleCopyCategoryLink(cat)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer p-1 transition-colors"
                        title="Copiar link de categoría"
                      >
                        {copiedId === `cat-${cat}` ? <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-600" /> : <IoLinkOutline className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Product Children */}
                  {isExpanded && (
                    <div className="space-y-2 pl-2 sm:pl-6">
                      {catProducts.map((prod) => {
                        const isArchived = Boolean(prod.isArchived);
                        return (
                          <div
                            key={prod.id}
                            className={`rounded-xl p-3 flex items-center justify-between transition-colors shadow-2xs ${
                              isArchived
                                ? 'bg-amber-50/40 border border-amber-200/80 border-dashed hover:border-amber-300'
                                : 'bg-white border border-slate-200/80 hover:border-slate-300'
                            }`}
                          >
                            <div 
                              className="flex items-center gap-3 cursor-pointer flex-1"
                              onClick={() => {
                                if (isArchived) {
                                  setLockedArchivedProduct(prod);
                                  return;
                                }
                                setDuplicatingProduct(null);
                                setEditingProduct(prod);
                                setIsDrawerOpen(true);
                              }}
                            >
                              <IoReorderTwoOutline className="w-3.5 h-3.5 text-slate-300 cursor-grab" onClick={(e) => e.stopPropagation()} />
                              <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden relative">
                                {(prod.images?.[0] || prod.imageUrl) ? (
                                  <img src={prod.images?.[0] || prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                                ) : (
                                  <IoCubeOutline className="w-5 h-5 text-slate-400" />
                                )}
                                {isArchived && (
                                  <div className="absolute inset-0 bg-black/35 flex items-center justify-center text-amber-300" title="Archivado">
                                    <IoLockClosedOutline className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={`text-base font-medium transition-colors ${
                                    isArchived ? 'text-slate-600' : 'text-slate-800 hover:text-emerald-800'
                                  }`}>
                                    {prod.name}
                                  </span>
                                  {isArchived && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (onOpenPlanModal) onOpenPlanModal();
                                        else setLockedArchivedProduct(prod);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 shadow-2xs cursor-pointer transition-colors"
                                      title="Mejorar plan para desbloquear producto"
                                    >
                                      <IoLockClosedOutline className="w-3 h-3 text-amber-700" />
                                      Mejorar Plan
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 sm:gap-6">
                              <span className={`hidden sm:inline text-base font-bold ${
                                isArchived ? 'text-slate-400 line-through' : 'text-slate-800'
                              }`}>
                                S/ {prod.price.toFixed(2)}
                              </span>

                              <div className="flex items-center gap-1.5 text-slate-400">
                                <button 
                                  onClick={() => handleCopyProductLink(prod.id)}
                                  className="hover:text-slate-700 p-1 cursor-pointer transition-colors"
                                  title="Copiar link del producto"
                                >
                                  {copiedId === prod.id ? (
                                    <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" />
                                  ) : (
                                    <IoLinkOutline className="w-4 h-4" />
                                  )}
                                </button>
                                <button 
                                  onClick={() => {
                                    if (isArchived) {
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
                                  }}
                                  className={`p-1 cursor-pointer ${
                                    isArchived ? 'text-slate-300 hover:text-amber-700' : 'hover:text-slate-700'
                                  }`}
                                  title={isArchived ? "Producto archivado: mejora tu plan para duplicar" : "Duplicar producto"}
                                >
                                  <IoCopyOutline className="w-4 h-4" />
                                </button>
                                <button 
                                  onClick={() => {
                                    if (isArchived) {
                                      setLockedArchivedProduct(prod);
                                      return;
                                    }
                                    setProductToDelete(prod);
                                  }}
                                  className={`p-1 cursor-pointer ${
                                    isArchived ? 'text-slate-300 hover:text-amber-700' : 'hover:text-red-600'
                                  }`}
                                  title={isArchived ? "Producto archivado: no se puede eliminar sin un plan activo" : "Eliminar producto"}
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* ========================================================
          MODAL 1: ACTUALIZACIÓN MASIVA DE PRECIOS (image_4fba3206.png)
          ======================================================== */}
      {showPriceModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-100 relative space-y-3.5 sm:space-y-4 animate-scale-in max-h-[90vh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[18px]! sm:text-[22px]! font-bold text-slate-900 leading-snug">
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
              <label className="text-[13px]! sm:text-sm! font-bold text-slate-800 block">
                ¿Qué vas a hacer? <span className="text-emerald-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriceAction('aumentar')}
                  className={`no-text-btn py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-[13px]! sm:text-sm! flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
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
                  className={`no-text-btn py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-[13px]! sm:text-sm! flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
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
              <label className="text-[13px]! sm:text-sm! font-bold text-slate-800 block">
                ¿A cuántos productos? <span className="text-emerald-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriceTarget('todos')}
                  className={`no-text-btn py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-[13px]! sm:text-sm! flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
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
                  className={`no-text-btn py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-medium text-[13px]! sm:text-sm! flex items-center gap-2 cursor-pointer leading-tight transition-colors ${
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
                <label className="text-[13px]! sm:text-sm! font-bold text-slate-800 block">
                  Seleccioná una categoría <span className="text-emerald-600">*</span>
                </label>
                <select
                  value={priceSelectedCat}
                  onChange={(e) => setPriceSelectedCat(e.target.value)}
                  className="w-full px-3 sm:px-3.5 py-2 sm:py-2.5 bg-[#edf2f7] rounded-xl text-[14px]! sm:text-[15px]! text-slate-800 outline-none cursor-pointer"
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
              <label className="text-[13px]! sm:text-sm! font-bold text-slate-800 block">
                {priceUnit === 'S/' ? 'Ingresá el monto' : 'Ingresá el porcentaje'} <span className="text-emerald-600">*</span>
              </label>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                <input
                  type="number"
                  placeholder={priceUnit === 'S/' ? (priceAction === 'aumentar' ? 'S/ de aumento' : 'S/ de descuento') : (priceAction === 'aumentar' ? '% de aumento' : '% de descuento')}
                  value={priceAmount}
                  onChange={(e) => setPriceAmount(e.target.value)}
                  className="min-w-0 w-full flex-1 px-3 sm:px-3.5 py-2.5 sm:py-3 bg-transparent text-[14px]! sm:text-[15px]! text-slate-900 outline-none"
                />
                <div className="flex border-l border-slate-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPriceUnit('S/')}
                    className={`no-text-btn px-3.5 sm:px-4 py-2.5 sm:py-3 font-bold text-[15px]! sm:text-base! cursor-pointer transition-colors ${priceUnit === 'S/' ? 'bg-[#1b4d3e] text-white' : 'bg-white text-slate-700'}`}
                  >
                    S/
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriceUnit('%')}
                    className={`no-text-btn px-3.5 sm:px-4 py-2.5 sm:py-3 font-bold text-[15px]! sm:text-base! cursor-pointer transition-colors ${priceUnit === '%' ? 'bg-[#1b4d3e] text-white' : 'bg-white text-slate-700'}`}
                  >
                    %
                  </button>
                </div>
              </div>
            </div>

            {/* Aplicar a */}
            <div className="space-y-2 pt-0.5">
              <span className="font-bold text-slate-800 block text-[13px]! sm:text-sm!">
                Aplicar a: <span className="text-emerald-600">*</span>
              </span>
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 text-[13px]! sm:text-sm! pb-2 border-b border-slate-100">
                <input
                  type="checkbox"
                  checked={applyBasePrice}
                  onChange={(e) => setApplyBasePrice(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1b4d3e] focus:ring-[#1b4d3e] shrink-0"
                />
                <span>Precio base del producto</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 text-[13px]! sm:text-sm! pt-0.5">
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
              className="no-text-btn w-full py-2.5 sm:py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm! sm:text-base! rounded-xl shadow-md cursor-pointer transition-transform active:scale-95 disabled:opacity-80 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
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
        </div>
      )}

      {/* ========================================================
          MODAL 2: ACTUALIZACIÓN MASIVA DE DIMENSIONES (image_615112c4.png)
          ======================================================== */}
      {showDimensionsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-100 relative space-y-3 sm:space-y-4 animate-scale-in max-h-[90vh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[18px]! sm:text-[22px]! font-bold text-slate-900 leading-snug">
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
              <label className="text-[13px]! sm:text-sm! font-bold text-slate-800 block">¿A cuántos productos?</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDimTarget('todos')}
                  className={`no-text-btn py-2 px-2.5 sm:px-3 rounded-xl font-medium text-[12px]! sm:text-sm! flex items-center gap-1.5 sm:gap-2 cursor-pointer leading-tight ${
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
                  className={`no-text-btn py-2 px-2.5 sm:px-3 rounded-xl font-medium text-[12px]! sm:text-sm! flex items-center gap-1.5 sm:gap-2 cursor-pointer leading-tight ${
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
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-xl text-[14px]! sm:text-[15px]! text-slate-800 outline-none cursor-pointer"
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
                <label className="text-[13px]! sm:text-sm! font-bold text-slate-800 block">
                  Peso <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massWeight}
                    onChange={(e) => setMassWeight(e.target.value)}
                    placeholder="0,500"
                    className="min-w-0 w-full flex-1 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-transparent text-[15px]! sm:text-base! text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-2.5 sm:px-3 py-1.5 sm:py-2 font-bold text-[12px]! sm:text-[13px]! flex items-center justify-center shrink-0">
                    Kg.
                  </span>
                </div>
                <span className="text-[11px]! sm:text-[12px]! text-slate-400 block">Ej: 0,500 Kg</span>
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
                <label className="text-[12px]! sm:text-sm! font-bold text-slate-800 block truncate">
                  Profundidad <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massDepth}
                    onChange={(e) => setMassDepth(e.target.value)}
                    placeholder="10"
                    className="min-w-0 w-full flex-1 px-2 py-1.5 sm:py-2 bg-transparent text-[14px]! sm:text-base! text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-[11px]! sm:text-[13px]! flex items-center justify-center shrink-0">
                    Cm.
                  </span>
                </div>
                <span className="text-[11px]! sm:text-[12px]! text-slate-400 block truncate">Ej: 10 cm</span>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-[12px]! sm:text-sm! font-bold text-slate-800 block truncate">
                  Altura <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massHeight}
                    onChange={(e) => setMassHeight(e.target.value)}
                    placeholder="30"
                    className="min-w-0 w-full flex-1 px-2 py-1.5 sm:py-2 bg-transparent text-[14px]! sm:text-base! text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-[11px]! sm:text-[13px]! flex items-center justify-center shrink-0">
                    Cm.
                  </span>
                </div>
                <span className="text-[11px]! sm:text-[12px]! text-slate-400 block truncate">Ej: 30 cm</span>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-[12px]! sm:text-sm! font-bold text-slate-800 block truncate">
                  Ancho <span className="text-emerald-600">*</span>
                </label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-[#edf2f7] min-w-0">
                  <input
                    type="text"
                    value={massWidth}
                    onChange={(e) => setMassWidth(e.target.value)}
                    placeholder="20"
                    className="min-w-0 w-full flex-1 px-2 py-1.5 sm:py-2 bg-transparent text-[14px]! sm:text-base! text-slate-900 outline-none"
                  />
                  <span className="bg-[#1e5144] text-white px-1.5 sm:px-2 py-1.5 sm:py-2 font-bold text-[11px]! sm:text-[13px]! flex items-center justify-center shrink-0">
                    Cm.
                  </span>
                </div>
                <span className="text-[11px]! sm:text-[12px]! text-slate-400 block truncate">Ej: 20 cm</span>
              </div>
            </div>

            {/* Accordion: Importar desde archivo csv matching image_ad3c1d17.png */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCsvAccordion(!showCsvAccordion)}
                className="no-text-btn w-full p-2.5 sm:p-3 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-900 font-bold text-[13px]! sm:text-sm! flex items-center justify-between cursor-pointer"
              >
                <span>Importar desde archivo csv.</span>
                <IoChevronDownOutline className={`w-4 h-4 text-emerald-800 transition-transform ${showCsvAccordion ? 'rotate-180' : ''}`} />
              </button>

              {showCsvAccordion && (
                <div className="p-3 sm:p-4 bg-white space-y-3 animate-fade-in border-t border-slate-100">
                  <p className="text-slate-600 leading-relaxed text-[13px]! sm:text-sm!">
                    Agrega peso y dimensiones masivamente descargando y completando{' '}
                    <button type="button" onClick={handleDownloadDimensionsReference} className="no-text-btn text-emerald-700 font-bold underline cursor-pointer text-[13px]! sm:text-sm!">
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
                    <p className="text-slate-600 font-medium text-[12px]! sm:text-[13px]!">
                      Arrastra tu listado en formato .csv o{' '}
                      <span className="text-emerald-700 font-bold underline">Seleccionala desde tu computadora</span>
                    </p>
                  </div>
                </div>
              )}
            </div>

            <p className="text-[12px]! sm:text-[13px]! text-slate-500 leading-snug">
              Ten en cuenta que esta funcionalidad esta sujeta a que los productos no excedan el peso y dimensiones máximas permitidas por la empresa de envío, si te excedes del limite no se podrá realizar el mismo.
            </p>

            <button
              type="button"
              onClick={handleSaveMassDimensions}
              disabled={isSavingMassDimensions}
              className="no-text-btn w-full py-2.5 sm:py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm! sm:text-base! rounded-xl shadow-md cursor-pointer transition-transform active:scale-95 disabled:opacity-80 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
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
        </div>
      )}

      {/* ========================================================
          MODAL 3: ACTUALIZACIÓN MASIVA DE STOCK (image_f042a759.png)
          ======================================================== */}
      {showStockModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-100 relative space-y-3 sm:space-y-4 animate-scale-in max-h-[90vh] flex flex-col overflow-hidden">
            {/* Header matching image_423ee134.png */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <h3 className="text-[18px]! sm:text-[21px]! font-bold text-slate-900 tracking-tight leading-snug">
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
                className="w-full pl-9 pr-3 py-2 text-[14px]! sm:text-sm! border border-slate-200 rounded-lg outline-none text-slate-800 placeholder-slate-400 focus:border-emerald-600 transition-colors"
              />
            </div>

            {/* Products count */}
            <div className="text-[12px]! sm:text-[13px]! text-slate-500 font-medium shrink-0">
              {filteredStockProducts.length} {filteredStockProducts.length === 1 ? 'producto' : 'productos'}
            </div>

            {/* Products list scrollable area */}
            <div className="space-y-2.5 sm:space-y-3 overflow-y-auto pr-1 flex-1">
              {filteredStockProducts.length === 0 ? (
                <div className="text-center py-8 text-[13px]! sm:text-sm! text-slate-400">
                  No se encontraron productos coincidentes.
                </div>
              ) : (
                filteredStockProducts.map((prod) => {
                  const item = stockEditItems[prod.id] || {
                    productType: prod.productType || (prod.isAvailable ? 'Disponible:' : 'Sin stock:'),
                    manageStock: prod.manageStock ?? false,
                    stockQuantity: prod.stockQuantity ?? 0,
                  };

                  return (
                    <div
                      key={prod.id}
                      className="border border-slate-200 rounded-lg p-3.5 sm:p-4 bg-white space-y-2.5 sm:space-y-3 shadow-2xs"
                    >
                      {/* Product Name bold */}
                      <div className="font-bold text-[14px]! sm:text-[15px]! text-slate-900">
                        {prod.name}
                      </div>

                      {/* Tipo de producto */}
                      <div className="space-y-1">
                        <label className="block text-[12px]! sm:text-[13px]! text-slate-600 font-medium">
                          Tipo de producto:
                        </label>
                        <div className="relative w-52 max-w-full sm:w-56">
                          <select
                            value={item.productType}
                            onChange={(e) =>
                              handleUpdateStockItem(prod.id, { productType: e.target.value })
                            }
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 sm:py-2 text-[13px]! sm:text-sm! text-slate-800 appearance-none outline-none focus:border-emerald-600 cursor-pointer pr-8"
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

                      {/* Gestionar stock toggle */}
                      <div className="flex items-center justify-start gap-3 pt-0.5">
                        <div className="flex items-center gap-1.5 text-[13px]! sm:text-sm! text-slate-700">
                          <span>Gestionar stock</span>
                          <IoHelpCircleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateStockItem(prod.id, { manageStock: !item.manageStock })
                          }
                          className={`no-text-btn w-11 h-6 flex items-center rounded-full p-0.5 cursor-pointer transition-colors shrink-0 ${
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

                      {/* Stock actual number input with steppers */}
                      <div className="flex items-center justify-start gap-3 pt-0.5">
                        <span className="text-[13px]! sm:text-sm! text-slate-700 font-medium">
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
                          className="w-24 px-2.5 py-1.5 text-[14px]! sm:text-sm! border border-slate-200 rounded-lg text-center text-slate-800 outline-none focus:border-emerald-600"
                        />
                      </div>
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
                className="no-text-btn px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-[13px]! sm:text-sm! font-semibold text-slate-700 rounded-lg cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveStockChanges}
                disabled={isSavingMassStock}
                className="no-text-btn inline-flex items-center justify-center gap-2 px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white text-[13px]! sm:text-sm! font-bold rounded-lg cursor-pointer shadow-xs transition-colors disabled:opacity-80 disabled:cursor-not-allowed"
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
        </div>
      )}

      {/* ========================================================
          MODAL 3: ACTUALIZACIÓN MASIVA POR PLANILLA (image_2b24d02a.png)
          ======================================================== */}
      {showPlanillaModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 relative space-y-5 animate-scale-in">
            <button
              onClick={() => {
                setShowPlanillaModal(false);
                setSelectedPlanillaFileName(null);
                setPendingPlanillaProducts(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-slate-900">
              Actualización masiva por planilla
            </h3>

            <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <span className="font-bold text-slate-900 block mb-1">Instrucciones:</span>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Descargue la plantilla Excel/CSV con todos sus productos cada vez que vaya a realizar un cambio.</span>
              </div>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Modifique las celdas: Precio, Precio anterior, Stock, Gestionar stock y Disponibilidad.</span>
              </div>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Para Gestionar stock use &quot;Sí&quot; o &quot;No&quot;. Para Disponibilidad use &quot;Disponible&quot; o &quot;No disponible&quot;.</span>
              </div>
              <div className="flex items-start gap-2">
                <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Guarde el archivo y súbalo nuevamente a continuación.</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadProductsPlanilla}
              className="px-4 py-2.5 bg-[#2563eb] hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer flex items-center gap-2"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>Descargar plantilla con productos ({products.length})</span>
            </button>

            <div className="border-t border-slate-200/80 pt-4 flex items-center gap-3">
              <input
                type="file"
                ref={planillaFileInputRef}
                accept=".csv"
                className="hidden"
                onChange={handlePlanillaFileSelect}
              />
              <button
                type="button"
                onClick={() => planillaFileInputRef.current?.click()}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl cursor-pointer flex items-center gap-2"
              >
                <IoCloudUploadOutline className="w-4 h-4" />
                <span>Seleccionar archivo CSV</span>
              </button>
              {selectedPlanillaFileName && (
                <span className="text-xs font-semibold text-emerald-700 truncate max-w-[200px]">
                  ✓ {selectedPlanillaFileName}
                </span>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowPlanillaModal(false);
                  setSelectedPlanillaFileName(null);
                  setPendingPlanillaProducts(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPlanillaChanges}
                disabled={!pendingPlanillaProducts}
                className="px-5 py-2 rounded-xl bg-[#1b4d3e] text-white text-xs font-bold hover:bg-[#164034] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Confirmar cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 4: IMPORTAR CATÁLOGO (image_970ebc8c.png)
          ======================================================== */}
      {showImportCatalogModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
            <button
              onClick={() => setShowImportCatalogModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-bold text-slate-900">
              Importar catálogo
            </h3>

            <input
              type="file"
              ref={catalogFileInputRef}
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportCatalogFile(f);
              }}
            />

            <div 
              onClick={() => catalogFileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const f = e.dataTransfer.files?.[0];
                if (f) handleImportCatalogFile(f);
              }}
              className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center bg-[#f8fafc] hover:bg-slate-100 cursor-pointer transition-colors space-y-2"
            >
              <IoCloudUploadOutline className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-600 font-medium">
                Arrastrá tu archivo CSV o{' '}
                <span className="text-emerald-700 font-bold underline">Seleccionalo desde tu computadora</span>
              </p>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              El archivo .CSV tiene que tener un formato particular. Si no sabés cual es{' '}
              <button
                type="button"
                onClick={handleDownloadProductsPlanilla}
                className="inline-flex items-center gap-1 text-emerald-700 font-bold underline cursor-pointer"
              >
                <IoDownloadOutline className="w-3.5 h-3.5" />
                <span>bajá este archivo</span>
              </button>{' '}
              para usarlo como referencia.
            </p>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 5: CAMBIAR NOMBRE DE CATEGORÍA (image_0ef1d753.png)
          ======================================================== */}
      {renameCategoryTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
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
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500"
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
        </div>
      )}

      {/* ========================================================
          MODAL: CONFIRMAR ELIMINACIÓN DE PRODUCTO (image (3).png)
          ======================================================== */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4">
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
        </div>
      )}

      {/* Modal de Límite de Productos Alcanzado */}
      {showLimitModal && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-5 animate-scale-in">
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
        </div>
      )}

      {/* Modal: Producto archivado bloqueado */}
      {lockedArchivedProduct && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-in">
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
        </div>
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
          } else {
            await onAddProduct(savedProduct);
          }
          setEditingProduct(null);
          setDuplicatingProduct(null);
          setIsDrawerOpen(false);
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
