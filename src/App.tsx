import React, { useState, useEffect } from 'react';
import { 
  AppScreen, 
  MainTab, 
  StoreSettings, 
  Product,
  BalanceTransaction
} from './types';
import { 
  initialProducts,
  initialTransactions,
  getStoreDataBySlug
} from './mockData';
import { 
  loadStoreData, 
  syncStoreSettingsToSupabase, 
  syncProductToSupabase, 
  deleteProductFromSupabase,
  syncCategoryRenameToSupabase,
  addCategoryToSupabase,
  deleteCategoryFromSupabase,
  addBalanceTransactionToSupabase,
  updateOrderStatusInSupabase,
  deleteOrderFromSupabase
} from './services/storeService';
import { Header } from './components/Header';
import { BalanceModal } from './components/BalanceModal';
import { HomeView } from './views/HomeView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PromoteView } from './views/PromoteView';
import { LoginView } from './views/LoginView';

export default function App() {
  const getSlugFromPath = (): string | null => {
    if (typeof window === 'undefined') return null;
    const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '');
    if (!cleanPath || cleanPath === 'login') return null;
    return cleanPath.split('/')[0];
  };

  const initialSlug = getSlugFromPath();
  const [screen, setScreen] = useState<AppScreen>(() => (initialSlug ? 'dashboard' : 'login'));
  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    if (typeof window !== 'undefined') {
      const savedTab = localStorage.getItem('lidini_active_tab') as MainTab;
      const validTabs: MainTab[] = ['inicio', 'productos', 'reportes', 'configuracion', 'promocionar'];
      if (savedTab && validTabs.includes(savedTab)) return savedTab;
    }
    return 'inicio';
  });
  const [settings, setSettings] = useState<StoreSettings>(() => {
    const slug = getSlugFromPath() || 'demon1';
    return getStoreDataBySlug(slug) || getStoreDataBySlug('demon1')!;
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [settingsSubTab, setSettingsSubTab] = useState<any>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('lidini_settings_subtab') || 'informacion-general';
    }
    return 'informacion-general';
  });
  const [balance, setBalance] = useState<number>(0);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);

  // Carga reactiva y verificación estricta de existencia en base de datos
  const loadDataForSlug = async (slug: string) => {
    let targetSlug = slug.toLowerCase().trim();
    if (typeof window !== 'undefined') {
      const alias = localStorage.getItem('lidini_alias_' + targetSlug);
      if (alias) {
        targetSlug = alias;
        window.history.replaceState(null, '', `/${alias}`);
      }
    }

    const data = await loadStoreData(targetSlug);
    if (!data) {
      // La tienda no existe en la base de datos: redirigir inmediatamente a la raíz / y abrir Login
      window.history.replaceState(null, '', '/');
      setScreen('login');
      return;
    }

    setSettings(data.settings);
    setProducts(data.products || []);
    setCategories(data.categories || []);
    setBalance(data.balance || 0);
    setTransactions(data.transactions || []);
    setOrders(data.orders || []);
    setScreen('dashboard');
  };

  useEffect(() => {
    if (initialSlug) {
      loadDataForSlug(initialSlug);
    } else {
      setScreen('login');
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const slug = getSlugFromPath();
      if (slug) {
        loadDataForSlug(slug);
      } else {
        setScreen('login');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleLoginSuccess = (slug: string) => {
    const targetSlug = slug.toLowerCase().trim() || 'demon1';
    loadDataForSlug(targetSlug);
    window.history.pushState(null, '', `/${targetSlug}`);
  };

  const handleLogout = () => {
    setProducts([]);
    setCategories([]);
    setTransactions([]);
    setOrders([]);
    setBalance(0);
    setScreen('login');
    window.history.pushState(null, '', '/');
  };

  const handleAddTransaction = (tx: BalanceTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
    addBalanceTransactionToSupabase(tx, settings.username);
  };

  const handleDeductBalance = (amount: number) => {
    setBalance((prev) => {
      const nextBal = Math.max(0, +(prev - amount).toFixed(2));
      syncStoreSettingsToSupabase(settings.username, { balance: nextBal });
      return nextBal;
    });
  };

  const handleAddBalance = (amount: number) => {
    setBalance((prev) => {
      const nextBal = +(prev + amount).toFixed(2);
      syncStoreSettingsToSupabase(settings.username, { balance: nextBal });
      return nextBal;
    });
  };

  const pendingRechargesCount = transactions.filter((t) => t.status === 'pendiente_verificacion').length;

  const handleUpdateSettings = async (
    newSettings: Partial<StoreSettings>
  ): Promise<{ success: boolean; error?: string; newUsername?: string }> => {
    const res = await syncStoreSettingsToSupabase(settings.username, newSettings);
    if (!res.success) {
      return res;
    }
    const finalUsername = res.newUsername || newSettings.username || settings.username;
    setSettings((prev) => ({ ...prev, ...newSettings, username: finalUsername }));
    if (finalUsername !== settings.username) {
      window.history.replaceState(null, '', `/${finalUsername}`);
    }
    return res;
  };

  const handleAddProduct = (newProd: Product) => {
    setProducts((prev) => [newProd, ...prev]);
    if (newProd.category && !categories.includes(newProd.category)) {
      setCategories((prev) => [...prev, newProd.category]);
    }
    syncProductToSupabase(newProd, settings.username);
  };

  const handleUpdateProducts = (updatedProducts: Product[]) => {
    setProducts(updatedProducts);
    updatedProducts.forEach((p) => {
      syncProductToSupabase(p, settings.username);
    });
  };

  const handleRenameCategory = (oldName: string, newName: string) => {
    setCategories((prev) => prev.map((c) => (c === oldName ? newName : c)));
    syncCategoryRenameToSupabase(oldName, newName, settings.username);
  };

  const handleAddCategory = (catName: string) => {
    const clean = catName.trim();
    if (!clean || categories.includes(clean)) return;
    setCategories((prev) => [...prev, clean]);
    addCategoryToSupabase(clean, settings.username);
  };

  const handleDeleteCategory = (catName: string) => {
    setCategories((prev) => prev.filter((c) => c !== catName));
    setProducts((prev) =>
      prev.map((p) => (p.category === catName ? { ...p, category: 'General' } : p))
    );
    deleteCategoryFromSupabase(catName, settings.username);
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
    deleteProductFromSupabase(id);
  };

  const handleTabChange = (tab: MainTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      localStorage.setItem('lidini_active_tab', tab);
    }
  };

  const handleNavigateToTab = (tab: MainTab, subtab?: string) => {
    handleTabChange(tab);
    if (tab === 'configuracion' && subtab) {
      setSettingsSubTab(subtab);
      if (typeof window !== 'undefined') {
        localStorage.setItem('lidini_settings_subtab', subtab);
      }
    }
    setScreen('dashboard');
  };

  return (
    <div className="min-h-full flex flex-col bg-[#f8fafc] text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {screen === 'dashboard' && (
        <Header
          activeTab={activeTab}
          onTabChange={handleTabChange}
          storeSlug={settings.username}
          balance={balance}
          pendingCount={pendingRechargesCount}
          onOpenBalance={() => setIsBalanceModalOpen(true)}
          onLogout={handleLogout}
          onOpenHelp={() => alert(`Centro de ayuda de LIDINI: contáctanos por WhatsApp al +51 963 793 190`)}
        />
      )}

      <main className="flex-1 pb-16">
        {screen === 'dashboard' && (
          <>
            {activeTab === 'inicio' && (
              <HomeView
                settings={settings}
                onNavigateToTab={handleNavigateToTab}
                userBalance={balance}
                pendingRechargesCount={pendingRechargesCount}
                onAddTransaction={handleAddTransaction}
                onDeductBalance={handleDeductBalance}
                onOpenBalanceModal={() => setIsBalanceModalOpen(true)}
                orders={orders}
                onUpdateOrderStatus={(orderId, newStatus) => {
                  setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
                  updateOrderStatusInSupabase(orderId, newStatus);
                }}
                onDeleteOrder={(orderId) => {
                  setOrders((prev) => prev.filter((o) => o.id !== orderId));
                  deleteOrderFromSupabase(orderId);
                }}
              />
            )}
            {activeTab === 'productos' && (
              <ProductsView
                products={products}
                categories={categories}
                onAddProduct={handleAddProduct}
                onDeleteProduct={handleDeleteProduct}
                onUpdateProducts={handleUpdateProducts}
                onRenameCategory={handleRenameCategory}
                onAddCategory={handleAddCategory}
                onDeleteCategory={handleDeleteCategory}
              />
            )}
            {activeTab === 'reportes' && <ReportsView orders={orders} />}
            {activeTab === 'configuracion' && (
              <SettingsView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                defaultSubTab={settingsSubTab}
              />
            )}
            {activeTab === 'promocionar' && <PromoteView settings={settings} />}
          </>
        )}

        {screen === 'login' && (
          <LoginView onSuccess={handleLoginSuccess} />
        )}
      </main>

      <BalanceModal
        isOpen={isBalanceModalOpen}
        onClose={() => setIsBalanceModalOpen(false)}
        balance={balance}
        transactions={transactions}
        onAddTransaction={handleAddTransaction}
        onAddBalance={handleAddBalance}
      />
    </div>
  );
}
