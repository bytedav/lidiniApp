import type { PlatformModule } from '../../core';
import {
  buildPrivateMediaUrl,
  canUserAccessPrivateMedia,
  cleanupExpiredChatbotStorage,
  deleteFromStorage,
  deleteUnreferencedMediaUrls,
  extractStorageKey,
  getMediaStorageStatus,
  getR2Config,
  getS3Client,
  inferMimeFromExtension,
  isAssetOwnedByOtherUser,
  isPrivateStorageKey,
  localPublicDesignDir,
  localPublicProductsDir,
  localUploadsDir,
  migrateLegacyPublicPrivateAssets,
  normalizeStorageKey,
  pendingPrivateUploadOwners,
  privateUploadsDir,
  promoteChatbotMediaToReceipt,
  readPrivateObjectFromStorage,
  trackPendingPrivateUploadOwner,
  uploadToStorage,
} from './mediaR2Service';
import {
  mediaR2StatusToolArgsSchema,
  privateMediaQuerySchema,
  r2DeleteRequestSchema,
  r2UploadRequestSchema,
} from './mediaR2Schemas';
import { createMediaR2Router, type MediaR2RouterDeps } from './mediaR2Router';

export {
  buildPrivateMediaUrl,
  canUserAccessPrivateMedia,
  cleanupExpiredChatbotStorage,
  createMediaR2Router,
  deleteFromStorage,
  deleteUnreferencedMediaUrls,
  extractStorageKey,
  getMediaStorageStatus,
  getR2Config,
  getS3Client,
  inferMimeFromExtension,
  isAssetOwnedByOtherUser,
  isPrivateStorageKey,
  localPublicDesignDir,
  localPublicProductsDir,
  localUploadsDir,
  mediaR2StatusToolArgsSchema,
  migrateLegacyPublicPrivateAssets,
  normalizeStorageKey,
  pendingPrivateUploadOwners,
  privateMediaQuerySchema,
  privateUploadsDir,
  promoteChatbotMediaToReceipt,
  r2DeleteRequestSchema,
  r2UploadRequestSchema,
  readPrivateObjectFromStorage,
  trackPendingPrivateUploadOwner,
  uploadToStorage,
  type MediaR2RouterDeps,
};

export const mediaR2Module: PlatformModule = {
  key: 'media_r2',
  name: 'Almacenamiento R2 y Medios Privados',
  description:
    'Gestiona subida y borrado seguro de activos en Cloudflare R2 o almacenamiento local, cifrado AES-256-GCM de comprobantes/media del chatbot y limpieza por retención.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['media:read', 'media:write'],
  services: {
    getMediaStorageStatus,
    uploadToStorage,
    deleteFromStorage,
    deleteUnreferencedMediaUrls,
    promoteChatbotMediaToReceipt,
    cleanupExpiredChatbotStorage,
    migrateLegacyPublicPrivateAssets,
    getS3Client,
  },
  tools: [
    {
      name: 'media_r2_status',
      description:
        'Consulta el estado actual de configuración del almacenamiento de archivos (Cloudflare R2 o respaldo local).',
      parameters: {
        type: 'object',
        properties: {},
      },
      inputSchema: mediaR2StatusToolArgsSchema,
      requiredPermissions: ['media:read'],
      isMutating: false,
      execute: async () => {
        const status = getMediaStorageStatus();
        return {
          success: true,
          data: status,
          summary: `Almacenamiento activo: ${status.storageType} (bucket: ${status.bucket}).`,
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {},
};
