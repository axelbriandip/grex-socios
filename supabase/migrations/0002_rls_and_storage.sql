-- ============================================================================
-- GREX Socios — Migración 0002: Row Level Security (RLS) Multi-Tenant y Storage
-- Fuente de Verdad: /docs/02_Reglas_de_Negocio.md (Matriz RBAC)
-- Idempotente y compatible con PostgreSQL 15+ / Supabase
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. HABILITAR RLS EN TODAS LAS TABLAS DE NEGOCIO Y PLATAFORMA
-- ----------------------------------------------------------------------------

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_club ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disciplines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.founder_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.founder_credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 2. FUNCIONES HELPER SECURITY DEFINER (SET search_path = public)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.platform_admins pa
     WHERE pa.auth_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.get_user_club_role(p_club_id UUID)
RETURNS public.club_user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT uc.role
    FROM public.users_club uc
   WHERE uc.club_id = p_club_id
     AND uc.auth_user_id = auth.uid()
     AND uc.is_active = TRUE
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_club_member_of(p_club_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users_club uc
     WHERE uc.club_id = p_club_id
       AND uc.auth_user_id = auth.uid()
       AND uc.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.get_authenticated_member_id(p_club_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.id
    FROM public.members m
   WHERE m.club_id = p_club_id
     AND m.auth_user_id = auth.uid()
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_delegate_allowed_member(p_club_id UUID, p_member_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users_club uc
      JOIN public.member_categories mc
        ON mc.club_id = uc.club_id
       AND mc.member_id = p_member_id
     WHERE uc.club_id = p_club_id
       AND uc.auth_user_id = auth.uid()
       AND uc.is_active = TRUE
       AND uc.role = 'delegate'
       AND mc.category_id = ANY(uc.assigned_category_ids)
  );
$$;

CREATE OR REPLACE FUNCTION public.secretary_can_collect_in_club(p_club_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.club_settings cs
     WHERE cs.club_id = p_club_id
       AND cs.secretary_can_collect = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.try_parse_uuid(p_text TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_text IS NULL OR p_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN p_text::UUID;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. POLÍTICAS RLS POR TABLA (STRICT MULTI-TENANT + MATRIZ RBAC)
-- ----------------------------------------------------------------------------

-- 3.1 platform_admins: cada SuperAdmin solo lee su propio registro
DROP POLICY IF EXISTS "platform_admins_select_own" ON public.platform_admins;
CREATE POLICY "platform_admins_select_own"
  ON public.platform_admins
  FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

-- 3.2 club_integrations y club_counters:
-- SIN políticas para authenticated/anon -> acceso 100% bloqueado desde cliente (solo service_role).

-- 3.3 clubs:
-- Lectura: staff del club, socio autenticado del club, o platform_admin.
-- Escritura: admin del club (UPDATE) o platform_admin (ALL).
DROP POLICY IF EXISTS "clubs_select" ON public.clubs;
CREATE POLICY "clubs_select"
  ON public.clubs
  FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.is_club_member_of(id)
    OR public.get_authenticated_member_id(id) IS NOT NULL
  );

DROP POLICY IF EXISTS "clubs_update_admin" ON public.clubs;
CREATE POLICY "clubs_update_admin"
  ON public.clubs
  FOR UPDATE
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.get_user_club_role(id) = 'admin'
  )
  WITH CHECK (
    public.is_platform_admin()
    OR public.get_user_club_role(id) = 'admin'
  );

DROP POLICY IF EXISTS "clubs_insert_platform_admin" ON public.clubs;
CREATE POLICY "clubs_insert_platform_admin"
  ON public.clubs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_admin());

-- 3.4 club_settings:
-- Lectura: staff del club (admin/treasurer/secretary/delegate) o socio del club (para reglas de semáforo/recargo online).
-- Escritura: solo admin del club o platform_admin.
DROP POLICY IF EXISTS "club_settings_select" ON public.club_settings;
CREATE POLICY "club_settings_select"
  ON public.club_settings
  FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.is_club_member_of(club_id)
    OR public.get_authenticated_member_id(club_id) IS NOT NULL
  );

DROP POLICY IF EXISTS "club_settings_update_admin" ON public.club_settings;
CREATE POLICY "club_settings_update_admin"
  ON public.club_settings
  FOR UPDATE
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.get_user_club_role(club_id) = 'admin'
  )
  WITH CHECK (
    public.is_platform_admin()
    OR public.get_user_club_role(club_id) = 'admin'
  );

