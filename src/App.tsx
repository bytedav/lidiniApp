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
  deleteProductFromSupabase 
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
  const [screen, setScreen] = useState<AppScreen>(initialSlug ? 'dashboard' : 'login');
  const [activeTab, setActiveTab] = useState<MainTab>('inicio');
  const [settings, setSettings] = useState<StoreSettings>(() => getStoreDataBySlug(initialSlug || 'demon1'));
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settingsSubTab, setSettingsSubTab] = useState<any>('informacion-general');
  const [balance, setBalance] = useState<number>(29.60);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>(initialTransactions);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);

  // Carga reactiva de datos desde Supabase
  const loadDataForSlug = async (slug: string) => {
    const data = await loadStoreData(slug);
    setSettings(data.settings);
    setProducts(data.products);
    setBalance(data.balance);
    setTransactions(data.transactions);
  };

  useEffect(() => {
    if (initialSlug) {
      loadDataForSlug(initialSlug);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const slug = getSlugFromPath();
      if (slug) {
        loadDataForSlug(slug);
        setScreen('dashboard');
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
    setScreen('dashboard');
    window.history.pushState(null, '', `/${targetSlug}`);
  };

  const handleLogout = () => {
    setScreen('login');
    window.history.pushState(null, '', '/');
  };

  const handleAddTransaction = (tx: BalanceTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
  };

  const handleDeductBalance = (amount: number) => {
    setBalance((prev) => Math.max(0, +(prev - amount).toFixed(2)));
  };

  const handleAddBalance = (amount: number) => {
    setBalance((prev) => +(prev + amount).toFixed(2));
  };

  const pendingRechargesCount = transactions.filter((t) => t.status === 'pendiente_verificacion').length;

  const handleUpdateSettings = (newSettings: Partial<StoreSettings>) => {
    setSettings((prev) => ({ ...prev, ...newSettings }));
    syncStoreSettingsToSupabase(settings.username, newSettings);
  };

  const handleAddProduct = (newProd: Product) => {
    setProducts((prev) => [newProd, ...prev]);
    syncProductToSupabase(newProd, settings.username);
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
    deleteProductFromSupabase(id);
  };

  const handleNavigateToTab = (tab: MainTab, subtab?: string) => {
    setActiveTab(tab);
    if (tab === 'configuracion' && subtab) {
      setSettingsSubTab(subtab);
    }
    setScreen('dashboard');
  };

  return (
    <div className="min-h-full flex flex-col bg-[#f8fafc] text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {screen === 'dashboard' && (
        <Header
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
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
              />
            )}
            {activeTab === 'productos' && (
              <ProductsView
                products={products}
                onAddProduct={handleAddProduct}
                onDeleteProduct={handleDeleteProduct}
                onUpdateProducts={(updated) => setProducts(updated)}
              />
            )}
            {activeTab === 'reportes' && <ReportsView />}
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
