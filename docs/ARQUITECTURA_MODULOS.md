# FASE 2 — Arquitectura Modular: Contrato, Registro, EventBus y Feature Flags

> **Estado actual**: Diseño base creado en `server/core/` (`types.ts`, `eventBus.ts`, `featureFlags.ts`, `registry.ts`, `index.ts`) **sin modificar ni mover código existente** de `server.ts`, routers ni frontend. La aplicación conserva 100% su comportamiento previo.

---

## 1. Objetivo de `server/core/`

Establecer un núcleo liviano y tipado para que cada dominio funcional de la plataforma (Catálogo, Promociones, Pedidos, Caja, CRM, Campañas, Chatbot, Mi Web, Envíos/Pagos, Reportes, Planes, Admin SaaS) funcione como un **bloque independiente** capaz de:

1. Exponer **servicios puros** reutilizables por Express, tareas programadas y webhooks.
2. Declarar **herramientas (`tools`)** autodescriptivas y seguras por permisos multi-tenant para que el agente IA consulte información real y ejecute acciones solicitadas por el dueño.
3. Comunicarse sin acoplamiento fuerte mediante **eventos de dominio tipados (`TypedDomainEventBus`)**, garantizando que la falla de un suscriptor nunca tumbe al emisor.
4. Activarse o restringirse por tienda y plan usando **`PlanConfig`**, **`Subscription`**, **`SaasSetting`** y los toggles de **`ChatbotConfig`**, sin crear tablas nuevas innecesarias.

---

## 2. Contrato `PlatformModule` (`server/core/types.ts`)

Todo módulo debe exportar un objeto que implemente `PlatformModule<TServices>`:

| Propiedad | Tipo | Descripción |
|---|---|---|
| `key` | `string` | Identificador único estable (`'catalog'`, `'orders'`, `'promotions'`, etc.). |
| `name` | `string` | Nombre legible para panel de módulos, logs y UI. |
| `description` | `string` | Texto claro en lenguaje natural para que el agente IA entienda qué hace el módulo, qué entidades gobierna y cuándo invocarlo. |
| `version` | `string` | Versión SemVer del contrato del módulo (ej. `'1.0.0'`). |
| `requiresPlan` | `PlanTierKey \| PlanTierKey[] \| null` | Plan mínimo según `PlanConfig.planKey` (`'gratuito' \| 'inicial' \| 'comercial' \| 'premium'`) o `null` si aplica desde gratuito. |
| `featureFlagKey` | `string?` | Clave opcional para exclusiones en `PlanConfig.features` (`!<featureFlagKey>`) o flags SaaS. |
| `defaultEnabled` | `boolean?` | Estado por defecto si pasa el chequeo de plan (default: `true`). |
| `permissions` | `ModulePermission[]` | Permisos granulares que utiliza o requiere el módulo (ej. `'catalog:read'`, `'catalog:write'`). |
| `services` | `Record<string, Function>` | Funciones de dominio puras (reciben `prisma` / `storeId`, sin depender de `req`/`res` Express). |
| `tools` | `ModuleToolDefinition[]` | Herramientas invocables por el agente IA: `name`, `description`, `parameters` (JSON Schema), `requiredPermissions`, `isMutating`, `requiresConfirmation`, `execute(ctx, args)`. |
| `emits` | `DomainEventName[]` | Lista declarativa de eventos de dominio que el módulo emite. |
| `subscribesTo` | `Partial<Record<DomainEventName, Handler>>` | Suscripciones a eventos de otros módulos; se conectan automáticamente al registrar el módulo. |
| `onRegister` | `({ eventBus }) => void \| Promise<void>` | Hook opcional ejecutado al momento del registro. |

### Contexto Multi-Tenant (`ModuleExecutionContext`)
Toda `tool.execute(ctx, args)` recibe obligatoriamente:
- `storeId`, `storeUsername`, `userId`
- `actorRole`: `'owner' | 'member' | 'chatbot_agent' | 'public_customer' | 'admin' | 'system'`
- `actorLabel` (para bitácoras de auditoría e historial)
- `prisma`, `planKey`, `grantedPermissions`, `activeModuleKeys`

