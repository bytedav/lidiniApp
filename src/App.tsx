import React, { useState, useEffect } from 'react';
import { 
  AppScreen, 
  MainTab, 
  StoreSettings, 
  Product,
  BalanceTransaction
} from './types';
import { 
  initialSettings,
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
  deleteOrderFromSupabase,
  getActiveSession,
  setActiveSession,
  clearActiveSession
} from './services/storeService';
import { deleteImageFromR2 } from './services/r2Service';
import { supabase } from './utils/supabase';
import { Header } from './components/Header';
import { BalanceModal } from './components/BalanceModal';
import { HomeView } from './views/HomeView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PromoteView } from './views/PromoteView';
import { LoginView } from './views/LoginView';
import { SignupView } from './views/SignupView';
import { WelcomeView } from './views/WelcomeView';
import { AdminPortalView } from './views/admin/AdminPortalView';
import { checkIsAdmin } from './services/adminService';

export default function App() {
  const getRouteInfo = (): { screen: AppScreen; slug: string | null } => {
    if (typeof window === 'undefined') return { screen: 'login', slug: null };
    const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    const storedSession = getActiveSession();

    if (cleanPath === 'signup') {
      return { screen: 'signup', slug: null };
    }
    if (cleanPath === 'admin') {
      return { screen: 'admin', slug: null };
    }
    if (cleanPath === 'welcome') {
      const justRegisteredSlug = localStorage.getItem('lidini_just_registered_slug');
      if (justRegisteredSlug) {
        return { screen: 'welcome', slug: justRegisteredSlug };
      }
      return { screen: 'login', slug: null };
    }

    if (cleanPath && cleanPath !== 'login') {
      const slug = cleanPath.split('/')[0];
      return { screen: 'dashboard', slug };
    }

    // Si cleanPath es la raíz / o /login, pero el usuario tiene sesión activa persistente:
    if (storedSession) {
      const lastView = localStorage.getItem('lidini_last_view');
      if (storedSession.isAdmin && lastView === 'admin') {
        return { screen: 'admin', slug: null };
      }
      if (storedSession.slug) {
        return { screen: 'dashboard', slug: storedSession.slug };
      }
      if (storedSession.isAdmin) {
        return { screen: 'admin', slug: null };
      }
    }

    return { screen: 'login', slug: null };
  };

  const initialRoute = getRouteInfo();
  const [screen, setScreen] = useState<AppScreen>(initialRoute.screen);

  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    if (typeof window !== 'undefined') {
      const savedTab = localStorage.getItem('lidini_active_tab') as MainTab;
      const validTabs: MainTab[] = ['inicio', 'productos', 'reportes', 'configuracion', 'promocionar'];
      if (savedTab && validTabs.includes(savedTab)) return savedTab;
    }
    return 'inicio';
  });
  const [settings, setSettings] = useState<StoreSettings>(() => {
    if (initialRoute.slug) {
      const loaded = getStoreDataBySlug(initialRoute.slug);
      if (loaded) return loaded;
    }
    return { ...initialSettings };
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
  const [subscription, setSubscription] = useState<any>(null);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isUserAdmin, setIsUserAdmin] = useState<boolean>(false);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState<boolean>(false);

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
      window.history.replaceState(null, '', '/login');
      setScreen('login');
      return;
    }

    setSettings(data.settings);
    setProducts(data.products || []);
    setCategories(data.categories || []);
    setBalance(data.balance || 0);
    setTransactions(data.transactions || []);
    setOrders(data.orders || []);
    setSubscription(data.subscription || null);
    setScreen('dashboard');
  };

  useEffect(() => {
    const route = getRouteInfo();

    // 1. Verificar sesión activa y rol en Supabase Auth
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        const adminCheck = await checkIsAdmin();
        setIsUserAdmin(adminCheck.isAdmin);

        if (route.screen === 'admin') {
          supabase
            .from('stores')
            .select('username')
            .eq('userId', session.user.id)
            .maybeSingle()
            .then(({ data: store }) => {
              if (store?.username) {
                loadStoreData(store.username).then((d) => {
                  if (d) setSettings(d.settings);
                });
              }
            });
          setScreen('admin');
          return;
        }

        const { data: store } = await supabase
          .from('stores')
          .select('username')
          .eq('userId', session.user.id)
          .maybeSingle();

        if (store?.username) {
          loadDataForSlug(store.username);
          if (route.screen === 'login' || route.screen === 'signup') {
            window.history.replaceState(null, '', `/${store.username}`);
          }
          return;
        } else if (adminCheck.isAdmin) {
          // Administrador sin tienda directa -> abrir panel /admin
          setScreen('admin');
          window.history.replaceState(null, '', '/admin');
          return;
        }
      } else {
        setIsUserAdmin(false);
        if (route.screen === 'admin') {
          // Usuario no autenticado intentando acceder a /admin -> redirigir a login con aviso
          window.history.replaceState(null, '', '/login?next=admin');
          setScreen('login');
          return;
        }
      }

      // Sin sesión activa
      if (route.screen === 'signup') {
        setScreen('signup');
      } else if (route.screen === 'welcome') {
        if (route.slug) {
          loadStoreData(route.slug).then((d) => {
            if (d) setSettings(d.settings);
          });
          setScreen('welcome');
        } else {
          window.history.replaceState(null, '', '/login');
          setScreen('login');
        }
      } else if (route.slug) {
        loadDataForSlug(route.slug);
      } else {
        setScreen('login');
      }
    });

    // 2. Suscribirse a cambios de estado de autenticación (login, logout, recuperación)
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecoveryMode(true);
          setScreen('login');
          window.history.replaceState(null, '', '/login');
          return;
        }

        const currentRoute = getRouteInfo();

        if (event === 'SIGNED_IN' && session?.user) {
          const adminCheck = await checkIsAdmin();
          setIsUserAdmin(adminCheck.isAdmin);

          if (currentRoute.screen === 'admin') {
            setScreen('admin');
            return;
          }

          const { data: store } = await supabase
            .from('stores')
            .select('username')
            .eq('userId', session.user.id)
            .maybeSingle();

          if (store?.username) {
            loadDataForSlug(store.username);
            window.history.replaceState(null, '', `/${store.username}`);
          } else if (adminCheck.isAdmin) {
            setScreen('admin');
            window.history.replaceState(null, '', '/admin');
          }
        } else if (event === 'SIGNED_OUT') {
          clearActiveSession();
          setIsUserAdmin(false);
          setIsPasswordRecoveryMode(false);
          setScreen('login');
          window.history.replaceState(null, '', '/login');
        }
      }
    );

    return () => {
      authSub.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const route = getRouteInfo();
      if (route.screen === 'admin') {
        setScreen('admin');
      } else if (route.screen === 'signup') {
        setScreen('signup');
      } else if (route.screen === 'welcome') {
        if (route.slug) {
          loadStoreData(route.slug).then((d) => {
            if (d) setSettings(d.settings);
          });
          setScreen('welcome');
        } else {
          window.history.replaceState(null, '', '/login');
          setScreen('login');
        }
      } else if (route.slug) {
        loadDataForSlug(route.slug);
      } else {
        setScreen('login');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleLoginSuccess = (slug: string) => {
    const targetSlug = slug.toLowerCase().trim();
    if (!targetSlug) return;
    loadDataForSlug(targetSlug);
    window.history.pushState(null, '', `/${targetSlug}`);
  };

  const handleNavigateToSignup = () => {
    window.history.pushState(null, '', '/signup');
    setScreen('signup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToLogin = () => {
    window.history.pushState(null, '', '/login');
    setScreen('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignupSuccess = (newStore: StoreSettings) => {
    setSettings(newStore);
    if (typeof window !== 'undefined') {
      localStorage.setItem('lidini_just_registered_slug', newStore.username);
    }
    window.history.pushState(null, '', '/welcome');
    setScreen('welcome');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWelcomeFinish = (updatedStore: StoreSettings) => {
    setSettings(updatedStore);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lidini_just_registered_slug');
    }
    loadDataForSlug(updatedStore.username);
    window.history.pushState(null, '', `/${updatedStore.username}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    clearActiveSession();
    await supabase.auth.signOut();
    setProducts([]);
    setCategories([]);
    setTransactions([]);
    setOrders([]);
    setBalance(0);
    setSubscription(null);
    setScreen('login');
    window.history.pushState(null, '', '/login');
  };

  const handleAddTransaction = (tx: BalanceTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
    addBalanceTransactionToSupabase(tx, settings.username);
  };

  const handleDeductBalance = (amount: number) => {
    setBalance((prev) => Math.max(0, +(prev - amount).toFixed(2)));
  };

  const handleAddBalance = (amount: number) => {
    setBalance((prev) => +(prev + amount).toFixed(2));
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
    const finalProd: Product = {
      ...newProd,
      category: (newProd.category || 'General').trim() || 'General',
    };
    setProducts((prev) => [finalProd, ...prev]);
    if (finalProd.category && !categories.includes(finalProd.category)) {
      setCategories((prev) => [...prev, finalProd.category]);
    }
    const targetSlug = settings.username || getActiveSession()?.slug || '';
    syncProductToSupabase(finalProd, targetSlug);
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

  const handleDeleteProduct = async (id: string) => {
    const prodToDelete = products.find((p) => p.id === id);
    if (prodToDelete) {
      const allImgs = [
        ...(prodToDelete.images || []),
        prodToDelete.imageUrl,
      ].filter(Boolean) as string[];
      allImgs.forEach((imgUrl) => {
        deleteImageFromR2(imgUrl);
      });
    }
    setProducts((prev) => prev.filter((p) => p.id !== id));
    await deleteProductFromSupabase(id, settings.username);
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
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-900 font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {screen === 'dashboard' && (
        <>
          <Header
            activeTab={activeTab}
            onTabChange={handleTabChange}
            storeSlug={settings.username}
            balance={balance}
            pendingCount={pendingRechargesCount}
            onOpenBalance={() => setIsBalanceModalOpen(true)}
            onNavigateToAdmin={
              isUserAdmin
                ? () => {
                    window.history.pushState(null, '', '/admin');
                    setScreen('admin');
                  }
                : undefined
            }
            onLogout={handleLogout}
            onOpenHelp={() => setIsHelpModalOpen(true)}
          />

          <main className="flex-1 pb-16">
            {activeTab === 'inicio' && (
              <HomeView
                settings={settings}
                subscription={subscription}
                onNavigateToTab={handleNavigateToTab}
                userBalance={balance}
                pendingRechargesCount={pendingRechargesCount}
                onAddTransaction={handleAddTransaction}
                onDeductBalance={handleDeductBalance}
                onOpenBalanceModal={() => setIsBalanceModalOpen(true)}
                orders={orders}
                onUpdateOrderStatus={(orderId, newStatus) => {
                  setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
                  updateOrderStatusInSupabase(orderId, newStatus, settings.username);
                }}
                onDeleteOrder={(orderId) => {
                  setOrders((prev) => prev.filter((o) => o.id !== orderId));
                  deleteOrderFromSupabase(orderId, settings.username);
                }}
                onUpdateSubscription={async (newSub) => {
                  setSubscription(newSub);
                  if (settings.username) {
                    const refreshed = await loadStoreData(settings.username);
                    if (refreshed) {
                      setProducts(refreshed.products || []);
                      setSubscription(refreshed.subscription || newSub);
                      if (typeof refreshed.balance === 'number') {
                        setBalance(refreshed.balance);
                      }
                      if (refreshed.transactions) {
                        setTransactions(refreshed.transactions);
                      }
                    }
                  }
                }}
              />
            )}
            {activeTab === 'productos' && (
              <ProductsView
                products={products}
                categories={categories}
                subscription={subscription}
                onOpenPlanModal={() => setActiveTab('inicio')}
                onAddProduct={handleAddProduct}
                onDeleteProduct={handleDeleteProduct}
                onUpdateProducts={handleUpdateProducts}
                onRenameCategory={handleRenameCategory}
                onAddCategory={handleAddCategory}
                onDeleteCategory={handleDeleteCategory}
              />
            )}
            {activeTab === 'reportes' && (
              <ReportsView orders={orders} products={products} categories={categories} />
            )}
            {activeTab === 'configuracion' && (
              <SettingsView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                defaultSubTab={settingsSubTab}
              />
            )}
            {activeTab === 'promocionar' && <PromoteView settings={settings} />}
          </main>
        </>
      )}

      {screen === 'signup' && (
        <SignupView
          onSuccess={handleSignupSuccess}
          onNavigateToLogin={handleNavigateToLogin}
        />
      )}

      {screen === 'welcome' && (
        <WelcomeView
          store={settings}
          onFinish={handleWelcomeFinish}
        />
      )}

      {screen === 'login' && (
        <LoginView
          onSuccess={handleLoginSuccess}
          onNavigateToSignup={handleNavigateToSignup}
          isPasswordRecoveryMode={isPasswordRecoveryMode}
          onPasswordRecoveryFinished={() => {
            setIsPasswordRecoveryMode(false);
          }}
        />
      )}

      {screen === 'admin' && (
        <AdminPortalView
          onNavigateToCatalog={() => {
            if (settings?.username) {
              window.history.pushState(null, '', `/${settings.username}`);
              setScreen('dashboard');
            } else {
              window.history.pushState(null, '', '/login');
              setScreen('login');
            }
          }}
          onNavigateToLogin={() => {
            window.history.pushState(null, '', '/login?next=admin');
            setScreen('login');
          }}
          onLogout={handleLogout}
        />
      )}

      <BalanceModal
        isOpen={isBalanceModalOpen}
        onClose={() => setIsBalanceModalOpen(false)}
        balance={balance}
        transactions={transactions}
        onAddTransaction={handleAddTransaction}
        onAddBalance={handleAddBalance}
      />

      {/* Help Modal */}
      {isHelpModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
            <button
              onClick={() => setIsHelpModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-full hover:bg-slate-100"
            >
              ✕
            </button>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-2xl font-bold">
              💬
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Centro de Ayuda LIDINI</h3>
              <p className="text-xs text-slate-600 mt-1">
                ¿Necesitas soporte técnico o tienes dudas con tu tienda? Estamos listos para ayudarte vía WhatsApp oficial.
              </p>
            </div>
            <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg text-emerald-900 font-medium flex items-center justify-between">
              <span>WhatsApp de Soporte</span>
              <span className="font-bold">+51 963 793 190</span>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsHelpModalOpen(false)}
                className="px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg cursor-pointer text-xs transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
