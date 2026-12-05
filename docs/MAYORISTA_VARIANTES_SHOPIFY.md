# Guía de Implementación: Módulo Mayorista con Variantes y SKUs (Modelo Shopify en 2 Capas)

Este documento detalla cómo implementar en todo el proyecto **Lidini** el esquema mayorista inspirado en Shopify B2B, manteniendo **100% de compatibilidad retroactiva** con los productos y tramos actuales.

---

## 1. Arquitectura Conceptual (Sistema en 2 Capas)

Actualmente en Lidini, cuando aplica un tramo mayorista (`ProductWholesaleTier`), el precio fijo del tramo (`unitPrice`) reemplaza por completo el precio del producto e ignora los precios de variantes/SKUs (`server/modules/orders/ordersService.ts`).

El modelo en 2 capas resuelve esto sin complicar la interfaz para productos simples:

| Capa | Alcance | Cuándo se usa | Comportamiento |
| --- | --- | --- | --- |
| **Capa 1: Regla general del producto** | Todo el producto (`Product` + `ProductWholesaleTier`) | Caso por defecto (90% de productos) | Permite elegir tramos en **`% de descuento`** (respeta automáticamente precios distintos por variante/SKU) o en **`Precio fijo`**. |
| **Capa 2: Excepción por Variante / SKU** | Combinación específica (`ProductSku`) | Solo cuando un SKU cuesta distinto y necesita sus propios precios fijos/tramos | Si el SKU tiene tramos propios, **sobrescribe** a la regla del producto; si no tiene, **hereda** la Capa 1. |

### Regla de Precedencia en Tiempo de Cálculo

Para cualquier ítem del carrito/pedido (`productId`, `skuId?`, `variantOptionIds[]`, `quantity`):

1. **Resolver precio unitario minorista base de la línea (`retailUnitPrice`)** usando `resolveHybridVariantUnitPrice()` en `lib/variantPricing.ts` (SKU combinado > opciones modificadoras > precio base del producto).
2. **Validar reglas de cantidad** (si `store.moduleMayoristas === true` y no es pedido de prueba):
   - **Cantidad evaluada (`effectiveQty`)**:
     - Si `product.wholesaleSumVariants === true`: suma de unidades del mismo `productId` en el pedido.
     - Si `product.wholesaleSumVariants === false`: cantidad de esa línea/SKU específico.
   - **Pedido mínimo (`wholesaleMinQuantity`)**: `effectiveQty >= wholesaleMinQuantity`.
   - **Múltiplos / Incrementos (`wholesaleStepQuantity`, opcional)**: `quantity % wholesaleStepQuantity === 0` (o sobre `effectiveQty` si el negocio vende por cajas surtidas).
3. **Seleccionar la fuente de tramos aplicable**:
   - Si el ítem corresponde a un `ProductSku` que tiene al menos 1 tramo propio configurado → usar **tramos del SKU** (evaluados normalmente sobre la cantidad de ese SKU, o según `wholesaleSumVariants`).
   - En caso contrario → usar **tramos generales del producto**.
4. **Aplicar el mejor tramo** (`minQuantity <= evalQty`, tomando el mayor `minQuantity` que cumpla):
   - Si `discountType === 'percent'`:
     ```ts
     unitPrice = round2(retailUnitPrice * (1 - discountPercent / 100))
     ```
     *(Al aplicarse sobre `retailUnitPrice`, cada versión, talla o material mantiene su diferencia real de precio).*
   - Si `discountType === 'fixed'`:
     ```ts
     unitPrice = round2(tier.unitPrice)
     ```
   - Si no alcanza ningún tramo, conserva `retailUnitPrice`.

---

## 2. Mapa de Cambios por Capa del Proyecto

### 2.1 Base de Datos (`prisma/schema.prisma`)

1. **En `model Product`**:
   - Agregar `wholesaleStepQuantity Int @default(1)` para soportar múltiplos/incrementos (ej. vender de 6 en 6).
2. **En `model ProductWholesaleTier`**:
   - Agregar tipo de descuento y porcentaje manteniendo `unitPrice` para retrocompatibilidad:
     ```prisma
     enum WholesaleDiscountType {
       fixed
       percent
     }
     ```
     - `discountType WholesaleDiscountType @default(fixed)`
     - `discountPercent Decimal? @db.Decimal(5, 2)`
     - *(Opcional si unificas en una sola tabla)* `skuId String?` con relación a `ProductSku` (`onDelete: Cascade`), **o bien** crear una tabla separada `ProductSkuWholesaleTier` para mantener intacto el índice único `@@unique([productId, minQuantity])` y los `ON CONFLICT` actuales.