---

## 3. Registro Central (`server/core/registry.ts`)

`PlatformModuleRegistry` (instancia global `moduleRegistry`) mantiene el mapa de módulos registrados y ofrece:

- **`register(moduleDef)`**: valida el contrato (`key`, `name`, `description`, `version`), registra el módulo y conecta automáticamente cada entrada de `moduleDef.subscribesTo` en `domainEventBus` con identificador `module:<key>`.
- **`listModulesForStore(prisma, storeId)` / `getActiveModulesForStore(prisma, storeId)`**: evalúa qué módulos están activos para esa tienda específica combinando plan, toggles de tienda y overrides.
- **`getAgentCatalogForStore(prisma, storeId)`**: produce un manifiesto listo para el motor de IA con la descripción de los módulos activos y sus `tools` habilitadas (filtrando automáticamente herramientas de módulos inactivos o no incluidos en el plan).
- **`executeToolForStore(...)`**: verifica que el módulo dueño de la tool esté activo para `storeId` y valida `requiredPermissions` antes de ejecutar `tool.execute`.

---

## 4. Bus de Eventos Tipado (`server/core/eventBus.ts`)

`TypedDomainEventBus` (instancia global `domainEventBus`) implementa un bus tipado sobre `DomainEventMap`:

### Eventos iniciales definidos
1. `product.price_changed` — cambios unitarios o masivos de precio en producto o variante.
2. `product.stock_changed` — altas, bajas, ajustes manuales o reservas por pedido.
3. `order.created` — pedido nuevo desde Mi Web, Caja POS, panel manual o Chatbot IA.
4. `order.status_changed` — transiciones de estado/etapa (`workflowStage`).
5. `promotion.activated` — activación o creación activa de una promoción/cupón.
6. `contact.updated` — alta, edición, opt-in o merge de `StoreCustomer`.
7. `agent.config_changed` — cambios en borrador, publicación de snapshot, reglas de pausa o canal.

### Garantía de aislamiento de fallos
`emit()` ejecuta a todos los suscriptores con `Promise.all` envuelto en `try/catch`:
- Si un suscriptor lanza una excepción síncrona o rechaza una promesa, **el error se captura, se contabiliza en `getMetrics().recentErrors` y se registra en consola**, pero **el emisor continúa sin lanzar error** y los demás suscriptores completan su ejecución normalmente.
- Devuelve `DomainEventEmitResult` (`{ eventId, eventName, delivered, failed, errors }`) para trazabilidad y pruebas.

---

## 5. Feature Flags sin Tablas Nuevas (`server/core/featureFlags.ts`)

La resolución `resolveStorePlanSnapshot` + `evaluateModuleFeatureFlag` usa exclusivamente modelos existentes en `prisma/schema.prisma`:

1. **Override en runtime** (`setRuntimeModuleOverride`) — útil para despliegues progresivos (*canary*) y pruebas.
2. **`SaasSetting`** (`id = 'default'`) — soporta kill-switches globales (`module:<key>`) dentro de metadata JSON sin alterar columnas de producción.
3. **`Subscription` + `PlanConfig`** (`planKey`: `'gratuito' | 'inicial' | 'comercial' | 'premium'`, `planIsActive`, `isCancelled`, `planExpiryDate`, `features`) — valida jerarquía de plan contra `module.requiresPlan` (si la suscripción venció o fue cancelada, degrada automáticamente a `'gratuito'`).
4. **Toggles por tienda en `ChatbotConfig`** (`sellerActive`, `showCampaignsModule`, `showMiWebModule`) — conserva 100% la compatibilidad con el panel *"Tu equipo"* ya existente (`PATCH /api/campaigns/team-modules`).

