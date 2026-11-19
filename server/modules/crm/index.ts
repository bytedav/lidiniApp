import type { PlatformModule } from '../../core';
import {
  addTagToCrmContact,
  buildEnrichedContactPayload,
  bulkCrmContactAction,
  createCrmContact,
  createCrmCustomField,
  deleteCrmContact,
  deleteCrmCustomField,
  deleteCrmSegment,
  ensureUnlinkedConversationsSynced,
  importCrmContacts,
  listCrmSegmentsAndTags,
  normalizePhoneTail,
  parseInternationalPhone,
  patchCrmContact,
  removeTagFromCrmContact,
  resolveOrCreateTagsByNames,
  saveCrmSegment,
  searchCrmContactsForAgent,
  slugifyFieldKey,
  syncCustomerTagsToConversations,
  updateCrmContactForAgent,
  updateCrmCustomField,
} from './crmService';
import {
  crmListSegmentsAndTagsToolArgsSchema,
  crmSearchContactsToolArgsSchema,
  crmUpdateContactToolArgsSchema,
} from './crmSchemas';
import { createCrmRouter, type CrmRouterDeps } from './crmRouter';

export {
  addTagToCrmContact,
  buildEnrichedContactPayload,
  bulkCrmContactAction,
  createCrmContact,
  createCrmCustomField,
  createCrmRouter,
  deleteCrmContact,
  deleteCrmCustomField,
  deleteCrmSegment,
  ensureUnlinkedConversationsSynced,
  importCrmContacts,
  listCrmSegmentsAndTags,
  normalizePhoneTail,
  parseInternationalPhone,
  patchCrmContact,
  removeTagFromCrmContact,
  resolveOrCreateTagsByNames,
  saveCrmSegment,
  searchCrmContactsForAgent,
  slugifyFieldKey,
  syncCustomerTagsToConversations,
  updateCrmContactForAgent,
  updateCrmCustomField,
  type CrmRouterDeps,
};

export const crmModule: PlatformModule = {
  key: 'crm',
  name: 'CRM, Contactos y Segmentos',
  description:
    'Administra la base de clientes/contactos de la tienda, etiquetas, campos personalizados, segmentos dinámicos, estado de consentimiento (opt-in/baja), historial de eventos e importación CSV.',
  version: '1.0.0',
  requiresPlan: null,
  defaultEnabled: true,
  permissions: ['crm:read', 'crm:write'],
  services: {
    parseInternationalPhone,
    ensureUnlinkedConversationsSynced,
    resolveOrCreateTagsByNames,
    syncCustomerTagsToConversations,
    buildEnrichedContactPayload,
    searchCrmContactsForAgent,
    updateCrmContactForAgent,
    listCrmSegmentsAndTags,
  },
  tools: [
    {
      name: 'crm_search_contacts',
      description:
        'Busca contactos en el CRM de la tienda por nombre, teléfono, correo, etiqueta o estado de opt-in.',
      inputSchema: crmSearchContactsToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          search: {
            type: 'string',
            description: 'Texto a buscar en nombre, teléfono o email.',
          },
          tagName: {
            type: 'string',
            description: 'Filtrar por nombre de etiqueta (ej. "VIP", "Frecuente").',
          },
          optInStatus: {
            type: 'string',
            enum: ['confirmado', 'sin_confirmar', 'de_baja'],
            description: 'Filtrar por estado de consentimiento.',
          },
          limit: {
            type: 'integer',
            description: 'Máximo de contactos a devolver (1 a 100, default 25).',
          },
        },
      },
      requiredPermissions: ['crm:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const contacts = await searchCrmContactsForAgent(ctx.prisma, ctx.storeId, {
          search: args.search,
          tagName: args.tagName,
          optInStatus: args.optInStatus,
          limit: args.limit,
        });
        return {
          success: true,
          data: contacts,
          summary: `Se encontraron ${contacts.length} contacto(s) en CRM.`,
        };
      },
    },
    {
      name: 'crm_update_contact',
      description:
        'Actualiza datos, notas, estado de permiso (opt-in) o agrega una etiqueta a un contacto existente.',
      inputSchema: crmUpdateContactToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          contactIdentifier: {
            type: 'string',
            description: 'ID, teléfono o nombre exacto del contacto.',
          },
          name: { type: 'string', description: 'Nuevo nombre del contacto.' },
          email: { type: 'string', description: 'Nuevo correo electrónico.' },
          notes: { type: 'string', description: 'Nota u observación interna.' },
          optInStatus: {
            type: 'string',
            enum: ['confirmado', 'sin_confirmar', 'de_baja'],
            description: 'Nuevo estado de consentimiento.',
          },
          addTagName: {
            type: 'string',
            description: 'Nombre de etiqueta a asignar (se crea si no existe).',
          },
        },
        required: ['contactIdentifier'],
      },
      requiredPermissions: ['crm:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const res = await updateCrmContactForAgent(ctx.prisma, {
          storeId: ctx.storeId,
          contactIdentifier: args.contactIdentifier,
          name: args.name,
          email: args.email,
          notes: args.notes,
          optInStatus: args.optInStatus,
          addTagName: args.addTagName,
          actorLabel: ctx.actorLabel,
        });
        if (!res) {
          return {
            success: false,
            summary: `No se encontró el contacto "${args.contactIdentifier}".`,
            error: 'CONTACT_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: res,
          summary: `Contacto "${res.name || res.phone}" actualizado (${res.changedFields.join(', ') || 'sin cambios'}).`,
          affectedIds: [res.id],
        };
      },
    },
    {
      name: 'crm_list_segments_and_tags',
      description: 'Lista las etiquetas y segmentos de clientes configurados en el CRM.',
      inputSchema: crmListSegmentsAndTagsToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {},
      },
      requiredPermissions: ['crm:read'],
      isMutating: false,
      execute: async (ctx) => {
        const data = await listCrmSegmentsAndTags(ctx.prisma, ctx.storeId);
        return {
          success: true,
          data,
          summary: `${data.tags.length} etiqueta(s) y ${data.segments.length} segmento(s) disponibles.`,
        };
      },
    },
  ],
  emits: ['contact.updated'],
  subscribesTo: {},
};