3. **Recomendación limpia: `model ProductSkuWholesaleTier`** (evita migraciones riesgosas sobre `@@unique([productId, minQuantity])`):
   ```prisma
   model ProductSkuWholesaleTier {
     id              String                @id @default(dbgenerated("gen_random_uuid()"))
     productSkuId    String
     minQuantity     Int
     discountType    WholesaleDiscountType @default(fixed)
     unitPrice       Decimal               @default(0.00) @db.Decimal(10, 2)
     discountPercent Decimal?              @db.Decimal(5, 2)
     sortOrder       Int                   @default(0)
     createdAt       DateTime              @default(now())
     updatedAt       DateTime              @updatedAt
     productSku      ProductSku            @relation(fields: [productSkuId], references: [id], onDelete: Cascade)

     @@unique([productSkuId, minQuantity])
     @@index([productSkuId, sortOrder])
     @@map("product_sku_wholesale_tiers")
   }
   ```
   - En `model ProductSku`: agregar `wholesaleTiers ProductSkuWholesaleTier[]`.
   - Verificar políticas **RLS** en Supabase/PostgreSQL para `product_sku_wholesale_tiers` (mismo patrón que `product_wholesale_tiers` validando ownership vía `product_skus -> products -> stores`).

---

### 2.2 Lógica Compartida (`lib/wholesalePricing.ts`)

Crear un módulo puro en `lib/wholesalePricing.ts` (análogo a `lib/variantPricing.ts`) consumible tanto por frontend (`src/`) como por backend (`server/`):

- **Entradas**:
  - `isWholesaleEnabled: boolean`
  - `product`: `{ id, name, price, wholesaleMinQuantity, wholesaleStepQuantity, wholesaleMinMessage, wholesaleSumVariants, wholesaleTiers }`
  - `matchedSku`: `{ id, price, wholesaleTiers? } | null`
  - `retailUnitPrice`: resultado de `resolveHybridVariantUnitPrice(...)`
  - `lineQuantity`: cantidad de la línea
  - `productTotalQuantity`: suma de cantidades de ese `productId` en el carrito/pedido
- **Salidas**:
  - `validation`: `{ ok: boolean; error?: string }` (mínimo + múltiplo/incremento)
  - `unitPrice: number`
  - `wholesaleApplied: boolean`
  - `appliedSource: 'sku' | 'product' | null`
  - `appliedTier`: `{ minQuantity, discountType, unitPrice, discountPercent } | null`

> **Por qué centralizar en `lib/`**: evita divergencias entre lo que muestra la tienda/cotizador/Caja y lo que cobra y valida `ordersService.ts` en el servidor.

---

### 2.3 Backend — Catálogo (`server/modules/catalog/`)

| Archivo | Cambios necesarios |
| --- | --- |
| `catalogService.ts` | - Normalizar `wholesaleStepQuantity` (`>= 1`, entero).<br>- Validar `wholesaleTiers[]`: aceptar `discountType` (`'fixed' \| 'percent'`), validar `discountPercent` en `(0, 99.99]` cuando sea `'percent'`, y `unitPrice >= 0` cuando sea `'fixed'`.<br>- Validar `skus[].wholesaleTiers` con la misma lógica al sincronizar SKUs. |
| `catalogRepo.ts` | - Incluir `wholesaleStepQuantity` en el `INSERT`/`UPDATE`/`UPSERT` de `products`.<br>- Actualizar `syncProductPostOpsInRepo` (`product_wholesale_tiers`) para persistir `discountType` y `discountPercent`.<br>- Sincronizar `product_sku_wholesale_tiers` (por cada SKU recibido con `wholesaleTiers`, o borrar cuando el SKU se elimine).<br>- Incluir `wholesaleTiers` dentro de `skus` en todas las consultas de lectura (`include` / `select`). |

---

### 2.4 Backend — Órdenes y Preview (`server/modules/orders/`)

| Archivo | Cambios necesarios |
| --- | --- |
| `ordersRepo.ts` | En los queries que cargan productos para crear o previsualizar pedidos, incluir `wholesaleStepQuantity` en `Product` y `wholesaleTiers` dentro de `skus` + `discountType` / `discountPercent` en `wholesaleTiers`. |
| `ordersService.ts` | Reemplazar los dos bloques duplicados de cálculo mayorista (en **creación de orden** ~líneas 1421–1530 y en **preview de orden** ~líneas 2427–2538) por una llamada única al helper `resolveWholesaleLinePricing(...)` de `lib/wholesalePricing.ts`. |

---

