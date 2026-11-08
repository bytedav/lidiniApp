-- Migration: 20261108010000_news_badge_enum
-- Description: Convert news.badge to NewsBadge enum and add get_news_badges() RPC

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'NewsBadge') THEN
    CREATE TYPE "NewsBadge" AS ENUM (
      'NUEVO',
      'MEJORA',
      'ACTUALIZACION',
      'AVISO',
      'IMPORTANTE',
      'MANTENIMIENTO',
      'PROMO'
    );
  END IF;
END $$;

-- Convert news.badge column to NewsBadge enum
ALTER TABLE public.news ALTER COLUMN badge DROP DEFAULT;

ALTER TABLE public.news ALTER COLUMN badge TYPE "NewsBadge" USING (
  CASE 
    WHEN UPPER(TRIM(badge)) = 'MEJORA' THEN 'MEJORA'::"NewsBadge"
    WHEN UPPER(TRIM(badge)) IN ('ACTUALIZACION', 'ACTUALIZACIÓN') THEN 'ACTUALIZACION'::"NewsBadge"
    WHEN UPPER(TRIM(badge)) = 'AVISO' THEN 'AVISO'::"NewsBadge"
    WHEN UPPER(TRIM(badge)) = 'IMPORTANTE' THEN 'IMPORTANTE'::"NewsBadge"
    WHEN UPPER(TRIM(badge)) = 'MANTENIMIENTO' THEN 'MANTENIMIENTO'::"NewsBadge"
    WHEN UPPER(TRIM(badge)) = 'PROMO' THEN 'PROMO'::"NewsBadge"
    ELSE 'NUEVO'::"NewsBadge"
  END
);

ALTER TABLE public.news ALTER COLUMN badge SET DEFAULT 'NUEVO'::"NewsBadge";

-- Function to return list of all active news badges from the database enum
CREATE OR REPLACE FUNCTION public.get_news_badges()
RETURNS TEXT[] AS $$
BEGIN
  RETURN enum_range(NULL::"NewsBadge")::TEXT[];
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_news_badges() TO anon, authenticated, service_role;

-- Update admin_save_news to cast p_badge to NewsBadge
CREATE OR REPLACE FUNCTION public.admin_save_news(
  p_news_id TEXT,
  p_badge TEXT,
  p_title TEXT,
  p_description TEXT,
  p_target_audience TEXT,
  p_is_published BOOLEAN,
  p_user_agent TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_admin_id TEXT := auth.uid()::text;
  v_id TEXT := COALESCE(NULLIF(p_news_id, ''), gen_random_uuid()::TEXT);
  v_real_ip TEXT;
  v_action "AdminAuditAction";
  v_badge "NewsBadge";
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: Se requieren permisos de administrador.';
  END IF;

  BEGIN
    v_real_ip := current_setting('request.headers', true)::json->>'x-forwarded-for';
  EXCEPTION WHEN OTHERS THEN
    v_real_ip := '127.0.0.1';
  END;

  -- Validate and cast badge to NewsBadge enum
  BEGIN
    IF p_badge IS NOT NULL AND p_badge <> '' THEN
      v_badge := UPPER(TRIM(p_badge))::"NewsBadge";
    ELSE
      v_badge := 'NUEVO'::"NewsBadge";
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_badge := 'NUEVO'::"NewsBadge";
  END;

  IF p_news_id IS NOT NULL AND p_news_id <> '' THEN
    v_action := 'EDITAR_NOVEDAD'::"AdminAuditAction";
    UPDATE public.news
    SET badge = COALESCE(v_badge, badge),
        title = COALESCE(p_title, title),
        description = COALESCE(p_description, description),
        "targetAudience" = COALESCE(p_target_audience::"NewsTargetAudience", "targetAudience"),
        "isPublished" = COALESCE(p_is_published, "isPublished"),
        "updatedAt" = NOW()
    WHERE id = p_news_id;
  ELSE
    v_action := 'CREAR_NOVEDAD'::"AdminAuditAction";
    INSERT INTO public.news (
      id, badge, "dateStr", title, description, "targetAudience", "isPublished", "authorId", "createdAt", "updatedAt"
    ) VALUES (
      v_id,
      v_badge,
      TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      p_title,
      p_description,
      COALESCE(p_target_audience::"NewsTargetAudience", 'todos'::"NewsTargetAudience"),
      COALESCE(p_is_published, TRUE),
      v_admin_id,
      NOW(),
      NOW()
    );
  END IF;

  INSERT INTO public.admin_audit_logs (
    "adminUserId", action, "targetEntity", "targetId", "targetName", details, ip, "userAgent", "createdAt"
  ) VALUES (
    v_admin_id,
    v_action,
    'NewsItem'::"AdminAuditTargetEntity",
    v_id,
    p_title,
    jsonb_build_object(
      'badge', v_badge::TEXT,
      'title', p_title,
      'targetAudience', p_target_audience,
      'isPublished', p_is_published
    ),
    v_real_ip,
    p_user_agent,
    NOW()
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'id', v_id,
    'badge', v_badge::TEXT,
    'action', v_action::TEXT
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_save_news(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;
