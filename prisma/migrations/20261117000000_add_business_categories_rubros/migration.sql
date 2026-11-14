-- Create global catalog table for business categories (rubros)
CREATE TABLE IF NOT EXISTS public.business_categories (
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "business_categories_pkey" PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS "business_categories_name_key" ON public.business_categories(name);
CREATE INDEX IF NOT EXISTS "business_categories_isActive_sortOrder_idx" ON public.business_categories("isActive", "sortOrder");

ALTER TABLE public.business_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active business categories" ON public.business_categories;
CREATE POLICY "Public read active business categories"
  ON public.business_categories
  FOR SELECT
  TO anon, authenticated
  USING ("isActive" = true);

GRANT SELECT ON public.business_categories TO anon, authenticated;

INSERT INTO public.business_categories (id, name, "sortOrder", "isActive")
VALUES
  ('rubro_moda_accesorios', 'Moda y accesorios', 1, true),
  ('rubro_calzado_marroquineria', 'Calzado y Marroquinería', 2, true),
  ('rubro_gastronomia_bebidas', 'Gastronomía y Bebidas', 3, true),
  ('rubro_panaderia_pasteleria', 'Panadería y Pastelería', 4, true),
  ('rubro_supermercado_almacen', 'Supermercado y Almacén', 5, true),
  ('rubro_licoreria_bebidas', 'Licorería y Bebidas', 6, true),
  ('rubro_tecnologia', 'Tecnología', 7, true),
  ('rubro_tecnologia_electronica', 'Tecnología y Electrónica', 8, true),
  ('rubro_automotriz_motos', 'Automotriz y Motos', 9, true),
  ('rubro_construccion', 'Construcción', 10, true),
  ('rubro_ferreteria_materiales', 'Ferretería y Materiales', 11, true),
  ('rubro_hogar_decoracion', 'Hogar y Decoración', 12, true),
  ('rubro_muebles_carpinteria', 'Muebles y Carpintería', 13, true),
  ('rubro_belleza_cuidado', 'Belleza y Cuidado Personal', 14, true),
  ('rubro_salud_farmacia', 'Salud y Farmacia', 15, true),
  ('rubro_optica_accesorios', 'Óptica y Accesorios', 16, true),
  ('rubro_deportes_fitness', 'Deportes y Fitness', 17, true),
  ('rubro_mascotas_veterinaria', 'Mascotas y Veterinaria', 18, true),
  ('rubro_juguetes_bebes', 'Juguetes y Bebés', 19, true),
  ('rubro_libreria_papeleria', 'Librería y Papelería', 20, true),
  ('rubro_flores_regalos', 'Flores y Regalos', 21, true),
  ('rubro_joyeria_relojeria', 'Joyería y Relojería', 22, true),
  ('rubro_arte_artesanias', 'Arte y Artesanías', 23, true),
  ('rubro_agropecuario_jardineria', 'Agropecuario y Jardinería', 24, true),
  ('rubro_educacion_cursos', 'Educación y Cursos', 25, true),
  ('rubro_turismo_eventos', 'Turismo y Eventos', 26, true),
  ('rubro_servicios', 'Servicios', 27, true),
  ('rubro_otro', 'Otro rubro', 28, true)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  "sortOrder" = EXCLUDED."sortOrder",
  "isActive" = EXCLUDED."isActive";
