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

## Migraciones y Base de Datos

Las migraciones de PostgreSQL se encuentran en `prisma/migrations/`. Se aplican de forma secuencial en el SQL Editor de Supabase o mediante:
```bash
npx prisma migrate deploy
```

- **Promover usuario a SuperAdmin:** Ejecutar `prisma/promote_superadmin.sql` indicando el correo electrónico del administrador.
- **Pruebas de seguridad RLS:** Ejecutar `prisma/tests/rls_security_test.sql` en el SQL Editor de Supabase.
- **Migración de usuarios legados:** Ejecutar `SUPABASE_SERVICE_ROLE_KEY="..." npx tsx scripts/invite_legacy_users.ts` para enviar invitaciones de acceso.
