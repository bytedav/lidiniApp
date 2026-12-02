# LIDINI · Seguimiento de pedidos

Página pública para que el cliente vea el estado de su pedido.

- `/?id=PER-XXXXX` → muestra el pedido (se actualiza sola cada 20 s).
- `/` sin `id`, o con un `id` que no existe → "Algo salió mal".

## Puesta en marcha

1. **Base de datos (una sola vez):** ejecuta `supabase/20261112030000_public_order_tracking.sql`
   en el SQL Editor de Supabase (o cópialo a `prisma/migrations/` de Lidini y haz `migrate deploy`).
   Crea la función `get_public_order`, que expone solo datos no personales del pedido.
2. `cp .env.example .env` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`
   (las mismas públicas de Lidini; **nunca** pongas `DATABASE_URL` ni claves R2 aquí).
3. `npm install && npm run dev` (puerto 3000) · `npm run build` genera `dist/` estático
   (sirve en Vercel, Netlify, Cloudflare Pages, etc. — no necesita servidor).

## Privacidad
Quien conozca el número de pedido puede ver la página, por eso la función **no devuelve**
nombre, teléfono, dirección ni notas del cliente.
