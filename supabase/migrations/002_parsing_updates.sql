-- Migration: 002_parsing_updates.sql
-- Description: Updates schema for strict parsing, wide tables for Booking.com, and date/time separation.

-- ============================================================================
-- 1. Helper Function for Dynamic Columns
-- ============================================================================

CREATE OR REPLACE FUNCTION ensure_competitor_column(
    p_table_name text,
    p_column_name text,
    p_data_type text
) RETURNS void AS $$
DECLARE
    v_column_exists boolean;
BEGIN
    -- Check if column exists
    SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = p_table_name
          AND column_name = p_column_name
    ) INTO v_column_exists;

    -- Add column if it doesn't exist
    IF NOT v_column_exists THEN
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN %I %s', p_table_name, p_column_name, p_data_type);
    END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 2. Hotels Concurrents (Competitor Tracking)
-- ============================================================================

CREATE TABLE IF NOT EXISTS hotels_concurrents (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    competitor_name TEXT NOT NULL,
    source TEXT NOT NULL,
    display_order INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(hotel_id, source, competitor_name)
);

-- ============================================================================
-- 3. Booking.com Wide Tables (Numeric & Infos)
-- ============================================================================

-- Drop old views if they exist to avoid conflicts (they depend on old tables)
DROP VIEW IF EXISTS vw_booking_tarifs_wide_json;
DROP VIEW IF EXISTS vw_booking_vs_wide_json;

-- 3a. Booking Tarifs (Numeric)
CREATE TABLE IF NOT EXISTS booking_tarifs (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_booking_tarifs_hotel_date ON booking_tarifs(hotel_id, "Date");

-- 3b. Booking Infos Tarifs (Text)
CREATE TABLE IF NOT EXISTS booking_infos_tarifs (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_booking_infos_tarifs_hotel_date ON booking_infos_tarifs(hotel_id, "Date");

-- 3c. Booking Vs Hier
CREATE TABLE IF NOT EXISTS booking_vs_hier (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" NUMERIC,
    "vs.hier__Demande du marché" NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_booking_vs_hier_hotel_date ON booking_vs_hier(hotel_id, "Date");

CREATE TABLE IF NOT EXISTS booking_infos_vs_hier (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" TEXT,
    "vs.hier__Demande du marché" TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3d. Booking Vs 3 Jours
CREATE TABLE IF NOT EXISTS booking_vs_3j (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" NUMERIC,
    "vs.3j__Demande du marché" NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_booking_vs_3j_hotel_date ON booking_vs_3j(hotel_id, "Date");

CREATE TABLE IF NOT EXISTS booking_infos_vs_3j (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" TEXT,
    "vs.3j__Demande du marché" TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3e. Booking Vs 7 Jours
CREATE TABLE IF NOT EXISTS booking_vs_7j (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" NUMERIC,
    "vs.7j__Demande du marché" NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_booking_vs_7j_hotel_date ON booking_vs_7j(hotel_id, "Date");

CREATE TABLE IF NOT EXISTS booking_infos_vs_7j (
    id SERIAL PRIMARY KEY,
    hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date_mise_a_jour TIMESTAMPTZ,
    "Date" DATE NOT NULL,
    "Jour" TEXT,
    "Demande du marché" TEXT,
    "vs.7j__Demande du marché" TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- ============================================================================
-- 4. Update Booking Export (Schema additions)
-- ============================================================================

-- Add new TIME columns if they don't exist
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Heure d'achat" TIME;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Heure de dernière modification" TIME;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Heure d'annulation" TIME;

-- Ensure columns needed for FILE C strict parsing exist (some might be new)
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Hôtel" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Titre" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Détail du panier" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Tarifs multiples" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Demande de réservation" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Code promo" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Visibilité du code promo" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Mode de paiement" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Plateforme" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Etat du paiement" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Produit" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Type d’origine" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Origine" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Partenaire de distribution" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Référence partenaire" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Evaluation client" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Langue" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Pays" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Code postal client" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Téléphone" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Moteur de réservation" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Referrer" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Origin" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Commentaire client (BE seulement)" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Compte société" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Utilisateur compte société" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Société" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Opt-in hôtel accepté" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Opt-in partenaires accepté" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Motif de l'annulation" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Facturation de l'annulation" TEXT;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Hôtel (ID)" INTEGER;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Garantie" INTEGER;
ALTER TABLE booking_export ADD COLUMN IF NOT EXISTS "Partenaire de distribution (ID)" INTEGER;

