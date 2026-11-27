import { getActiveSession } from '../services/storeService';
import type { StoreSettings } from '../types';

export type StoreAccessRole = 'Propietario' | 'Admin' | 'Usuario';

export interface StorePermissions {
  accessRole: StoreAccessRole;
  isOwner: boolean;
  isAdminRole: boolean;
  isManagerOrOwner: boolean;
  isRestrictedUser: boolean;
  canManageTeam: boolean;
  canEditStoreIdentity: boolean;
  canEditStoreSettings: boolean;
  canManageBilling: boolean;
  canManageApiKeys: boolean;
  canManageCatalog: boolean;
  canManagePromotions: boolean;
  canEditMiWeb: boolean;
  canManageWhatsappChannel: boolean;
  canConfigureSellerAgent: boolean;
  canManageGlobalTags: boolean;
  canDeleteOrders: boolean;
  canManageCrmStructure: boolean;
  canUseAdminAgent: boolean;
  canManageShippingPaymentsOAuth: boolean;
  canAccessInicio: boolean;
  canAccessConversaciones: boolean;
  canAccessPedidos: boolean;
  canAccessProductos: boolean;
  canAccessContactos: boolean;
  canSendFeedback: boolean;
  canAccessSeller: boolean;
  canAccessMiWeb: boolean;
  canAccessPromotions: boolean;
  canAccessReports: boolean;
  canAccessWhatsappChannel: boolean;
  canAccessIntegrations: boolean;
  canAccessAccountSettings: boolean;
  canAccessHelpSupport: boolean;
  canAccessPlans: boolean;
}

export function resolveStoreAccessRole(
  settings?: Partial<Pick<StoreSettings, 'currentUserAccessRole'>> | null
): StoreAccessRole {
  const role =
    settings?.currentUserAccessRole ||
    getActiveSession()?.currentUserAccessRole ||
    'Propietario';
  if (role === 'Usuario') return 'Usuario';
  if (role === 'Admin') return 'Admin';
  return 'Propietario';
}

export function resolveStorePermissions(
  settings?: Partial<Pick<StoreSettings, 'currentUserAccessRole'>> | null
): StorePermissions {
  const session = getActiveSession();
  const accessRole = resolveStoreAccessRole(settings);
  const isPlatformAdmin = Boolean(session?.isAdmin);
  const isOwner = accessRole === 'Propietario' || isPlatformAdmin;
  const isAdminRole = accessRole === 'Admin';
  const isManagerOrOwner = isOwner || isAdminRole;
  const isRestrictedUser = !isManagerOrOwner;

  return {
    accessRole,
    isOwner,
    isAdminRole,
    isManagerOrOwner,
    isRestrictedUser,
    canManageTeam: isManagerOrOwner,
    canEditStoreIdentity: isOwner,
    canEditStoreSettings: isManagerOrOwner,
    canManageBilling: isManagerOrOwner,
    canManageApiKeys: isManagerOrOwner,
    canManageCatalog: isManagerOrOwner,
    canManagePromotions: isManagerOrOwner,
    canEditMiWeb: isManagerOrOwner,
    canManageWhatsappChannel: isManagerOrOwner,
    canConfigureSellerAgent: isManagerOrOwner,
    canManageGlobalTags: isManagerOrOwner,
    canDeleteOrders: isManagerOrOwner,
    canManageCrmStructure: isManagerOrOwner,
    canUseAdminAgent: isManagerOrOwner,
    canManageShippingPaymentsOAuth: isManagerOrOwner,
    canAccessInicio: true,
    canAccessConversaciones: true,
    canAccessPedidos: true,
    canAccessProductos: true,
    canAccessContactos: true,
    canSendFeedback: true,
    canAccessSeller: isManagerOrOwner,
    canAccessMiWeb: isManagerOrOwner,
    canAccessPromotions: isManagerOrOwner,
    canAccessReports: isManagerOrOwner,
    canAccessWhatsappChannel: isManagerOrOwner,
    canAccessIntegrations: isManagerOrOwner,
    canAccessAccountSettings: isManagerOrOwner,
    canAccessHelpSupport: isManagerOrOwner,
    canAccessPlans: isManagerOrOwner,
  };
}