> Incluye caché en memoria de corta duración (15s) con `invalidateStoreFeatureFlagsCache(storeId)` para evitar lecturas redundantes por request.

---

## 6. Cómo Agregar un Módulo Nuevo en 4 Pasos

Ejemplo ilustrativo: agregar un módulo nuevo **`loyalty` (Programa de Puntos / Fidelización)** sin romper ningún módulo actual.

### Paso 1: Crear la carpeta del módulo y sus servicios puros
Crea `server/modules/loyalty/loyaltyService.ts` con funciones que reciban `prisma` y `storeId` (nunca `req`/`res`):

```ts
import type { PrismaClient } from '@prisma/client';

export async function getCustomerPoints(prisma: PrismaClient, storeId: string, customerId: string) {
  // Consulta multi-tenant filtrada siempre por storeId
  return { storeId, customerId, points: 120 };
}
```

### Paso 2: Declarar el contrato `PlatformModule` y sus tools IA
Crea `server/modules/loyalty/index.ts`:

```ts
import type { PlatformModule } from '../../core';
import { getCustomerPoints } from './loyaltyService';

export const loyaltyModule: PlatformModule = {
  key: 'loyalty',
  name: 'Fidelización y Puntos',
  description:
    'Administra puntos acumulados por compras de clientes y canjes de recompensas. Úsalo cuando el dueño o cliente pregunte por saldo de puntos o beneficios.',
  version: '1.0.0',
  requiresPlan: 'comercial', // Disponible desde PLAN_COMERCIAL y PLAN_PREMIUM
  permissions: ['crm:read', 'orders:read'],
  services: {
    getCustomerPoints,
  },
  tools: [
    {
      name: 'loyalty_get_customer_points',
      description: 'Consulta los puntos acumulados de un cliente de la tienda.',
      parameters: {
        type: 'object',
        properties: {
          customerId: { type: 'string', description: 'ID del cliente en StoreCustomer' },
        },
        required: ['customerId'],
      },
      requiredPermissions: ['crm:read'],
      isMutating: false,
      execute: async (ctx, args) => {
        const res = await getCustomerPoints(ctx.prisma, ctx.storeId, args.customerId);
        return {
          success: true,
          data: res,
          summary: `El cliente tiene ${res.points} puntos acumulados.`,
        };
      },
    },
  ],
  emits: [],
  subscribesTo: {
    // Escucha pedidos creados sin acoplar el módulo de Pedidos
    'order.created': async (payload) => {
      // Si falla aquí, el EventBus aísla el error y el pedido sigue creado normalmente
      if (payload.isTestOrder || !payload.customerId) return;
      console.log(`[loyalty] Evaluar puntos para pedido ${payload.orderId}`);
    },
  },
};
```

### Paso 3: Registrar el módulo en el arranque del servidor
En el punto central de registro (`server/modules/index.ts`, a crear en Fase 3):

```ts
import { moduleRegistry } from '../core';
import { loyaltyModule } from './loyalty';

moduleRegistry.register(loyaltyModule);
```

### Paso 4: Exponer endpoints HTTP (opcional) y dejar que el Agente IA lo descubra solo
Si el módulo requiere rutas REST, crea su router fino llamando a `loyaltyModule.services.*` (verificando `moduleRegistry.isModuleActiveForStore(prisma, storeId, 'loyalty')`).
El agente IA **no requiere cambios manuales**: `moduleRegistry.getAgentCatalogForStore(prisma, storeId)` incluirá automáticamente al módulo `loyalty` y su tool `loyalty_get_customer_points` únicamente en tiendas con plan Comercial/Premium.

---

## 7. Próximo Paso (Esperando Aprobación)

Con `server/core/` listo y verificado, el siguiente paso (**Fase 3**) será migrar progresivamente los módulos existentes de `server.ts` y routers actuales a `server/modules/<modulo>/` **uno por uno**, usando el patrón expandir/contraer y sin alterar el comportamiento de ningún endpoint ni pantalla.