-- 3.5 users_club:
-- Lectura: propio usuario, admin del club, o platform_admin.
-- Escritura: solo admin del club o platform_admin.
DROP POLICY IF EXISTS "users_club_select" ON public.users_club;
CREATE POLICY "users_club_select"
  ON public.users_club
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR public.get_user_club_role(club_id) = 'admin'
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "users_club_write_admin" ON public.users_club;
CREATE POLICY "users_club_write_admin"
  ON public.users_club
  FOR ALL
  TO authenticated
  USING (
    public.get_user_club_role(club_id) = 'admin'
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.get_user_club_role(club_id) = 'admin'
    OR public.is_platform_admin()
  );

-- 3.6 disciplines y categories:
-- Lectura: cualquier staff o socio del club.
-- Escritura: solo admin del club.
DROP POLICY IF EXISTS "disciplines_select" ON public.disciplines;
CREATE POLICY "disciplines_select"
  ON public.disciplines
  FOR SELECT
  TO authenticated
  USING (
    public.is_club_member_of(club_id)
    OR public.get_authenticated_member_id(club_id) IS NOT NULL
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "disciplines_write_admin" ON public.disciplines;
CREATE POLICY "disciplines_write_admin"
  ON public.disciplines
  FOR ALL
  TO authenticated
  USING (public.get_user_club_role(club_id) = 'admin')
  WITH CHECK (public.get_user_club_role(club_id) = 'admin');

DROP POLICY IF EXISTS "categories_select" ON public.categories;
CREATE POLICY "categories_select"
  ON public.categories
  FOR SELECT
  TO authenticated
  USING (
    public.is_club_member_of(club_id)
    OR public.get_authenticated_member_id(club_id) IS NOT NULL
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "categories_write_admin" ON public.categories;
CREATE POLICY "categories_write_admin"
  ON public.categories
  FOR ALL
  TO authenticated
  USING (public.get_user_club_role(club_id) = 'admin')
  WITH CHECK (public.get_user_club_role(club_id) = 'admin');

-- 3.7 fee_concepts:
-- Lectura: admin, treasurer, secretary (NO delegate para no exponer valores monetarios), o socio del club.
-- Escritura: solo admin.
DROP POLICY IF EXISTS "fee_concepts_select" ON public.fee_concepts;
CREATE POLICY "fee_concepts_select"
  ON public.fee_concepts
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
    OR public.get_authenticated_member_id(club_id) IS NOT NULL
  );

DROP POLICY IF EXISTS "fee_concepts_write_admin" ON public.fee_concepts;
CREATE POLICY "fee_concepts_write_admin"
  ON public.fee_concepts
  FOR ALL
  TO authenticated
  USING (public.get_user_club_role(club_id) = 'admin')
  WITH CHECK (public.get_user_club_role(club_id) = 'admin');

-- 3.8 members:
-- Lectura: admin/treasurer/secretary (todos del club), delegate (solo categorías asignadas), socio (solo su propia ficha).
-- Alta/Edición: admin y secretary.
DROP POLICY IF EXISTS "members_select" ON public.members;
CREATE POLICY "members_select"
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
    OR public.is_delegate_allowed_member(club_id, id)
    OR id = public.get_authenticated_member_id(club_id)
  );

DROP POLICY IF EXISTS "members_insert_admin_secretary" ON public.members;
CREATE POLICY "members_insert_admin_secretary"
  ON public.members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'secretary')
  );

DROP POLICY IF EXISTS "members_update_admin_secretary" ON public.members;
CREATE POLICY "members_update_admin_secretary"
  ON public.members
  FOR UPDATE
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'secretary')
  )
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'secretary')
  );

-- 3.9 member_categories:
-- Lectura: admin/treasurer/secretary, delegate (solo socios permitidos), socio (propias).
-- Escritura: admin y secretary.
DROP POLICY IF EXISTS "member_categories_select" ON public.member_categories;
CREATE POLICY "member_categories_select"
  ON public.member_categories
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
    OR public.is_delegate_allowed_member(club_id, member_id)
    OR member_id = public.get_authenticated_member_id(club_id)
  );

DROP POLICY IF EXISTS "member_categories_write_admin_secretary" ON public.member_categories;
CREATE POLICY "member_categories_write_admin_secretary"
  ON public.member_categories
  FOR ALL
  TO authenticated
  USING (public.get_user_club_role(club_id) IN ('admin', 'secretary'))
  WITH CHECK (public.get_user_club_role(club_id) IN ('admin', 'secretary'));

-- 3.10 member_fees:
-- Lectura: admin/treasurer/secretary (NO delegate), socio (propias).
-- Escritura: admin y secretary.
DROP POLICY IF EXISTS "member_fees_select" ON public.member_fees;
CREATE POLICY "member_fees_select"
  ON public.member_fees
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
    OR member_id = public.get_authenticated_member_id(club_id)
  );

