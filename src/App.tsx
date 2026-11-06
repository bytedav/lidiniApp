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
import { ScreenSwitcher } from './components/ScreenSwitcher';
import { HomeView } from './views/HomeView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PromoteView } from './views/PromoteView';
import { LoginView } from './views/LoginView';
import { OnboardingView } from './views/OnboardingView';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('dashboard');
  const [activeTab, setActiveTab] = useState<MainTab>('inicio');
  const [settings, setSettings] = useState<StoreSettings>(initialSettings);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settingsSubTab, setSettingsSubTab] = useState<any>('informacion-general');
  const [deviceMode, setDeviceMode] = useState<'laptop' | 'mobile'>('laptop');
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

        {screen === 'onboarding' && (
          <OnboardingView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onFinish={() => setScreen('dashboard')}
            onSkip={() => setScreen('dashboard')}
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

  return (
    <div className="min-h-screen bg-slate-950/5">
      {deviceMode === 'laptop' ? (
        appContent
      ) : (
        /* Mobile Device Frame */
        <div className="min-h-screen py-6 px-3 flex flex-col items-center justify-start bg-slate-900/10">
          <div className="w-full max-w-[390px] min-h-[812px] bg-white rounded-[44px] shadow-2xl border-[10px] border-slate-900 overflow-hidden relative flex flex-col my-auto">
            {/* Dynamic Island / Speaker */}
            <div className="h-6 bg-white w-full flex items-center justify-center pt-1.5 shrink-0">
              <div className="w-24 h-4 bg-slate-900 rounded-full flex items-center justify-end pr-2">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-800" />
              </div>
            </div>

            {/* Mobile View Scrollable Screen */}
            <div className="flex-1 overflow-y-auto">
              {appContent}
            </div>

            {/* Bottom Home Indicator */}
            <div className="h-4 bg-white flex items-center justify-center shrink-0">
              <div className="w-28 h-1 bg-slate-300 rounded-full" />
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Navigation to easily jump between all interfaces and laptop/mobile mode */}
      <ScreenSwitcher
        currentScreen={screen}
        onSelectScreen={(s) => setScreen(s)}
        deviceMode={deviceMode}
        onToggleDeviceMode={(m) => setDeviceMode(m)}
      />
    </div>
  );
}
