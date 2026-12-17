-- ============================================================================
-- GREX Socios — Migración 0001: Esquema Inicial Multi-Tenant (MVP)
-- Fuente de Verdad: /docs/02_Reglas_de_Negocio.md
-- Idempotente y compatible con PostgreSQL 15+ / Supabase
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ENUMS DEL DOMINIO
-- ----------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE public.club_plan_type AS ENUM (
    'founder_3pct',
    'semilla',
    'club',
    'pro',
    'institucional'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.club_saas_status AS ENUM (
    'active',
    'suspended_saas'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.on_leave_fee_policy AS ENUM (
    'keep_exigible',
    'void_not_overdue'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.late_fee_type AS ENUM (
    'none',
    'percentage',
    'fixed_amount'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.club_user_role AS ENUM (
    'admin',
    'treasurer',
    'secretary',
    'delegate'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.fee_periodicity AS ENUM (
    'monthly',
    'semiannual',
    'annual',
    'one_time'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.member_status AS ENUM (
    'active',
    'inactive'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.member_financial_status AS ENUM (
    'up_to_date',
    'moroso',
    'suspended'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.semaphore_status AS ENUM (
    'green',
    'yellow',
    'red'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.member_doc_status AS ENUM (
    'missing',
    'valid',
    'expiring_soon',
    'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.obligation_kind AS ENUM (
    'recurrent',
    'one_time'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.obligation_status AS ENUM (
    'pending',
    'overdue',
    'paid',
    'voided'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM (
    'cash',
    'transfer',
    'mercadopago'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.receipt_status AS ENUM (
    'confirmed',
    'voided'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.founder_settlement_status AS ENUM (
    'pending',
    'paid',
    'overdue_suspended'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.communication_channel AS ENUM (
    'email'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2. FUNCIONES UTILITARIAS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. TABLAS DE PLATAFORMA Y TENANT (CLUBS)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.platform_admins (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name TEXT NOT NULL,
  logo_url TEXT NULL,
  primary_color TEXT NOT NULL DEFAULT '#0F766E' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  contact_email TEXT NULL,
  contact_phone TEXT NULL,
  address TEXT NULL,
  plan_type public.club_plan_type NOT NULL DEFAULT 'founder_3pct',
  founder_started_at TIMESTAMPTZ NULL,
  founder_ends_at TIMESTAMPTZ NULL,
  saas_status public.club_saas_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tabla de contadores correlativos atómicos por club (bloqueo FOR UPDATE)
CREATE TABLE IF NOT EXISTS public.club_counters (
  club_id UUID PRIMARY KEY REFERENCES public.clubs(id) ON DELETE CASCADE,
  last_member_number INT NOT NULL DEFAULT 0 CHECK (last_member_number >= 0),
  last_receipt_number INT NOT NULL DEFAULT 0 CHECK (last_receipt_number >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Integraciones sensibles por club (Mercado Pago OAuth).
-- BLOQUEADA a clientes autenticados/anon; acceso exclusivo via service_role.
CREATE TABLE IF NOT EXISTS public.club_integrations (
  club_id UUID PRIMARY KEY REFERENCES public.clubs(id) ON DELETE CASCADE,
  mp_user_id TEXT NULL,
  mp_account_name TEXT NULL,
  mp_access_token TEXT NULL,
  mp_refresh_token TEXT NULL,
  mp_token_expires_at TIMESTAMPTZ NULL,
  mp_connected_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.club_settings (
  club_id UUID PRIMARY KEY REFERENCES public.clubs(id) ON DELETE CASCADE,
  emission_day SMALLINT NOT NULL DEFAULT 1 CHECK (emission_day BETWEEN 1 AND 28),
  due_day SMALLINT NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 28 AND due_day >= emission_day),
  on_leave_fee_policy public.on_leave_fee_policy NOT NULL DEFAULT 'keep_exigible',
  late_fee_type public.late_fee_type NOT NULL DEFAULT 'none',
  late_fee_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (late_fee_value >= 0),
  days_to_moroso SMALLINT NOT NULL DEFAULT 1 CHECK (days_to_moroso BETWEEN 1 AND 90),
  days_to_suspended SMALLINT NULL DEFAULT 60 CHECK (days_to_suspended IS NULL OR (days_to_suspended BETWEEN 15 AND 365)),
  medical_alert_days SMALLINT NOT NULL DEFAULT 30 CHECK (medical_alert_days BETWEEN 5 AND 90),
  online_payment_surcharge_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (online_payment_surcharge_pct >= 0),
  secretary_can_collect BOOLEAN NOT NULL DEFAULT FALSE,
  required_documents_config JSONB NOT NULL DEFAULT '{
    "apto_medico": { "label": "Apto Médico", "enabled": true, "has_expiration": true },
    "dni": { "label": "Foto DNI (Frente y Dorso)", "enabled": true, "has_expiration": false },
    "autorizacion_menores": { "label": "Autorización Menores", "enabled": false, "has_expiration": false },
    "ficha_liga": { "label": "Ficha de Inscripción / Liga", "enabled": false, "has_expiration": false }
  }'::jsonb,
  semaphore_rules JSONB NOT NULL DEFAULT '{
    "red": {
      "min_overdue_obligations": 1,
      "critical_docs_expired_or_missing": ["apto_medico"],
      "suspended_triggers_red": true,
      "inactive_triggers_red": true
    },
    "yellow": {
      "warn_docs_expiring_soon": ["apto_medico"],
      "warn_docs_missing": ["dni"],
      "pending_obligation_triggers_yellow": false
    }
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. USUARIOS INTERNOS DEL CLUB, DISCIPLINAS, CATEGORÍAS Y CONCEPTOS DE CUOTA
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.users_club (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role public.club_user_role NOT NULL,
  assigned_category_ids UUID[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, auth_user_id)
);

CREATE TABLE IF NOT EXISTS public.disciplines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, name)
);

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  discipline_id UUID NOT NULL REFERENCES public.disciplines(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, discipline_id, name)
);

CREATE TABLE IF NOT EXISTS public.fee_concepts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  periodicity public.fee_periodicity NOT NULL,
  base_amount NUMERIC(12,2) NOT NULL CHECK (base_amount >= 0),
  discipline_id UUID NULL REFERENCES public.disciplines(id) ON DELETE SET NULL,
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  fixed_start_date DATE NULL,
  fixed_due_date DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 5. PADRÓN DE SOCIOS, ASIGNACIONES Y LEGAJO DIGITAL
-- ----------------------------------------------------------------------------

-- Nota Auth Socio (CB-07):
-- El login del socio por DNI en un club utiliza el email técnico
-- `{dni}@{club_slug}.member.grex.local` en auth.users vinculado a members.auth_user_id,
-- manteniendo `members.email` exclusivamente para notificaciones reales.
CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_number INT NOT NULL,
  dni TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  birth_date DATE NULL,
  birth_city TEXT NULL,
  nationality TEXT NOT NULL DEFAULT 'Argentina',
  email TEXT NULL,
  phone_whatsapp TEXT NULL,
  photo_url TEXT NULL,
  guardian_name TEXT NULL,
  guardian_phone TEXT NULL,
  guardian_email TEXT NULL,
  notes TEXT NULL,
  auth_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  status public.member_status NOT NULL DEFAULT 'active',
  deactivated_at TIMESTAMPTZ NULL,
  deactivation_reason TEXT NULL,
  financial_status public.member_financial_status NOT NULL DEFAULT 'up_to_date',
  semaphore_status public.semaphore_status NOT NULL DEFAULT 'green',
  semaphore_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  credit_balance NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, dni),
  UNIQUE (club_id, member_number)
);

CREATE TABLE IF NOT EXISTS public.member_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, category_id)
);

CREATE TABLE IF NOT EXISTS public.member_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  fee_concept_id UUID NOT NULL REFERENCES public.fee_concepts(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at DATE NOT NULL DEFAULT CURRENT_DATE,
  ends_at DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.member_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  file_path TEXT NULL,
  expires_at DATE NULL,
  status public.member_doc_status NOT NULL DEFAULT 'missing',
  uploaded_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, member_id, doc_type)
);

-- ----------------------------------------------------------------------------
-- 6. OBLIGACIONES, RECIBOS (INMUTABLES) E ÍTEMS DE RECIBO
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.obligations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  fee_concept_id UUID NULL REFERENCES public.fee_concepts(id) ON DELETE SET NULL,
  concept_name TEXT NOT NULL,
  kind public.obligation_kind NOT NULL,
  period_year SMALLINT NULL,
  period_month SMALLINT NULL CHECK (period_month IS NULL OR (period_month BETWEEN 1 AND 12)),
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  base_amount NUMERIC(12,2) NOT NULL CHECK (base_amount >= 0),
  surcharge_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (surcharge_amount >= 0),
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  status public.obligation_status NOT NULL DEFAULT 'pending',
  notes TEXT NULL,
  voided_at TIMESTAMPTZ NULL,
  voided_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  receipt_number INT NOT NULL,
  payment_method public.payment_method NOT NULL,
  payment_reference TEXT NULL,
  mp_payment_id TEXT NULL,
  subtotal_amount NUMERIC(12,2) NOT NULL CHECK (subtotal_amount >= 0),
  online_surcharge_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (online_surcharge_amount >= 0),
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  status public.receipt_status NOT NULL DEFAULT 'confirmed',
  collected_by_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  voided_at TIMESTAMPTZ NULL,
  voided_by_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  voided_reason TEXT NULL CHECK (
    status <> 'voided' OR char_length(trim(coalesce(voided_reason, ''))) >= 10
  ),
  pdf_storage_path TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, receipt_number)
);

CREATE TABLE IF NOT EXISTS public.receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  receipt_id UUID NOT NULL REFERENCES public.receipts(id) ON DELETE RESTRICT,
  obligation_id UUID NOT NULL REFERENCES public.obligations(id) ON DELETE RESTRICT,
  concept_name TEXT NOT NULL,
  period_label TEXT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 7. LIQUIDACIONES CLUBES FUNDADORES (3%) Y COMUNICACIONES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.founder_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  period_year SMALLINT NOT NULL,
  period_month SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  gross_collected NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (gross_collected >= 0),
  voided_same_period NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (voided_same_period >= 0),
  prior_credits_applied NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (prior_credits_applied >= 0),
  net_base_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (net_base_amount >= 0),
  commission_pct NUMERIC(5,2) NOT NULL DEFAULT 3.00 CHECK (commission_pct >= 0),
  commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
  status public.founder_settlement_status NOT NULL DEFAULT 'pending',
  due_date DATE NOT NULL,
  paid_at TIMESTAMPTZ NULL,
  payment_reference TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, period_year, period_month)
);

-- Soporta CB-08: anulación de un pago luego de cerrada la liquidación mensual
CREATE TABLE IF NOT EXISTS public.founder_credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  source_receipt_id UUID NOT NULL REFERENCES public.receipts(id) ON DELETE RESTRICT,
  original_settlement_id UUID NOT NULL REFERENCES public.founder_settlements(id) ON DELETE RESTRICT,
  applied_settlement_id UUID NULL REFERENCES public.founder_settlements(id) ON DELETE SET NULL,
  credit_amount NUMERIC(12,2) NOT NULL CHECK (credit_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.communication_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  sent_by_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  channel public.communication_channel NOT NULL DEFAULT 'email',
  template_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  recipients_count INT NOT NULL DEFAULT 0 CHECK (recipients_count >= 0),
  omitted_no_email_count INT NOT NULL DEFAULT 0 CHECK (omitted_no_email_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. ÍNDICES DE RENDIMIENTO E INTEGRIDAD
-- ----------------------------------------------------------------------------

-- Regla cronológica y consultas de deuda
CREATE INDEX IF NOT EXISTS idx_obligations_chronological
  ON public.obligations (club_id, member_id, kind, fee_concept_id, due_date);

CREATE INDEX IF NOT EXISTS idx_obligations_club_status_due
  ON public.obligations (club_id, status, due_date);

-- Idempotencia de webhooks de Mercado Pago
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_mp_payment_id_unique
  ON public.receipts (mp_payment_id)
  WHERE mp_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_receipts_club_created
  ON public.receipts (club_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_receipt_items_receipt
  ON public.receipt_items (receipt_id);

CREATE INDEX IF NOT EXISTS idx_receipt_items_obligation
  ON public.receipt_items (obligation_id);

-- Consultas de padrón y autenticación de socios
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_club_auth_user_unique
  ON public.members (club_id, auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_members_club_status_financial
  ON public.members (club_id, status, financial_status, semaphore_status);

CREATE INDEX IF NOT EXISTS idx_member_categories_club_category
  ON public.member_categories (club_id, category_id, member_id);

CREATE INDEX IF NOT EXISTS idx_member_fees_club_active
  ON public.member_fees (club_id, member_id, is_active);

CREATE INDEX IF NOT EXISTS idx_member_documents_club_status_expires
  ON public.member_documents (club_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_users_club_auth_user
  ON public.users_club (auth_user_id, club_id);

CREATE INDEX IF NOT EXISTS idx_founder_credit_notes_pending
  ON public.founder_credit_notes (club_id)
  WHERE applied_settlement_id IS NULL;

-- ----------------------------------------------------------------------------
-- 9. TRIGGERS DE INICIALIZACIÓN, NUMERACIÓN ATÓMICA E INMUTABILIDAD CONTABLE
-- ----------------------------------------------------------------------------

-- 9.1 Inicializar club_settings y club_counters al crear un nuevo club
CREATE OR REPLACE FUNCTION public.handle_new_club()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.club_settings (club_id)
  VALUES (NEW.id)
  ON CONFLICT (club_id) DO NOTHING;

  INSERT INTO public.club_counters (club_id)
  VALUES (NEW.id)
  ON CONFLICT (club_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clubs_after_insert ON public.clubs;
CREATE TRIGGER trg_clubs_after_insert
  AFTER INSERT ON public.clubs
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_club();

-- 9.2 Numeración correlativa atómica para members.member_number (FOR UPDATE)
CREATE OR REPLACE FUNCTION public.assign_member_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next INT;
BEGIN
  INSERT INTO public.club_counters (club_id)
  VALUES (NEW.club_id)
  ON CONFLICT (club_id) DO NOTHING;

  SELECT last_member_number
    INTO v_next
    FROM public.club_counters
   WHERE club_id = NEW.club_id
   FOR UPDATE;

  IF NEW.member_number IS NULL OR NEW.member_number <= 0 THEN
    v_next := v_next + 1;
    NEW.member_number := v_next;
  ELSE
    v_next := GREATEST(v_next, NEW.member_number);
  END IF;

  UPDATE public.club_counters
     SET last_member_number = v_next,
         updated_at = now()
   WHERE club_id = NEW.club_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_members_assign_number ON public.members;
CREATE TRIGGER trg_members_assign_number
  BEFORE INSERT ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_member_number();

-- 9.3 Numeración correlativa atómica para receipts.receipt_number (FOR UPDATE)
CREATE OR REPLACE FUNCTION public.assign_receipt_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next INT;
BEGIN
  INSERT INTO public.club_counters (club_id)
  VALUES (NEW.club_id)
  ON CONFLICT (club_id) DO NOTHING;

  SELECT last_receipt_number
    INTO v_next
    FROM public.club_counters
   WHERE club_id = NEW.club_id
   FOR UPDATE;

  IF NEW.receipt_number IS NULL OR NEW.receipt_number <= 0 THEN
    v_next := v_next + 1;
    NEW.receipt_number := v_next;
  ELSE
    v_next := GREATEST(v_next, NEW.receipt_number);
  END IF;

  UPDATE public.club_counters
     SET last_receipt_number = v_next,
         updated_at = now()
   WHERE club_id = NEW.club_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_receipts_assign_number ON public.receipts;
CREATE TRIGGER trg_receipts_assign_number
  BEFORE INSERT ON public.receipts
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_receipt_number();

-- 9.4 Inmutabilidad contable de recibos: impide editar montos/fechas o reactivar un recibo anulado
CREATE OR REPLACE FUNCTION public.enforce_receipt_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.club_id <> NEW.club_id
     OR OLD.member_id <> NEW.member_id
     OR OLD.receipt_number <> NEW.receipt_number
     OR OLD.payment_method <> NEW.payment_method
     OR OLD.subtotal_amount <> NEW.subtotal_amount
     OR OLD.online_surcharge_amount <> NEW.online_surcharge_amount
     OR OLD.total_amount <> NEW.total_amount
     OR OLD.created_at <> NEW.created_at THEN
    RAISE EXCEPTION 'Los recibos son inmutables; utilice una anulación auditable.';
  END IF;

  IF OLD.status = 'voided' AND NEW.status <> 'voided' THEN
    RAISE EXCEPTION 'Un recibo anulado no puede volver a estado confirmado.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_receipts_immutability ON public.receipts;
CREATE TRIGGER trg_receipts_immutability
  BEFORE UPDATE ON public.receipts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_receipt_immutability();

-- 9.5 Triggers updated_at en tablas con columna updated_at
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'platform_admins',
    'clubs',
    'club_counters',
    'club_integrations',
    'club_settings',
    'users_club',
    'disciplines',
    'categories',
    'fee_concepts',
    'members',
    'member_fees',
    'member_documents',
    'obligations',
    'founder_settlements'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', v_table, v_table);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      v_table,
      v_table
    );
  END LOOP;
END $$;
