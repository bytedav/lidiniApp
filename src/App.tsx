import React, { useState } from 'react';
import { 
  AppScreen, 
  MainTab, 
  StoreSettings, 
  Product,
  BalanceTransaction
} from './types';
import { 
  initialSettings, 
  initialProducts,
  initialTransactions
} from './mockData';
import { Header } from './components/Header';
import { BalanceModal } from './components/BalanceModal';
import { HomeView } from './views/HomeView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PromoteView } from './views/PromoteView';
import { LoginView } from './views/LoginView';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('dashboard');
  const [activeTab, setActiveTab] = useState<MainTab>('inicio');
  const [settings, setSettings] = useState<StoreSettings>(initialSettings);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settingsSubTab, setSettingsSubTab] = useState<any>('informacion-general');
  const [balance, setBalance] = useState<number>(29.60);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>(initialTransactions);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);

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
  };

  const handleAddProduct = (newProd: Product) => {
    setProducts((prev) => [newProd, ...prev]);
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleNavigateToTab = (tab: MainTab, subtab?: string) => {
    setActiveTab(tab);
    if (tab === 'configuracion' && subtab) {
      setSettingsSubTab(subtab);
    }
    setScreen('dashboard');
  };

  const appContent = (
    <div className="min-h-full flex flex-col bg-[#f8fafc] text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {/* If screen is dashboard, show Header */}
      {screen === 'dashboard' && (
        <Header
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          storeSlug={settings.username}
          balance={balance}
          pendingCount={pendingRechargesCount}
          onOpenBalance={() => setIsBalanceModalOpen(true)}
          onLogout={() => setScreen('login')}
          onOpenHelp={() => alert('Centro de ayuda de LIDINI: contáctanos por WhatsApp al +51 963 793 190')}
        />
      )}

      {/* Screen Render */}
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
          <LoginView
            onSuccess={(slug) => {
              setSettings((prev) => ({ ...prev, username: slug, businessName: slug }));
              setScreen('dashboard');
            }}
          />
        )}
      </main>

      {/* Balance & Recharge Modal */}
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

  return appContent;
}