DROP POLICY IF EXISTS "member_fees_write_admin_secretary" ON public.member_fees;
CREATE POLICY "member_fees_write_admin_secretary"
  ON public.member_fees
  FOR ALL
  TO authenticated
  USING (public.get_user_club_role(club_id) IN ('admin', 'secretary'))
  WITH CHECK (public.get_user_club_role(club_id) IN ('admin', 'secretary'));

-- 3.11 member_documents:
-- Lectura: admin/treasurer/secretary, delegate (solo socios de sus categorías — solo lectura), socio (propios).
-- Escritura: admin y secretary.
DROP POLICY IF EXISTS "member_documents_select" ON public.member_documents;
CREATE POLICY "member_documents_select"
  ON public.member_documents
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
    OR public.is_delegate_allowed_member(club_id, member_id)
    OR member_id = public.get_authenticated_member_id(club_id)
  );

DROP POLICY IF EXISTS "member_documents_write_admin_secretary" ON public.member_documents;
CREATE POLICY "member_documents_write_admin_secretary"
  ON public.member_documents
  FOR ALL
  TO authenticated
  USING (public.get_user_club_role(club_id) IN ('admin', 'secretary'))
  WITH CHECK (public.get_user_club_role(club_id) IN ('admin', 'secretary'));

-- 3.12 obligations:
-- Lectura: admin, treasurer, secretary solo si secretary_can_collect = true (NO delegate), o socio (solo propias).
-- Escritura: admin, treasurer, o secretary si secretary_can_collect = true.
DROP POLICY IF EXISTS "obligations_select" ON public.obligations;
CREATE POLICY "obligations_select"
  ON public.obligations
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
    OR member_id = public.get_authenticated_member_id(club_id)
  );

DROP POLICY IF EXISTS "obligations_insert_collectors" ON public.obligations;
CREATE POLICY "obligations_insert_collectors"
  ON public.obligations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  );

DROP POLICY IF EXISTS "obligations_update_collectors" ON public.obligations;
CREATE POLICY "obligations_update_collectors"
  ON public.obligations
  FOR UPDATE
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  )
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  );

-- 3.13 receipts (INMUTABLES: sin política DELETE):
-- Lectura: admin, treasurer, secretary si secretary_can_collect = true (NO delegate), o socio (solo propios).
-- Insert / Update (solo anulación auditable o pdf_storage_path por trigger): admin, treasurer, secretary habilitado.
DROP POLICY IF EXISTS "receipts_select" ON public.receipts;
CREATE POLICY "receipts_select"
  ON public.receipts
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
    OR member_id = public.get_authenticated_member_id(club_id)
  );

DROP POLICY IF EXISTS "receipts_insert_collectors" ON public.receipts;
CREATE POLICY "receipts_insert_collectors"
  ON public.receipts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  );

DROP POLICY IF EXISTS "receipts_update_void_collectors" ON public.receipts;
CREATE POLICY "receipts_update_void_collectors"
  ON public.receipts
  FOR UPDATE
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  )
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  );

-- 3.14 receipt_items (INMUTABLES: solo SELECT e INSERT, sin UPDATE ni DELETE):
DROP POLICY IF EXISTS "receipt_items_select" ON public.receipt_items;
CREATE POLICY "receipt_items_select"
  ON public.receipt_items
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
    OR EXISTS (
      SELECT 1
        FROM public.receipts r
       WHERE r.id = receipt_id
         AND r.club_id = receipt_items.club_id
         AND r.member_id = public.get_authenticated_member_id(receipt_items.club_id)
    )
  );

DROP POLICY IF EXISTS "receipt_items_insert_collectors" ON public.receipt_items;
CREATE POLICY "receipt_items_insert_collectors"
  ON public.receipt_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer')
    OR (
      public.get_user_club_role(club_id) = 'secretary'
      AND public.secretary_can_collect_in_club(club_id)
    )
  );

-- 3.15 founder_settlements y founder_credit_notes:
-- Lectura: admin del club y platform_admin. (NO treasurer, secretary, delegate ni socio).
-- Escritura: solo platform_admin (o service_role vía crons).
DROP POLICY IF EXISTS "founder_settlements_select" ON public.founder_settlements;
CREATE POLICY "founder_settlements_select"
  ON public.founder_settlements
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) = 'admin'
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "founder_settlements_write_platform" ON public.founder_settlements;
CREATE POLICY "founder_settlements_write_platform"
  ON public.founder_settlements
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "founder_credit_notes_select" ON public.founder_credit_notes;
CREATE POLICY "founder_credit_notes_select"
  ON public.founder_credit_notes
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) = 'admin'
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "founder_credit_notes_write_platform" ON public.founder_credit_notes;
CREATE POLICY "founder_credit_notes_write_platform"
  ON public.founder_credit_notes
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 3.16 communication_logs:
-- Lectura e inserción: admin, treasurer y secretary (NO delegate ni socio).
DROP POLICY IF EXISTS "communication_logs_select" ON public.communication_logs;
CREATE POLICY "communication_logs_select"
  ON public.communication_logs
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
  );

