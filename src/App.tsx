import React, { useState } from 'react';
import { 
  AppScreen, 
  MainTab, 
  StoreSettings, 
  Product 
} from './types';
import { 
  initialSettings, 
  initialProducts 
} from './mockData';
import { Header } from './components/Header';
import { ScreenSwitcher } from './components/ScreenSwitcher';
import { HomeView } from './views/HomeView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PromoteView } from './views/PromoteView';
import { InviteView } from './views/InviteView';
import { ChatbotView } from './views/ChatbotView';
import { RegisterView } from './views/RegisterView';
import { LoginView } from './views/LoginView';
import { OnboardingView } from './views/OnboardingView';
import { StorefrontView } from './views/StorefrontView';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('dashboard');
  const [activeTab, setActiveTab] = useState<MainTab>('inicio');
  const [settings, setSettings] = useState<StoreSettings>(initialSettings);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settingsSubTab, setSettingsSubTab] = useState<any>('informacion-general');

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

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {/* If screen is dashboard, show Header */}
      {screen === 'dashboard' && (
        <Header
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          onOpenStorefront={() => setScreen('storefront')}
          onLogout={() => setScreen('login')}
          onOpenHelp={() => alert('Centro de ayuda de LIDINI: contáctanos por WhatsApp al +51 963 793 190')}
        />
      )}

      {/* Screen Render */}
      <main className="flex-1">
        {screen === 'dashboard' && (
          <>
            {activeTab === 'inicio' && (
              <HomeView
                settings={settings}
                onNavigateToTab={handleNavigateToTab}
                onOpenStorefront={() => setScreen('storefront')}
              />
            )}
            {activeTab === 'productos' && (
              <ProductsView
                products={products}
                onAddProduct={handleAddProduct}
                onDeleteProduct={handleDeleteProduct}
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
            {activeTab === 'promocionar' && (
              <PromoteView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
              />
            )}
            {activeTab === 'invita-y-gana' && <InviteView settings={settings} />}
            {activeTab === 'chatbot' && <ChatbotView settings={settings} />}
          </>
        )}

        {screen === 'register' && (
          <RegisterView
            onSuccess={() => setScreen('onboarding')}
            onGoToLogin={() => setScreen('login')}
          />
        )}

        {screen === 'login' && (
          <LoginView
            onSuccess={(slug) => {
              setSettings((prev) => ({ ...prev, username: slug, businessName: slug }));
              setScreen('dashboard');
            }}
            onGoToRegister={() => setScreen('register')}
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

        {screen === 'storefront' && (
          <StorefrontView
            settings={settings}
            products={products}
            onBackToDashboard={() => setScreen('dashboard')}
          />
        )}
      </main>

      {/* Floating Bottom Navigation to easily jump between all 5 interfaces */}
      <ScreenSwitcher
        currentScreen={screen}
        onSelectScreen={(s) => setScreen(s)}
      />
    </div>
  );
}