### 2.5 Backend — Storefront API v1, MCP y Chatbot WhatsApp

1. **Storefront API (`server/modules/storefront_api/`)**:
   - `storefrontApiRepo.ts`: seleccionar `wholesaleStepQuantity`, `discountType`, `discountPercent` y `skus.wholesaleTiers`.
   - `storefrontApiService.ts`: exponer esos campos en `GET /api/storefront/v1/products` y `GET /api/storefront/v1/products/:id`.
   - `storefrontSkillTemplate.ts`: actualizar la documentación del endpoint para informar al integrador externo cómo calcular `% de descuento` sobre la variante/SKU y las sobrescrituras por SKU.
2. **MCP (`server/modules/mcp/mcpRepo.ts` y `mcpService.ts`)**:
   - Incluir `wholesaleStepQuantity`, `discountType`, `discountPercent` y `skus[].wholesaleTiers` en las respuestas de catálogo.
3. **Chatbot WhatsApp IA (`server/chatbot/storeContext.ts` y `aiEngine.ts`)**:
   - `storeContext.ts`: mapear `wholesaleStepQuantity`, `discountType`, `discountPercent` y `skus[].wholesaleTiers` en `ChatbotStoreProduct`.
   - `aiEngine.ts` / prompt de contexto: formatear explícitamente los tramos para el modelo (ej. `"Desde 12 uds: -15% sobre cada variante"` o `"Versión Pro desde 12 uds: S/ 140.00"`) para que el bot nunca cotice un precio fijo único cuando el tramo es porcentual o tiene excepción por SKU.

---

### 2.6 Frontend (`src/`)

| Archivo | Cambios necesarios |
| --- | --- |
| `src/types.ts` | - Extender `ProductWholesaleTier`:<br>  `discountType?: 'fixed' \| 'percent';`<br>  `discountPercent?: number;`<br>- Extender `Product`: `wholesaleStepQuantity?: number;`<br>- Extender `ProductSku`: `wholesaleTiers?: ProductWholesaleTier[];` |
| `src/services/storeService.ts` | - Mapear `wholesaleStepQuantity`, `discountType`, `discountPercent` y `skus[].wholesaleTiers` al hidratar desde API y en el fallback directo de Supabase (`product_wholesale_tiers`, `product_sku_wholesale_tiers`).<br>- Al guardar un producto por fallback Supabase, sincronizar también `product_sku_wholesale_tiers`. |
| `src/views/AddProductDrawer.tsx` | - En el bloque **Precios por volumen / Tramos mayoristas**:<br>  1. Añadir selector segmentado por tramo (o global en la sección): **`% Descuento`** \| **`Precio fijo`**.<br>  2. Si hay variantes combinables con precios distintos y se usa `Precio fijo` + `Sumar variantes`, mostrar una breve nota sugerida: *"¿Tus variantes valen distinto? Usa % de descuento o configura excepciones en Variantes → Combinaciones."*<br>  3. En la sección **Pedido mínimo**, agregar input opcional **Múltiplos de compra** (`wholesaleStepQuantity`, ej. `1` = libre, `6` = de 6 en 6). |
| `src/views/ProductVariantsPage.tsx` | - En la tabla/lista de **Combinaciones (`skus`)**:<br>  - Mostrar indicador por fila: `Hereda regla general` vs `N tramos propios`.<br>  - Botón/Popover por SKU para definir **tramos propios** (`minQuantity`, `fixed \| percent`, valor) solo en los SKUs que cuesten distinto.<br>  - Incluir botón `"Restablecer a regla general"` (vacía `sku.wholesaleTiers`). |
| `src/views/ProductsView.tsx` y `src/views/CajaView.tsx` | - Si Caja / POS o vista previa de catálogo muestran precios por volumen, reutilizar `lib/wholesalePricing.ts` para mantener paridad exacta con el backend. |

---

## 3. Plan de Despliegue Recomendado por Fases

Para minimizar riesgo en producción y no afectar tiendas activas:

1. **Fase 1 — Tramos en `%` + `Precio fijo` + Utilidad Compartida**
   - Migración Prisma: `WholesaleDiscountType` (`default fixed`), `discountPercent`.
   - Crear `lib/wholesalePricing.ts` e integrarlo en `ordersService.ts`.
   - Actualizar `catalogService.ts` / `catalogRepo.ts` y `AddProductDrawer.tsx`.
   - *Resultado inmediato*: las tiendas con variantes de distintos precios ya pueden usar **"Sumar variantes"** con **`% de descuento`** de forma exacta.
