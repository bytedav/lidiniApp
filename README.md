# LIDINI - Plataforma de Catálogos Online y Pedidos por WhatsApp

Plataforma SaaS para creación y gestión de catálogos virtuales comerciales con pedidos automatizados a WhatsApp, recargas de saldo (Yape, Plin, Transferencias), planes de suscripción y panel administrativo.

## Tecnologías

- **Frontend:** React 19, TypeScript, Tailwind CSS, Vite.
- **Backend / Database:** Supabase (PostgreSQL, Auth, Storage, RLS, RPCs transaccionales).
- **ORM:** Prisma Client.
- **Iconografía:** `react-icons/io5`.

## Variables de Entorno

Configura las siguientes variables en tu archivo `.env` (guíate de `.env.example`):

```bash
# Conexión directa y con pooling a la base de datos PostgreSQL de Supabase
DATABASE_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres"

# Credenciales de Supabase
VITE_SUPABASE_URL="https://[project-ref].supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

## Ejecución Local

1. Instalar dependencias:
   ```bash
   npm install
   ```

2. Iniciar servidor de desarrollo en puerto 3000:
   ```bash
   npm run dev
   ```

3. Compilar para producción:
   ```bash
   npm run build
   ```

4. Verificación de tipos:
   ```bash
   npx tsc --noEmit
   ```

## Modelo de datos multi-tenant

- **Por empresa (tenant):** `stores` es la raíz; `products`, `categories`, `orders`, `order_fields`, `store_payment_methods`, `coupons`, `day_schedules`, `balance_transactions`, `subscriptions`, `feedbacks` y sus tablas hijas filtran por `storeId`. El aislamiento lo garantiza **RLS** (`owns_store()` / `is_public_store()`), no el frontend.
- **Globales:** `plans` y `news` son visibles para todas las empresas; solo un administrador las modifica, y únicamente mediante RPC (`admin_update_plan`, `admin_save_news`, `admin_delete_news`).
- El saldo, las suscripciones y la auditoría solo se escriben desde RPC `SECURITY DEFINER`.

## Actualización en vivo (sin recargar la página)

El hook `src/hooks/useLiveSync.ts` combina Realtime de Supabase (con *debounce* para agrupar ráfagas) y un polling de respaldo (8 s si Realtime no conecta, 30 s como seguridad si conecta). También re-sincroniza al volver a la pestaña, recuperar el foco, volver la red o reconectar el canal.

- **Panel de la tienda (`App.tsx`):** saldo, movimientos, productos (y variantes), categorías, pedidos, configuración, medios de pago, horarios, cupones, campos del pedido y plan.
- **Panel admin:** tiendas, recargas, métricas, planes, novedades, feedbacks y auditoría; al cerrar un modal se recupera lo ocurrido mientras estaba abierto.
- **Novedades y modal de planes (`HomeView.tsx`):** lo que publica el admin aparece al instante.
- Requiere aplicar la migración `20261108060000_realtime_full_coverage` (`npx prisma migrate deploy`).

## Migraciones y Base de Datos (Prisma + Supabase)

| Comando | Qué hace |
| --- | --- |
| `npx prisma generate` | Genera el cliente de Prisma |
| `npx prisma db pull` | Trae el esquema existente de Supabase a `schema.prisma` |
| `npx prisma db push` | Sincroniza el schema con la BD sin migraciones (prototipos) |
| `npx prisma migrate dev --name <nombre>` | Crea y aplica una migración en desarrollo |
| `npx prisma migrate deploy` | Aplica migraciones pendientes en producción |
| `npx prisma migrate status` | Estado de las migraciones |
| `npx prisma migrate reset` | Resetea la BD y reaplica migraciones (**borra datos**) |
| `npx prisma migrate resolve --applied <nombre>` | Marca una migración como aplicada (baseline) |
| `npx prisma studio` | Interfaz visual de datos |
| `npx prisma format` / `npx prisma validate` | Formatea / valida el schema |
| `npx prisma db seed` | Ejecuta el seed |

Los mismos comandos están disponibles como `npm run prisma:<comando>`.

Orden recomendado en una base existente:

```bash
npx prisma migrate status
npx prisma migrate deploy      # aplica 20261108000000_tenant_rls_and_missing_rpcs
npx prisma db seed             # planes y datos base
```

- **Promover usuario a SuperAdmin:** ejecutar `prisma/promote_superadmin.sql` indicando el correo.
- **Pruebas de seguridad:** ejecutar `prisma/tests/rls_security_test.sql` y `prisma/tests/tenant_isolation_test.sql` en el SQL Editor.
- **Migración de usuarios legados:** `SUPABASE_SERVICE_ROLE_KEY="..." npx tsx scripts/invite_legacy_users.ts`.
- `scripts/apply_audit_fixes.ts` quedó reemplazado por las migraciones; no es necesario ejecutarlo.
