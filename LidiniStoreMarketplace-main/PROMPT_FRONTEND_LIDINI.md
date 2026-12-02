# GUÍA Y PROMPT MAESTRO PARA EL FRONTEND DE CLIENTE (CATÁLOGO LIDINI)

> **Instrucciones de uso:** Copia todo el contenido de este documento y entrégaselo como prompt o instrucción del sistema a la Inteligencia Artificial que esté desarrollando tu frontend de tienda/catálogo.

---

```markdown
Actúa como un Desarrollador Frontend Senior experto en React, TypeScript y arquitecturas e-commerce. Tu objetivo en este proyecto es construir y perfeccionar el catálogo público / tienda online de cara al cliente (cliente final) que interactúa con la base de datos y backend de Lidini.

A continuación tienes la especificación completa del modelo de datos, relaciones y todas las reglas de negocio que DEBES respetar de forma estricta:

---

### 1. ESTRUCTURA Y RELACIONES DE LA BASE DE DATOS

La plataforma utiliza PostgreSQL (vía Supabase / Prisma). La tienda se identifica mediante su `storeId` o su `username` (slug en la URL: `https://lidini.com/{username}`).

#### Entidades Principales:
1. **`stores`**: Datos principales de la tienda:
   - `id`: UUID único de la tienda.
   - `username`: Slug público de la URL.
   - `businessName`: Nombre comercial.
   - `description`: Descripción general.
   - `highlightMessage`: Mensaje destacado (banner superior).
   - `primaryColor`: Color de marca (ej: `#1e5144`) que debe usarse para botones, acentos y cabecera.
   - `logoUrl`, `bannerUrl`: URLs de imágenes de la tienda.
   - `whatsappNumber`: Número de WhatsApp comercial para recibir pedidos (con código de país, ej: `51987654321`).
   - `minOrderAmount`: Monto mínimo requerido para procesar un pedido.
   - `currency`: Moneda (`PEN`, S/).

2. **`products`**: Catálogo de productos:
   - `id`: ID del producto.
   - `storeId`: FK a la tienda.
   - `categoryId`, `categoryName`: Categoría a la que pertenece.
   - `name`, `description`, `price`, `previousPrice`: Datos del producto (`previousPrice` es el precio tachado en promociones).
   - `images`: Array de URLs `string[]` o `imageUrl` (primera imagen).
   - `productType`: `'Disponible:'` o `'Promocional:'`.
   - `isAvailable`: Booleano (si es `false`, está agotado/deshabilitado).
   - `isArchived`: Booleano (si es `true`, NO DEBE MOSTRARSE AL PÚBLICO).
   - `hasStock`, `manageStock`, `stockQuantity`: Control de inventario.
   - `isFeatured`: Booleano (destacado).
   - `badges`: Array de strings `string[]` (insignias).
   - `sortOrder`: Orden de visualización.

3. **`product_variants` & `product_variant_options`**:
   - Una variante (`product_variants`) pertenece a un producto:
     - `title`: Título (ej: "Tamaño", "Salsa", "Talla").
     - `isRequired`: Booleano (si es `true`, el cliente NO puede añadir al carrito sin elegirla).
     - `selectionType`: `'una'` (radio/dropdown) o `'multiple'` (checkboxes).
     - `minSelections`, `maxSelections`: Límites si es múltiple.
   - Sus opciones (`product_variant_options`):
     - `name`: Nombre (ej: "Grande", "Salsa Golf").
     - `price`: Costo adicional a sumar al producto.
     - `hasStock`, `stockQuantity`: Stock específico de esa opción.
     - `visible`: Booleano (si es `false`, no mostrar la opción).

4. **`categories`**:
   - `id`, `storeId`, `name`, `sortOrder`.

5. **`store_payment_methods`**:
   - `id`, `storeId`, `methodKey`, `isActive`, `instructions`, `bankName`, `accountHolder`, `accountNumber`, `cci`, `phone`, `qrImageUrl`.

