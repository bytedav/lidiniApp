-- ============================================================================
-- LIDINI - SEED DATA PARA POSTGRESQL / SUPABASE
-- Datos de prueba para tiendas: tiendapepe, belisario, demon1
-- ============================================================================

-- 1. Usuarios
INSERT INTO "users" ("id", "email", "passwordHash", "createdAt") VALUES
('usr_demon1', 'demon1@lidini.com', 'password123', NOW()),
('usr_pepe', 'pepe@tiendapepe.com', 'password123', NOW()),
('usr_belisario', 'belisario@tienda.com', 'password123', NOW())
ON CONFLICT ("email") DO NOTHING;

-- 2. Tiendas
INSERT INTO "stores" (
  "id", "userId", "username", "businessName", "description", "category",
  "whatsappNumber", "personalPhone", "country", "email", "address",
  "highlightMessage", "keywords", "hasBusinessHours", "businessHoursTimezone",
  "facebookPage", "instagramUser", "twitterUser", "tiktokUser", "primaryColor",
  "isDarkMode", "hideDecimals", "groupingMode", "layoutBlock", "deliveryCost",
  "balance", "minOrderGeneral", "minOrderPickup", "minOrderDelivery"
) VALUES
(
  'store_demon1', 'usr_demon1', 'demon1', 'DEMON1 STORE', 'Tu tienda en línea favorita con los mejores productos de moda y calzado.',
  'Moda y Calzado', '+51 987 654 321', '+51 987 654 321', 'Perú', 'demon1@lidini.com', 'Av. Larco 456, Miraflores, Lima',
  '¡Envíos gratis por compras mayores a S/ 150!', 'ropa, zapatillas, moda, ofertas, calzado', true, 'America/Lima',
  'https://facebook.com/demon1store', '@demon1store', '@demon1store', '@demon1store', '#1e5144',
  false, false, 'colapsada', 'horizontal', 15.00, 29.60, 20.00, 10.00, 25.00
),
(
  'store_pepe', 'usr_pepe', 'tiendapepe', 'Pepe Store', 'Calidad y buenos precios en ropa y accesorios.',
  'Ropa y Accesorios', '+51 912 345 678', '+51 912 345 678', 'Perú', 'pepe@tiendapepe.com', 'Av. Arequipa 1234, Lima',
  '¡Descuentos todos los viernes!', 'ropa, accesorios, descuentos', false, 'America/Lima',
  '', '', '', '', '#2a9d8f', false, false, 'colapsada', 'horizontal', 10.00, 50.00, 0.00, 0.00, 0.00
),
(
  'store_belisario', 'usr_belisario', 'belisario', 'Bodega Belisario', 'Abarrotes y víveres frescos todos los días.',
  'Bodega y Abarrotes', '+51 998 877 665', '+51 998 877 665', 'Perú', 'belisario@tienda.com', 'Jr. Junín 567, Trujillo',
  'Atención rápida y entregas a domicilio.', 'bodega, abarrotes, viveres, trujillo', true, 'America/Lima',
  '', '', '', '', '#e76f51', false, false, 'fluida', 'vertical', 5.00, 15.00, 0.00, 0.00, 0.00
)
ON CONFLICT ("username") DO NOTHING;

-- 3. Suscripciones (1:1 con tienda)
INSERT INTO "subscriptions" ("id", "storeId", "planName", "billingCycle", "planExpiryDate", "planIsActive") VALUES
('sub_demon1', 'store_demon1', 'PLAN_COMERCIAL', 'trimestral', '31/12/2026', true),
('sub_pepe', 'store_pepe', 'PLAN_INICIAL', 'mensual', '30/11/2026', true),
('sub_belisario', 'store_belisario', 'PRUEBA_GRATUITA', 'mensual', '15/12/2026', true)
ON CONFLICT ("storeId") DO NOTHING;

-- 4. Categorías
INSERT INTO "categories" ("id", "storeId", "name") VALUES
('cat_calzado_demon1', 'store_demon1', 'Calzado'),
('cat_ropa_demon1', 'store_demon1', 'Ropa'),
('cat_accesorios_demon1', 'store_demon1', 'Accesorios'),
('cat_ropa_pepe', 'store_pepe', 'Ropa'),
('cat_abarrotes_belisario', 'store_belisario', 'Abarrotes')
ON CONFLICT ("storeId", "name") DO NOTHING;

