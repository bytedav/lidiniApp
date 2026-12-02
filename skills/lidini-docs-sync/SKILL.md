---
name: "lidini-docs-sync"
description: >-
  Obliga a cualquier agente de IA a leer la documentación viva del repositorio
  antes de implementar cambios y a mantener sincronizados `docs/` y el
  inventario automático cuando se agrega, edita o elimina código.
---

# LIDINI Docs Sync Skill

## Cuándo activar esta skill

Actívala **en toda tarea** donde se agregue, modifique o elimine:
- Módulos o tools en `server/modules/*` o `server/core/*`
- Endpoints en `server.ts` o routers de `server/modules/*`
- Modelos o enums en `prisma/schema.prisma` o migraciones en `prisma/migrations/*`
- Vistas o servicios en `src/views/*` o `src/services/*`
- Configuración de dominios/hosts en `lib/hostConfig.ts` o `server/middleware/hostRouter.ts`
- Variables de entorno en `.env.example`

## Paso 1: Lectura previa (Antes de tocar código)

1. Leer `/docs/INDEX.md` para identificar los documentos dueños del área a intervenir.
2. Leer `/docs/INVENTARIO_VIVO.md` y `/docs/ARQUITECTURA_MODULAR_ESTADO.md` para confirmar nombres reales de módulos, tablas Prisma, vistas, variables y qué hitos están completados o pendientes.
3. Leer únicamente los documentos de `/docs/` relacionados con la tarea (no asumir ni inventar rutas o modelos).

## Paso 2: Reglas al implementar cambios

- Mantener los contratos `PlatformModule` actualizados en `server/modules/<modulo>/index.ts` (nombre, descripción, permisos, `tools`, `emits`, `subscribesTo`).
- Si se agrega una variable de entorno nueva, documentarla en `.env.example` (sin secretos reales).
- Respetar la topología vigente: raíz `lidini.com` + `api.lidini.com` únicamente.

## Paso 3: Actualización automática y manual de docs (Después de editar)

1. Ejecutar el generador de documentación viva:
   ```bash
   npm run docs:sync
   ```
   Esto regenera automáticamente:
   - La sección viva de módulos/tools en `docs/PLATAFORMA_MAPA.md`
   - El inventario completo del repositorio en `docs/INVENTARIO_VIVO.md`
2. Si se modificaron reglas de negocio, arquitectura, arquitectura de BD o flujos OAuth/Chatbot/Pagos, actualizar la prosa del documento correspondiente listado en `docs/INDEX.md` y añadir una entrada breve en `docs/HISTORIAL_Y_HOJA_DE_RUTA.md`.
3. Verificar que no quede ninguna desincronización antes de cerrar:
   ```bash
   npm run docs:check
   npm run lint
   ```