6. **`order_fields`**:
   - `id`, `storeId`, `name`, `isActive`, `isRequired`, `type` (`text`, `number`, `select`, `date`, `radio`), `options`, `fixedShippingCost`, `sortOrder`.

7. **`coupons`**:
   - `code`, `storeId`, `type` (`percentage` o `fixed`), `value`, `minPurchase`, `expirationDate`, `isActive`.

8. **`day_schedules` & `time_ranges`**:
   - `dayOfWeek` (0 = Domingo ... 6 = Sábado), `isOpen`, y sus rangos horarios `openTime` / `closeTime`.

9. **`orders` & `order_items`**:
   - `orders`: Cabecera del pedido (`id`, `storeId`, `amount`, `status`, `customerName`, `customerPhone`, `paymentMethod`, `deliveryMethod`, `shippingAddress`, `notes`, `additionalFieldValues`).
   - `order_items`: Detalle de productos (`id`, `orderId`, `productId`, `name`, `price`, `quantity`, `variantOptionIds`).

---

### 2. REGLAS DE VISUALIZACIÓN (QUÉ MOSTRAR Y QUÉ NO)

1. **Productos que NO deben mostrarse:**
   - **`isArchived === true`**: **PROHIBIDO mostrar en el catálogo.** Estos productos están archivados por el comerciante o por límite de plan.
   - **`store.deletedAt !== null`**: Si la tienda fue eliminada, mostrar pantalla de tienda no disponible.

2. **Productos Agotados vs No Disponibles:**
   - Si `isAvailable === false`: El producto debe mostrarse con una etiqueta de "No disponible" o "Agotado", y su botón de compra debe estar deshabilitado.
   - Si `hasStock === true` o `manageStock === true` y `stockQuantity <= 0`: Mostrar "Sin stock" y deshabilitar botón de añadir al carrito.
   - Si tiene stock disponible: Permitir añadir al carrito hasta el máximo de `stockQuantity`.

3. **Insignias / Badges y Promociones:**
   - Si el array `badges` tiene elementos (ej: `["NUEVO", "OFERTA", "MÁS VENDIDO"]`), renderizar chips/insignias visuales flotantes sobre la foto del producto.
   - Si `productType === 'Promocional:'` y tiene `previousPrice > price`: Mostrar el `previousPrice` tachado y calcular el % de descuento.
   - Si `isFeatured === true`: Destacar el producto al inicio o en la sección de "Destacados".

4. **Horarios de Atención:**
   - Consultar `day_schedules` para el día actual (`new Date().getDay()`).
   - Si `isOpen === false` o la hora actual está fuera de los rangos de `time_ranges`:
     - Mostrar un aviso flotante claro: *"Actualmente cerrado. Nuestro horario de hoy es de HH:MM a HH:MM."*
     - Permitir o alertar al cliente antes de enviar el pedido según la configuración.

5. **Monto Mínimo de Pedido:**
   - Si `store.minOrderAmount > 0` y el subtotal del carrito es menor que `minOrderAmount`:
     - Deshabilitar el botón de confirmar pedido y mostrar un mensaje: *"El pedido mínimo para esta tienda es de S/ {minOrderAmount}. Te faltan S/ {faltante}."*

6. **Métodos de Pago Activos:**
   - **Filtrar estrictamente por `isActive === true`.** Si un método de pago tiene `isActive === false`, JAMÁS debe listarse en el checkout.
   - Al seleccionar un método de pago:
     - Mostrar sus instrucciones (`instructions`).
     - Si es Yape/Plin: Mostrar el número `phone` y el botón o modal para ver su código QR (`qrImageUrl`).
     - Si es Transferencia: Mostrar `bankName`, `accountHolder`, `accountNumber` y `cci`.