-- 5. Productos
INSERT INTO "products" (
  "id", "storeId", "categoryId", "name", "price", "categoryName", "description",
  "imageUrl", "images", "productType", "isAvailable", "hasStock", "stockQuantity",
  "manageStock", "previousPrice", "isFeatured", "badges", "weight", "depth", "height", "width"
) VALUES
(
  'prod_demon_1', 'store_demon1', 'cat_calzado_demon1', 'demon dsjasjjdj djajdjdjjajjd kdak', 444.00, 'Calzado',
  'Zapatilla urbana exclusiva modelo Demon 2026 con suela de alto impacto y acabados reforzados.',
  'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80',
  ARRAY['https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80'],
  'Disponible:', true, true, 10, true, 500.00, true, ARRAY['NUEVO', 'DESTACADO'], '0.8kg', '30cm', '12cm', '20cm'
),
(
  'prod_demon_2', 'store_demon1', 'cat_ropa_demon1', 'demon', 444.00, 'Ropa',
  'Camiseta deportiva corte premium confeccionada en algodón pima peruano.',
  'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80',
  ARRAY['https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80'],
  'Disponible:', true, true, 25, false, NULL, false, ARRAY[]::TEXT[], '0.2kg', '25cm', '2cm', '20cm'
)
ON CONFLICT ("storeId", "name") DO NOTHING;

-- 6. Variantes de Producto
INSERT INTO "product_variants" ("id", "productId", "title", "isRequired", "selectionType", "minSelections", "maxSelections") VALUES
('var_talla_prod1', 'prod_demon_1', 'Talla', true, 'una', 1, 1),
('var_color_prod1', 'prod_demon_1', 'Color', false, 'una', 1, 1)
ON CONFLICT ("productId", "title") DO NOTHING;

-- 7. Opciones de Variante
INSERT INTO "product_variant_options" ("id", "variantId", "name", "price", "hasStock", "stockQuantity", "visible") VALUES
('opt_talla_39', 'var_talla_prod1', '39', 0.00, true, 5, true),
('opt_talla_40', 'var_talla_prod1', '40', 0.00, true, 3, true),
('opt_talla_41', 'var_talla_prod1', '41', 0.00, true, 2, true),
('opt_color_negro', 'var_color_prod1', 'Negro', 0.00, true, 6, true),
('opt_color_rojo', 'var_color_prod1', 'Rojo / Blanco', 10.00, true, 4, true)
ON CONFLICT ("variantId", "name") DO NOTHING;

-- 8. Horarios Semanales (DaySchedule)
INSERT INTO "day_schedules" ("id", "storeId", "day", "mode") VALUES
('sch_demon_lunes', 'store_demon1', 'Lunes', 'con_horarios'),
('sch_demon_martes', 'store_demon1', 'Martes', 'abierto_24h'),
('sch_demon_miercoles', 'store_demon1', 'Miercoles', 'abierto_24h'),
('sch_demon_jueves', 'store_demon1', 'Jueves', 'abierto_24h'),
('sch_demon_viernes', 'store_demon1', 'Viernes', 'abierto_24h'),
('sch_demon_sabado', 'store_demon1', 'Sabado', 'abierto_24h'),
('sch_demon_domingo', 'store_demon1', 'Domingo', 'abierto_24h')
ON CONFLICT ("storeId", "day") DO NOTHING;

-- 9. Rangos Horarios (TimeRange)
INSERT INTO "time_ranges" ("id", "scheduleId", "open", "close") VALUES
('tr_demon_lunes_1', 'sch_demon_lunes', '09:00', '18:00'),
('tr_demon_martes_1', 'sch_demon_martes', '09:00', '18:00'),
('tr_demon_miercoles_1', 'sch_demon_miercoles', '09:00', '18:00'),
('tr_demon_jueves_1', 'sch_demon_jueves', '09:00', '18:00'),
('tr_demon_viernes_1', 'sch_demon_viernes', '09:00', '18:00'),
('tr_demon_sabado_1', 'sch_demon_sabado', '09:00', '18:00'),
('tr_demon_domingo_1', 'sch_demon_domingo', '09:00', '18:00')
ON CONFLICT ("scheduleId", "open", "close") DO NOTHING;

-- 10. Campos Adicionales de Pedido (OrderField)
INSERT INTO "order_fields" ("id", "storeId", "name", "isActive", "isRequired", "description", "clientNote", "type") VALUES
('fld_nombre', 'store_demon1', 'Nombre completo', true, true, '', NULL, 'text'),
('fld_pago', 'store_demon1', 'Forma de pago', true, true, 'Esta opción podrás modificarla desde - métodos de pago -.', NULL, 'radio'),
('fld_entrega', 'store_demon1', 'Método de entrega', true, false, '', NULL, 'radio'),
('fld_direccion', 'store_demon1', 'Dirección de envío', false, false, '', NULL, 'text'),
('fld_aclaraciones', 'store_demon1', 'Aclaraciones del pedido', false, false, '', NULL, 'textarea')
ON CONFLICT ("storeId", "name") DO NOTHING;

