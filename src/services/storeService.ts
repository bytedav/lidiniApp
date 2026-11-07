import { supabase } from '../utils/supabase';
import { Product, StoreSettings, OrderField, Coupon, DaySchedule, BalanceTransaction } from '../types';
import { getStoreDataBySlug, initialProducts } from '../mockData';

export async function loadStoreData(slug: string): Promise<{
  settings: StoreSettings;
  products: Product[];
  balance: number;
  transactions: BalanceTransaction[];
}> {
  const fallbackSettings = getStoreDataBySlug(slug);
  let resolvedSettings: StoreSettings = { ...fallbackSettings };
  let resolvedProducts: Product[] = [...initialProducts];
  let resolvedBalance: number = fallbackSettings.balance || 29.60;
  let resolvedTransactions: BalanceTransaction[] = fallbackSettings.transactions || [];

  try {
    // 1. Consultar tienda por username (slug)
    const { data: storeRow, error: storeErr } = await supabase
      .from('stores')
      .select('*')
      .eq('username', slug)
      .maybeSingle();

    if (!storeErr && storeRow) {
      resolvedSettings = {
        ...resolvedSettings,
        businessName: storeRow.businessName || resolvedSettings.businessName,
        username: storeRow.username || resolvedSettings.username,
        description: storeRow.description ?? resolvedSettings.description,
        category: storeRow.category ?? resolvedSettings.category,
        whatsappNumber: storeRow.whatsappNumber ?? resolvedSettings.whatsappNumber,
        personalPhone: storeRow.personalPhone ?? resolvedSettings.personalPhone,
        country: storeRow.country ?? resolvedSettings.country,
        email: storeRow.email ?? resolvedSettings.email,
        address: storeRow.address ?? resolvedSettings.address,
        highlightMessage: storeRow.highlightMessage ?? resolvedSettings.highlightMessage,
        keywords: storeRow.keywords ?? resolvedSettings.keywords,
        hasBusinessHours: storeRow.hasBusinessHours ?? resolvedSettings.hasBusinessHours,
        businessHoursTimezone: storeRow.businessHoursTimezone ?? resolvedSettings.businessHoursTimezone,
        facebookPage: storeRow.facebookPage ?? resolvedSettings.facebookPage,
        instagramUser: storeRow.instagramUser ?? resolvedSettings.instagramUser,
        twitterUser: storeRow.twitterUser ?? resolvedSettings.twitterUser,
        tiktokUser: storeRow.tiktokUser ?? resolvedSettings.tiktokUser,
        primaryColor: storeRow.primaryColor || resolvedSettings.primaryColor,
        isDarkMode: storeRow.isDarkMode ?? resolvedSettings.isDarkMode,
        hideDecimals: storeRow.hideDecimals ?? resolvedSettings.hideDecimals,
        groupingMode: storeRow.groupingMode || resolvedSettings.groupingMode,
        layoutBlock: storeRow.layoutBlock || resolvedSettings.layoutBlock,
        logoUrl: storeRow.logoUrl || resolvedSettings.logoUrl,
        bannerUrl: storeRow.bannerUrl || resolvedSettings.bannerUrl,
        mobileBannerUrl: storeRow.mobileBannerUrl || resolvedSettings.mobileBannerUrl,
        deliveryCost: storeRow.deliveryCost ? Number(storeRow.deliveryCost) : resolvedSettings.deliveryCost,
        balance: storeRow.balance ? Number(storeRow.balance) : resolvedSettings.balance,
        minOrder: {
          general: storeRow.minOrderGeneral ? Number(storeRow.minOrderGeneral) : resolvedSettings.minOrder.general,
          pickup: storeRow.minOrderPickup ? Number(storeRow.minOrderPickup) : resolvedSettings.minOrder.pickup,
          delivery: storeRow.minOrderDelivery ? Number(storeRow.minOrderDelivery) : resolvedSettings.minOrder.delivery,
        },
      };

      if (storeRow.balance !== undefined && storeRow.balance !== null) {
        resolvedBalance = Number(storeRow.balance);
      }

      const storeId = storeRow.id;

      // 2. Consultar Productos de la tienda
      const { data: prodsData, error: prodsErr } = await supabase
        .from('products')
        .select('*')
        .eq('storeId', storeId);

      if (!prodsErr && prodsData && prodsData.length > 0) {
        resolvedProducts = prodsData.map((p) => ({
          id: p.id,
          name: p.name,
          price: Number(p.price),
          category: p.categoryName || '',
          description: p.description || '',
          imageUrl: p.imageUrl || '',
          images: p.images || [],
          productType: p.productType || 'Disponible:',
          isAvailable: p.isAvailable ?? true,
          hasStock: p.hasStock ?? true,
          stockQuantity: p.stockQuantity ?? undefined,
          manageStock: p.manageStock ?? false,
          previousPrice: p.previousPrice ? Number(p.previousPrice) : undefined,
          isFeatured: p.isFeatured ?? false,
          badges: p.badges || [],
          variants: [],
          weight: p.weight || undefined,
          depth: p.depth || undefined,
          height: p.height || undefined,
          width: p.width || undefined,
        }));
      }

      // 3. Consultar Campos Adicionales (OrderField)
      const { data: fieldsData, error: fieldsErr } = await supabase
        .from('order_fields')
        .select('*')
        .eq('storeId', storeId);

      if (!fieldsErr && fieldsData && fieldsData.length > 0) {
        resolvedSettings.orderFields = fieldsData.map((f) => ({
          id: f.id,
          name: f.name,
          isActive: f.isActive,
          isRequired: f.isRequired,
          description: f.description || '',
          clientNote: f.clientNote || '',
          type: f.type || 'text',
        }));
      }

      // 4. Consultar Cupones
      const { data: couponsData, error: coupErr } = await supabase
        .from('coupons')
        .select('*')
        .eq('storeId', storeId);

      if (!coupErr && couponsData && couponsData.length > 0) {
        resolvedSettings.coupons = couponsData.map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title || '',
          description: c.description || '',
          type: c.type || 'percentage',
          value: Number(c.value),
          minPurchase: c.minPurchase ? Number(c.minPurchase) : 0,
          expirationDate: c.expirationDate || '',
          isActive: c.isActive,
        }));
      }

      // 5. Consultar Transacciones
      const { data: txData, error: txErr } = await supabase
        .from('balance_transactions')
        .select('*')
        .eq('storeId', storeId)
        .order('date', { ascending: false });

      if (!txErr && txData && txData.length > 0) {
        resolvedTransactions = txData.map((t) => ({
          id: t.id,
          type: t.type,
          title: t.title,
          amount: Number(t.amount),
          bonusAmount: t.bonusAmount ? Number(t.bonusAmount) : undefined,
          totalCredit: t.totalCredit ? Number(t.totalCredit) : undefined,
          date: t.date,
          status: t.status,
          receiptUrl: t.receiptUrl || undefined,
          receiptName: t.receiptName || undefined,
          operationCode: t.operationCode || undefined,
          planName: t.planName || undefined,
          approvedAt: t.approvedAt || undefined,
        }));
      }
    }
  } catch (err) {
    console.warn('Conexión con Supabase en espera o tabla no creada aún. Usando datos iniciales:', err);
  }

  return {
    settings: resolvedSettings,
    products: resolvedProducts,
    balance: resolvedBalance,
    transactions: resolvedTransactions,
  };
}