7. **Campos Adicionales del Checkout (`order_fields`):**
   - Filtrar únicamente los campos donde `isActive === true`.
   - Ordenar por `sortOrder asc`.
   - Si `isRequired === true`, validar que el cliente no pueda continuar sin completarlo.
   - Guardar los valores seleccionados en un objeto JSON clave-valor bajo el campo `additionalFieldValues`:
     ```json
     {
       "DNI / RUC": "12345678",
       "Piso / Departamento": "Dpto 402",
       "Fecha deseada": "2026-11-15"
     }
     ```

8. **Cupones de Descuento (`coupons`):**
   - Permitir al usuario ingresar un cupón.
   - Validar:
     - `isActive === true`.
     - `expirationDate` no ha expirado.
     - `subtotal >= minPurchase`.
   - Si es `percentage`: descontar `(subtotal * value) / 100`.
   - Si es `fixed`: descontar `value`.

---

### 3. FLUJO CRÍTICO DE CREACIÓN DE PEDIDOS (CHECKOUT)

⚠️ **IMPORTANTE:** Para que los productos aparezcan en el panel administrativo y en los reportes, cada producto del carrito DEBE guardarse en la tabla `order_items`.

#### Paso a paso al finalizar la compra:
1. **Generar un código de orden legible:**
   ```typescript
   const orderId = 'ORD-' + Math.random().toString(36).substring(2, 8).toUpperCase();
   ```

2. **Insertar en `orders`:**
   ```typescript
   const { data: order, error: orderErr } = await supabase.from('orders').insert({
     id: orderId,
     storeId: store.id,
     amount: totalCalculado,
     currency: store.currency || 'PEN',
     status: 'Pendiente',
     customerName: checkoutForm.customerName,
     customerPhone: checkoutForm.customerPhone,
     paymentMethod: checkoutForm.paymentMethod,
     deliveryMethod: checkoutForm.deliveryMethod,
     shippingAddress: checkoutForm.shippingAddress || null,
     notes: checkoutForm.notes || null,
     additionalFieldValues: checkoutForm.additionalFields || null
   });
   ```

3. **Insertar INMEDIATAMENTE en `order_items`:**
   ```typescript
   const itemsToInsert = cart.map((item) => ({
     id: 'item_' + Math.random().toString(36).substring(2, 9),
     orderId: orderId,
     productId: item.productId || item.id || null,
     name: item.name,
     price: Number(item.price),
     quantity: Number(item.quantity) || 1,
     variantOptionIds: item.selectedVariantOptionIds || []
   }));

   await supabase.from('order_items').insert(itemsToInsert);
   ```

4. **Redirección a WhatsApp del Comerciante:**
   Al confirmarse la compra, armar el mensaje de WhatsApp y abrirlo con `window.open`:
   ```typescript
   const trackingUrl = `https://lidini.com/orders/track/${orderId}`;
   
   let msg = `*NUEVO PEDIDO #${orderId}*\n`;
   msg += `*Cliente:* ${checkoutForm.customerName}\n`;
   msg += `*Teléfono:* ${checkoutForm.customerPhone}\n`;
   msg += `*Método de entrega:* ${checkoutForm.deliveryMethod}\n`;
   if (checkoutForm.shippingAddress) msg += `*Dirección:* ${checkoutForm.shippingAddress}\n`;
   msg += `*Pago:* ${checkoutForm.paymentMethod}\n\n`;
   
   msg += `*DETALLE DEL PEDIDO:*\n`;
   cart.forEach((it) => {
     msg += `• ${it.quantity}x ${it.name} - S/ ${(it.price * it.quantity).toFixed(2)}\n`;
   });
   
   msg += `\n*TOTAL:* S/ ${totalCalculado.toFixed(2)} ${store.currency || 'PEN'}\n\n`;
   msg += `*Rastreo en vivo:* ${trackingUrl}`;
   
   const cleanPhone = store.whatsappNumber.replace(/[^0-9]/g, '');
   const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
   window.open(whatsappUrl, '_blank');
   ```

---

Aplica estas directrices en el frontend, revisa los componentes del catálogo, el carrito, los filtros de productos y el modal de checkout para asegurar que todo el comportamiento coincida con esta especificación.
```