-- 11. Métodos de Pago (StorePaymentMethod)
INSERT INTO "store_payment_methods" (
  "id", "storeId", "methodKey", "isActive", "instructions", "bankName",
  "accountHolder", "accountNumber", "cciOrAlias", "phone", "holderName",
  "adjustmentOption", "adjustmentUnit", "adjustmentAmount", "clientNote"
) VALUES
(
  'pm_cash_demon', 'store_demon1', 'cash', true, 'Pago en efectivo al recibir el pedido.',
  NULL, NULL, NULL, NULL, NULL, NULL, 'descuento', 'dolar', '', ''
),
(
  'pm_transfer_demon', 'store_demon1', 'transfer', true, NULL, 'BCP / Interbank',
  'DEMON1 TIENDA S.A.C.', '193-94827102-0-44', '0021930094827102044', NULL, NULL, 'ninguna_opcion', 'dolar', '', ''
),
(
  'pm_coord_demon', 'store_demon1', 'coordinate', true, 'Coordinar con el vendedor por WhatsApp.',
  NULL, NULL, NULL, NULL, NULL, NULL, 'ninguna_opcion', 'dolar', '', ''
),
(
  'pm_yape_demon', 'store_demon1', 'yapePlin', true, NULL, NULL, NULL, NULL, NULL,
  '+51 987 654 321', 'DEMON1 STORE', 'ninguna_opcion', 'dolar', '', ''
)
ON CONFLICT ("storeId", "methodKey") DO NOTHING;

-- 12. Cupones
INSERT INTO "coupons" ("id", "storeId", "code", "title", "description", "type", "value", "minPurchase", "expirationDate", "isActive") VALUES
('cpn_deede', 'store_demon1', 'DEEDE', 'de', 'dsds', 'percentage', 50.00, 0.00, '', true)
ON CONFLICT ("storeId", "code") DO NOTHING;

-- 13. Movimientos de Saldo (BalanceTransaction)
INSERT INTO "balance_transactions" (
  "id", "storeId", "type", "title", "amount", "bonusAmount", "totalCredit",
  "date", "status", "receiptUrl", "receiptName", "operationCode", "planName", "approvedAt"
) VALUES
('tx_1', 'store_demon1', 'recarga_yape', 'Recarga de saldo por Yape', 50.00, 0.00, 50.00, '06 Nov 2026, 08:30hs', 'pendiente_verificacion', 'https://placehold.co/400x600/png?text=Comprobante+Yape', 'comprobante_yape.jpg', '098124', NULL, NULL),
('tx_2', 'store_demon1', 'recarga_transferencia', 'Recarga de saldo BCP', 100.00, 0.00, 100.00, '05 Nov 2026, 14:15hs', 'completado', 'https://placehold.co/400x600/png?text=Voucher+BCP', 'voucher_bcp.png', '8849201', NULL, '05 Nov 2026, 14:20hs'),
('tx_3', 'store_demon1', 'pago_plan', 'Pago de Plan Comercial (Trimestral)', -70.40, NULL, NULL, '01 Nov 2026, 10:00hs', 'completado', NULL, NULL, NULL, 'Plan Comercial', '01 Nov 2026, 10:00hs')
ON CONFLICT ("id") DO NOTHING;

-- 14. Pedidos y Detalles
INSERT INTO "orders" (
  "id", "storeId", "dateStr", "amount", "currency", "status",
  "customerName", "customerPhone", "paymentMethod", "deliveryMethod",
  "shippingAddress", "notes", "additionalFieldValues"
) VALUES
(
  'DEM-3Z8ZF', 'store_demon1', '06 Nov - 08:23hs', 444.00, 'PEN', 'Confirmado',
  'hols', '+51 987 654 321', 'Efectivo', 'Retiro en el comercio', NULL, NULL,
  '{"Nombre completo": "hols", "Forma de pago": "Efectivo", "Método de entrega": "Retiro en el comercio"}'::jsonb
),
(
  'DEM-SE9AN', 'store_demon1', '06 Nov - 03:55hs', 444.00, 'PEN', 'Entregado',
  'Cliente Demo', '+51 987 654 321', 'Efectivo', 'Retiro en el comercio', NULL, NULL,
  '{"Nombre completo": "Cliente Demo", "Forma de pago": "Efectivo", "Método de entrega": "Retiro en el comercio"}'::jsonb
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "order_items" ("id", "orderId", "name", "price", "quantity") VALUES
('item-1', 'DEM-3Z8ZF', 'demon dsjasjjdj djajdjdjjajjd kdak', 444.00, 1),
('item-2', 'DEM-SE9AN', 'demon', 444.00, 1)
ON CONFLICT ("id") DO NOTHING;