export async function syncStoreSettingsToSupabase(
  username: string,
  updatedSettings: Partial<StoreSettings>
): Promise<void> {
  try {
    const payload: Record<string, any> = {};
    if (updatedSettings.businessName !== undefined) payload.businessName = updatedSettings.businessName;
    if (updatedSettings.description !== undefined) payload.description = updatedSettings.description;
    if (updatedSettings.category !== undefined) payload.category = updatedSettings.category;
    if (updatedSettings.whatsappNumber !== undefined) payload.whatsappNumber = updatedSettings.whatsappNumber;
    if (updatedSettings.personalPhone !== undefined) payload.personalPhone = updatedSettings.personalPhone;
    if (updatedSettings.country !== undefined) payload.country = updatedSettings.country;
    if (updatedSettings.email !== undefined) payload.email = updatedSettings.email;
    if (updatedSettings.address !== undefined) payload.address = updatedSettings.address;
    if (updatedSettings.highlightMessage !== undefined) payload.highlightMessage = updatedSettings.highlightMessage;
    if (updatedSettings.keywords !== undefined) payload.keywords = updatedSettings.keywords;
    if (updatedSettings.hasBusinessHours !== undefined) payload.hasBusinessHours = updatedSettings.hasBusinessHours;
    if (updatedSettings.businessHoursTimezone !== undefined) payload.businessHoursTimezone = updatedSettings.businessHoursTimezone;
    if (updatedSettings.primaryColor !== undefined) payload.primaryColor = updatedSettings.primaryColor;
    if (updatedSettings.isDarkMode !== undefined) payload.isDarkMode = updatedSettings.isDarkMode;
    if (updatedSettings.hideDecimals !== undefined) payload.hideDecimals = updatedSettings.hideDecimals;
    if (updatedSettings.groupingMode !== undefined) payload.groupingMode = updatedSettings.groupingMode;
    if (updatedSettings.layoutBlock !== undefined) payload.layoutBlock = updatedSettings.layoutBlock;
    if (updatedSettings.deliveryCost !== undefined) payload.deliveryCost = updatedSettings.deliveryCost;
    if (updatedSettings.minOrder !== undefined) {
      if (updatedSettings.minOrder.general !== undefined) payload.minOrderGeneral = updatedSettings.minOrder.general;
      if (updatedSettings.minOrder.pickup !== undefined) payload.minOrderPickup = updatedSettings.minOrder.pickup;
      if (updatedSettings.minOrder.delivery !== undefined) payload.minOrderDelivery = updatedSettings.minOrder.delivery;
    }

    if (Object.keys(payload).length > 0) {
      await supabase.from('stores').update(payload).eq('username', username);
    }
  } catch (err) {
    console.warn('Error sincronizando configuración con Supabase:', err);
  }
}

export async function syncProductToSupabase(product: Product, storeSlug: string): Promise<void> {
  try {
    const { data: store } = await supabase.from('stores').select('id').eq('username', storeSlug).maybeSingle();
    if (!store?.id) return;

    await supabase.from('products').upsert({
      id: product.id,
      storeId: store.id,
      name: product.name,
      price: product.price,
      categoryName: product.category,
      description: product.description || '',
      imageUrl: product.imageUrl || null,
      images: product.images || [],
      productType: product.productType || 'Disponible:',
      isAvailable: product.isAvailable,
      hasStock: product.hasStock,
      stockQuantity: product.stockQuantity || null,
      manageStock: product.manageStock || false,
      previousPrice: product.previousPrice || null,
      isFeatured: product.isFeatured || false,
      badges: product.badges || [],
      weight: product.weight || null,
      depth: product.depth || null,
      height: product.height || null,
      width: product.width || null,
    });
  } catch (err) {
    console.warn('Error sincronizando producto con Supabase:', err);
  }
}

export async function deleteProductFromSupabase(productId: string): Promise<void> {
  try {
    await supabase.from('products').delete().eq('id', productId);
  } catch (err) {
    console.warn('Error eliminando producto de Supabase:', err);
  }
}
