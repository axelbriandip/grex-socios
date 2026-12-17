-- ============================================================================
-- GREX Socios — Semilla de Desarrollo (Tenant Piloto: Club Olimpo)
-- Idempotente: puede ejecutarse múltiples veces sin duplicar registros.
-- ============================================================================

DO $$
DECLARE
  v_club_id UUID;
  v_futbol_id UUID;
  v_basquet_id UUID;
BEGIN
  -- 1. Tenant Piloto: Club Olimpo (Plan Fundador 3% — 90 días)
  INSERT INTO public.clubs (
    slug,
    name,
    primary_color,
    contact_email,
    contact_phone,
    address,
    plan_type,
    founder_started_at,
    founder_ends_at,
    saas_status
  )
  VALUES (
    'club-olimpo',
    'Club Olimpo',
    '#0F766E',
    'secretaria@clubolimpo.org.ar',
    '2964000000',
    'Sede Social Club Olimpo',
    'founder_3pct',
    now(),
    now() + interval '90 days',
    'active'
  )
  ON CONFLICT (slug) DO UPDATE
    SET name = EXCLUDED.name
  RETURNING id INTO v_club_id;

  -- Nota: club_settings y club_counters se crean automáticamente vía trigger trg_clubs_after_insert.

  -- 2. Disciplinas de ejemplo: Fútbol y Básquet
  INSERT INTO public.disciplines (club_id, name, is_active)
  VALUES (v_club_id, 'Fútbol', TRUE)
  ON CONFLICT (club_id, name) DO UPDATE SET is_active = TRUE
  RETURNING id INTO v_futbol_id;

  INSERT INTO public.disciplines (club_id, name, is_active)
  VALUES (v_club_id, 'Básquet', TRUE)
  ON CONFLICT (club_id, name) DO UPDATE SET is_active = TRUE
  RETURNING id INTO v_basquet_id;

  -- 3. Categorías de ejemplo (Primera, Sub-15, Infantiles)
  INSERT INTO public.categories (club_id, discipline_id, name, is_active)
  VALUES
    (v_club_id, v_futbol_id, 'Primera', TRUE),
    (v_club_id, v_futbol_id, 'Sub-15', TRUE),
    (v_club_id, v_futbol_id, 'Infantiles', TRUE),
    (v_club_id, v_basquet_id, 'Primera', TRUE),
    (v_club_id, v_basquet_id, 'Sub-15', TRUE),
    (v_club_id, v_basquet_id, 'Infantiles', TRUE)
  ON CONFLICT (club_id, discipline_id, name) DO UPDATE SET is_active = TRUE;

  -- 4. Conceptos de cuota base (idempotentes por club + nombre)
  IF NOT EXISTS (
    SELECT 1 FROM public.fee_concepts
     WHERE club_id = v_club_id AND name = 'Cuota Social'
  ) THEN
    INSERT INTO public.fee_concepts (
      club_id, name, periodicity, base_amount, discipline_id, category_id, is_active
    )
    VALUES (
      v_club_id, 'Cuota Social', 'monthly', 10000.00, NULL, NULL, TRUE
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fee_concepts
     WHERE club_id = v_club_id AND name = 'Cuota Deportiva Fútbol'
  ) THEN
    INSERT INTO public.fee_concepts (
      club_id, name, periodicity, base_amount, discipline_id, category_id, is_active
    )
    VALUES (
      v_club_id, 'Cuota Deportiva Fútbol', 'monthly', 15000.00, v_futbol_id, NULL, TRUE
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fee_concepts
     WHERE club_id = v_club_id AND name = 'Seguro Anual'
  ) THEN
    INSERT INTO public.fee_concepts (
      club_id, name, periodicity, base_amount, discipline_id, category_id, fixed_start_date, fixed_due_date, is_active
    )
    VALUES (
      v_club_id,
      'Seguro Anual',
      'annual',
      20000.00,
      NULL,
      NULL,
      make_date(EXTRACT(YEAR FROM CURRENT_DATE)::INT, 3, 1),
      make_date(EXTRACT(YEAR FROM CURRENT_DATE)::INT, 3, 31),
      TRUE
    );
  END IF;
END $$;