DROP POLICY IF EXISTS "communication_logs_insert" ON public.communication_logs;
CREATE POLICY "communication_logs_insert"
  ON public.communication_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_user_club_role(club_id) IN ('admin', 'treasurer', 'secretary')
  );

-- ----------------------------------------------------------------------------
-- 4. STORAGE BUCKETS Y POLÍTICAS POR PREFIJO {club_id}/...
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'club-assets',
    'club-assets',
    TRUE,
    5242880,
    ARRAY['image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'member-docs',
    'member-docs',
    FALSE,
    10485760,
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
  ),
  (
    'receipts-pdf',
    'receipts-pdf',
    FALSE,
    5242880,
    ARRAY['application/pdf']
  )
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 4.1 Bucket: club-assets (público lectura; escritura solo admin del club en prefijo {club_id}/...)
DROP POLICY IF EXISTS "club_assets_public_read" ON storage.objects;
CREATE POLICY "club_assets_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'club-assets');

DROP POLICY IF EXISTS "club_assets_admin_insert" ON storage.objects;
CREATE POLICY "club_assets_admin_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'club-assets'
    AND (
      public.is_platform_admin()
      OR public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) = 'admin'
    )
  );

DROP POLICY IF EXISTS "club_assets_admin_update" ON storage.objects;
CREATE POLICY "club_assets_admin_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'club-assets'
    AND (
      public.is_platform_admin()
      OR public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) = 'admin'
    )
  );

DROP POLICY IF EXISTS "club_assets_admin_delete" ON storage.objects;
CREATE POLICY "club_assets_admin_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'club-assets'
    AND (
      public.is_platform_admin()
      OR public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) = 'admin'
    )
  );

-- 4.2 Bucket: member-docs (privado; convención de ruta: {club_id}/{member_id}/{archivo})
DROP POLICY IF EXISTS "member_docs_select" ON storage.objects;
CREATE POLICY "member_docs_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'member-docs'
    AND (
      public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) IN ('admin', 'treasurer', 'secretary')
      OR public.is_delegate_allowed_member(
        public.try_parse_uuid((storage.foldername(name))[1]),
        public.try_parse_uuid((storage.foldername(name))[2])
      )
      OR public.try_parse_uuid((storage.foldername(name))[2]) = public.get_authenticated_member_id(
        public.try_parse_uuid((storage.foldername(name))[1])
      )
    )
  );

DROP POLICY IF EXISTS "member_docs_write_admin_secretary" ON storage.objects;
CREATE POLICY "member_docs_write_admin_secretary"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'member-docs'
    AND public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) IN ('admin', 'secretary')
  );

DROP POLICY IF EXISTS "member_docs_update_admin_secretary" ON storage.objects;
CREATE POLICY "member_docs_update_admin_secretary"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'member-docs'
    AND public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) IN ('admin', 'secretary')
  );

DROP POLICY IF EXISTS "member_docs_delete_admin_secretary" ON storage.objects;
CREATE POLICY "member_docs_delete_admin_secretary"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'member-docs'
    AND public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) IN ('admin', 'secretary')
  );

-- 4.3 Bucket: receipts-pdf (privado e inmutable; convención de ruta: {club_id}/{member_id}/{archivo}.pdf)
DROP POLICY IF EXISTS "receipts_pdf_select" ON storage.objects;
CREATE POLICY "receipts_pdf_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'receipts-pdf'
    AND (
      public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) IN ('admin', 'treasurer')
      OR (
        public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) = 'secretary'
        AND public.secretary_can_collect_in_club(public.try_parse_uuid((storage.foldername(name))[1]))
      )
      OR public.try_parse_uuid((storage.foldername(name))[2]) = public.get_authenticated_member_id(
        public.try_parse_uuid((storage.foldername(name))[1])
      )
    )
  );

DROP POLICY IF EXISTS "receipts_pdf_insert_collectors" ON storage.objects;
CREATE POLICY "receipts_pdf_insert_collectors"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'receipts-pdf'
    AND (
      public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) IN ('admin', 'treasurer')
      OR (
        public.get_user_club_role(public.try_parse_uuid((storage.foldername(name))[1])) = 'secretary'
        AND public.secretary_can_collect_in_club(public.try_parse_uuid((storage.foldername(name))[1]))
      )
    )
  );