2. **Fase 2 — Excepciones por SKU (`ProductSkuWholesaleTier`)**
   - Migración Prisma + RLS de `product_sku_wholesale_tiers`.
   - Integrar persistencia en `catalogRepo.ts` / `storeService.ts` y editor por SKU en `ProductVariantsPage.tsx` (sección Combinaciones).
   - Activar resolución por SKU en `lib/wholesalePricing.ts`.
3. **Fase 3 — Múltiplos (`wholesaleStepQuantity`) y Canales Externos**
   - Agregar `wholesaleStepQuantity` en `Product`, `AddProductDrawer.tsx` y validación en `lib/wholesalePricing.ts`.
   - Propagar los nuevos campos a `storefront_api`, `mcp` y `chatbot/storeContext.ts`.

---

## 4. Casos de Prueba Mínimos Antes de Pasar a Producción

- **Retrocompatibilidad**: Producto existente con `wholesaleTiers` antiguos (sin `discountType` explícito) sigue cobrando exactamente igual (`discountType = 'fixed'`).
- **Porcentaje + variantes distintas + Sumar variantes**: Producto base S/ 100, Variante A S/ 100 (7 uds) + Variante B S/ 150 (5 uds) = 12 uds combinadas con tramo `-20%` → cobra Variante A a S/ 80.00 y Variante B a S/ 120.00.
- **Sobrescritura por SKU**: Producto con regla general `-10%` desde 12 uds, y SKU "Pro" con tramo fijo propio `12 uds → S/ 130.00` → SKU "Estándar" aplica `-10%`, SKU "Pro" cobra S/ 130.00.
- **Pedido mínimo y múltiplos**: `wholesaleMinQuantity = 12`, `wholesaleStepQuantity = 6` → rechaza `10` (menor al mínimo) y rechaza `15` (no es múltiplo de 6), acepta `12` y `18`.
- **Paridad Preview vs Orden**: `previewOrder` y `createOrder` en `ordersService.ts` devuelven exactamente el mismo `unitPrice`, `wholesaleApplied` y `itemsSubtotal`.

---

## 5. Priorización Práctica, Escalabilidad y Evolución Futura

### 5.1 Qué implementar primero (mejor relación valor / complejidad)
1. **Prioridad Alta (arranque recomendado — Fase 1):** implementar **`% de descuento` + `Precio fijo`** a nivel del producto junto con `lib/wholesalePricing.ts`.
   - Resuelve de inmediato el ~80–90% de los casos reales de variantes con precios distintos y funciona de forma natural con **"Sumar variantes"**.
   - Mantiene la UI simple para el dueño de tienda y el contexto liviano para el Chatbot de WhatsApp.
2. **Bajo demanda real (Fase 2 — Excepciones por SKU):** activar solo si los comercios realmente venden variantes con márgenes incompatibles con un `%` común (como alternativa simple mientras tanto, se pueden publicar como productos separados).
3. **Bajo demanda real (Fase 3 — Múltiplos/Incrementos):** activar si los comercios venden estrictamente por cajas/paquetes cerrados (ej. de 6 en 6 o por docena).

### 5.2 Reglas de Escalabilidad Técnica
- **Costo cero en consultas para Fase 1 y 3:** `discountType`, `discountPercent` y `wholesaleStepQuantity` viven en las tablas/filas existentes y se evalúan en memoria en tiempo `O(tramos)` por ítem sin añadir `JOIN`s.
- **Modelo disperso (*sparse*) para excepciones por SKU:** en `product_sku_wholesale_tiers`, **solo se insertan filas para los SKUs que sobrescriben la regla general**. Nunca duplicar tramos en todos los SKUs si heredan del producto.
- **Protección de tokens del Chatbot IA (`server/chatbot/storeContext.ts`):** al serializar un producto para el modelo de IA, enviar la regla general del producto y listar únicamente los SKUs que tengan excepción propia (indicando que el resto hereda la regla general), evitando inflar el prompt en productos con muchas combinaciones.

### 5.3 Evolución Futura sin Reescritura (Capa 3 Opcional)
Si a futuro se requiere vender al por mayor con reglas que hoy exceden el alcance *por producto*:
- **Mezcla entre productos distintos** (ej. *"Lleva 12+ unidades combinando cualquier producto de la categoría Polos"*), o
- **Listas de precios B2B por segmento de cliente** (ej. *Mayorista Estándar* vs *Distribuidor VIP* desde CRM `ContactSegment`),

se podrá añadir una **Capa 3** encima de `lib/wholesalePricing.ts` (evaluada antes o después del tramo del producto según prioridad de tienda) sin tener que modificar la estructura de las Capas 1 y 2.

