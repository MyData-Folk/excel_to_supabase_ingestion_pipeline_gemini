-- ============================================================================
-- Revenue Management System - Database Schema
-- Migration: 001_init.sql
-- Description: Initial schema for multi-hotel revenue management pipeline
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- CORE TABLES
-- ============================================================================

-- Hotels table: Master list of properties
CREATE TABLE IF NOT EXISTS hotels (
  id SERIAL PRIMARY KEY,
  hotel_id TEXT UNIQUE NOT NULL,  -- Internal hotel code (e.g., "H2258")
  hotel_name TEXT NOT NULL,       -- Display name
  city TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_hotels_hotel_id ON hotels(hotel_id);

-- Competitors: Dynamic competitor tracking (long format)
-- Renamed from hotel_competitor_set to match legacy schema
CREATE TABLE IF NOT EXISTS competitors (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  source TEXT NOT NULL,           -- 'booking', 'expedia', etc.
  name TEXT NOT NULL,             -- Renamed from competitor_name
  is_self BOOLEAN DEFAULT FALSE,  -- TRUE if this is the hotel itself
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_fk, source, name)
);

CREATE INDEX idx_competitors_hotel ON competitors(hotel_fk);
CREATE INDEX idx_competitors_source ON competitors(source);

-- Import runs: Audit log for all ingestion operations
CREATE TABLE IF NOT EXISTS import_runs (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  source_file_name TEXT NOT NULL,
  template TEXT NOT NULL,         -- 'planning', 'booking_lowest', 'booking_export', 'events'
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  error_message TEXT,
  is_dry_run BOOLEAN DEFAULT FALSE,
  meta JSONB DEFAULT '{}'::jsonb, -- Summary stats, warnings, etc.
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_import_runs_hotel ON import_runs(hotel_fk);
CREATE INDEX idx_import_runs_status ON import_runs(status);
CREATE INDEX idx_import_runs_template ON import_runs(template);

-- ============================================================================
-- PLANNING TABLES (Hotel internal pricing & availability)
-- ============================================================================

-- Planning tarifs: Rate plans by room type and date
CREATE TABLE IF NOT EXISTS planning_tarifs (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type_de_chambre TEXT NOT NULL,  -- Room type
  plan_tarifaire TEXT NOT NULL,   -- Rate plan name
  tarif NUMERIC(15, 2),           -- Higher precision
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_planning_tarifs_hotel_date ON planning_tarifs(hotel_fk, date);
CREATE INDEX idx_planning_tarifs_room ON planning_tarifs(type_de_chambre);

-- Disponibilites: Availability by room type and date
CREATE TABLE IF NOT EXISTS disponibilites (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type_de_chambre TEXT NOT NULL,
  disponibilites INTEGER,         -- Rooms available
  ferme_a_la_vente TEXT,          -- 'x' if closed for sale
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_disponibilites_hotel_date ON disponibilites(hotel_fk, date);

-- ============================================================================
-- BOOKING.COM TABLES
-- ============================================================================

-- Booking Aperçu: Market overview snapshot
CREATE TABLE IF NOT EXISTS booking_apercu (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date_mise_a_jour TIMESTAMPTZ,   -- Update timestamp from Excel
  "Jour" TEXT,
  "Date" DATE NOT NULL,
  "Votre hôtel le plus bas" NUMERIC(15, 2),
  "Classement des tarifs du compset" TEXT,
  "Demande du marché" NUMERIC(15, 2),
  "Booking.com Classement" TEXT,
  "Jours fériés" TEXT,
  "Événements" TEXT,
  raw_row JSONB,                  -- Raw Excel row for debugging
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_apercu_hotel_date ON booking_apercu(hotel_fk, "Date");

-- Booking Tarifs Market: Market demand data
CREATE TABLE IF NOT EXISTS booking_tarifs_market (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date_mise_a_jour TIMESTAMPTZ,
  "Date" DATE NOT NULL,
  "Jour" TEXT,
  "Demande du marché" NUMERIC(15, 2),
  raw_row JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_tarifs_market_hotel_date ON booking_tarifs_market(hotel_fk, "Date");

-- Booking Tarifs Competitors: Competitor pricing (long format)
CREATE TABLE IF NOT EXISTS booking_tarifs_competitors (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date_mise_a_jour TIMESTAMPTZ,
  "Date" DATE NOT NULL,
  competitor_name TEXT NOT NULL,  -- Linked by name to competitors table
  price NUMERIC(15, 2),
  raw_price TEXT,                 -- Original text value
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_tarifs_comp_hotel_date ON booking_tarifs_competitors(hotel_fk, "Date");
CREATE INDEX idx_booking_tarifs_comp_name ON booking_tarifs_competitors(competitor_name);

-- Booking vs Market: Historical comparison (market)
CREATE TABLE IF NOT EXISTS booking_vs_market (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date_mise_a_jour TIMESTAMPTZ,
  horizon TEXT NOT NULL CHECK (horizon IN ('hier', '3j', '7j')),
  "Date" DATE NOT NULL,
  "Demande du marché" NUMERIC(15, 2),
  delta NUMERIC(15, 2),           -- Change vs previous
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_vs_market_hotel_date ON booking_vs_market(hotel_fk, "Date");
CREATE INDEX idx_booking_vs_market_horizon ON booking_vs_market(horizon);

-- Booking vs Competitors: Historical comparison (competitors, long format)
CREATE TABLE IF NOT EXISTS booking_vs_competitors (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  date_mise_a_jour TIMESTAMPTZ,
  horizon TEXT NOT NULL CHECK (horizon IN ('hier', '3j', '7j')),
  "Date" DATE NOT NULL,
  competitor_name TEXT NOT NULL,
  price NUMERIC(15, 2),
  delta NUMERIC(15, 2),
  raw_price TEXT,
  raw_delta TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_vs_comp_hotel_date ON booking_vs_competitors(hotel_fk, "Date");
CREATE INDEX idx_booking_vs_comp_horizon ON booking_vs_competitors(horizon);

-- ============================================================================
-- BOOKING EXPORT TABLE (Reservations)
-- ============================================================================

-- Booking Export: Reservation data with split datetime fields
CREATE TABLE IF NOT EXISTS booking_export (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  
  -- Booking details
  "Numéro de réservation" TEXT,
  "Statut de la réservation" TEXT,
  "Nom du client" TEXT,
  "Email du client" TEXT,
  
  -- Dates (split into DATE + TIME)
  "Date d'achat" DATE,
  "Heure d'achat" TIME,
  "Dernière modification" DATE,
  "Heure de dernière modification" TIME,
  "Date d'annulation" DATE,
  "Heure d'annulation" TIME,
  
  -- Stay details
  "Date d'arrivée" DATE,
  "Date de départ" DATE,
  "Nombre de nuits" INTEGER,
  "Type de chambre" TEXT,
  "Adultes" INTEGER,
  "Enfants" INTEGER,
  "Bébés" INTEGER,
  
  -- Financial
  "Montant total" NUMERIC(15, 2),
  "Montant du panier" NUMERIC(15, 2),
  "Montant restant" NUMERIC(15, 2),
  "Devise" TEXT,
  
  -- Additional fields
  "Commission Booking.com" NUMERIC(15, 2),
  "Méthode de paiement" TEXT,
  "Assurance annulation" NUMERIC(15, 2),
  "Chambres" INTEGER,
  
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_export_hotel ON booking_export(hotel_fk);
CREATE INDEX idx_booking_export_arrival ON booking_export("Date d'arrivée");
CREATE INDEX idx_booking_export_purchase ON booking_export("Date d'achat");

-- ============================================================================
-- EVENTS CALENDAR TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS events_calendar (
  id SERIAL PRIMARY KEY,
  hotel_fk INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  "Événement" TEXT,
  "Début" DATE,
  "Fin" DATE,
  "Indice impact attendu sur la demande /10" NUMERIC(5, 2),
  "Multiplicateur" NUMERIC(10, 4),
  "Pourquoi cet indice" TEXT,
  "Conseils yield" TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_events_hotel ON events_calendar(hotel_fk);
CREATE INDEX idx_events_dates ON events_calendar("Début", "Fin");

-- ============================================================================
-- VIEWS (for UI consumption)
-- ============================================================================

-- View: Booking Tarifs Wide JSON
CREATE OR REPLACE VIEW vw_booking_tarifs_wide_json AS
SELECT 
  m.hotel_fk,
  m."Date",
  m."Jour",
  m."Demande du marché",
  m.date_mise_a_jour,
  jsonb_object_agg(
    c.competitor_name, 
    jsonb_build_object('price', c.price, 'raw_price', c.raw_price)
  ) FILTER (WHERE c.competitor_name IS NOT NULL) AS competitors
FROM booking_tarifs_market m
LEFT JOIN booking_tarifs_competitors c 
  ON m.hotel_fk = c.hotel_fk 
  AND m."Date" = c."Date"
  AND m.date_mise_a_jour = c.date_mise_a_jour
GROUP BY m.hotel_fk, m."Date", m."Jour", m."Demande du marché", m.date_mise_a_jour;

-- View: Booking vs Wide JSON
CREATE OR REPLACE VIEW vw_booking_vs_wide_json AS
SELECT 
  m.hotel_fk,
  m.horizon,
  m."Date",
  m."Demande du marché",
  m.delta AS market_delta,
  m.date_mise_a_jour,
  jsonb_object_agg(
    c.competitor_name,
    jsonb_build_object(
      'price', c.price, 
      'delta', c.delta,
      'raw_price', c.raw_price,
      'raw_delta', c.raw_delta
    )
  ) FILTER (WHERE c.competitor_name IS NOT NULL) AS competitors
FROM booking_vs_market m
LEFT JOIN booking_vs_competitors c
  ON m.hotel_fk = c.hotel_fk
  AND m.horizon = c.horizon
  AND m."Date" = c."Date"
  AND m.date_mise_a_jour = c.date_mise_a_jour
GROUP BY m.hotel_fk, m.horizon, m."Date", m."Demande du marché", m.delta, m.date_mise_a_jour;

-- ============================================================================
-- TRIGGERS (for updated_at)
-- ============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_hotels_updated_at
  BEFORE UPDATE ON hotels
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- USERS & LOGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    role VARCHAR(50) DEFAULT 'user',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS system_logs (
    id SERIAL PRIMARY KEY,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    level VARCHAR(20) NOT NULL, -- info, warning, error
    message TEXT NOT NULL,
    details JSONB,
    source VARCHAR(100)
);

CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- COMMENTS (documentation)
-- ============================================================================

COMMENT ON TABLE hotels IS 'Master list of hotel properties';
COMMENT ON TABLE competitors IS 'Dynamic competitor tracking in long format (no hardcoded columns)';
COMMENT ON TABLE import_runs IS 'Audit log for all Excel ingestion operations';
COMMENT ON TABLE planning_tarifs IS 'Internal rate plans by room type and date';
COMMENT ON TABLE disponibilites IS 'Room availability by type and date';
COMMENT ON TABLE booking_apercu IS 'Booking.com market overview snapshot';
COMMENT ON TABLE booking_tarifs_market IS 'Market demand data from Booking.com';
COMMENT ON TABLE booking_tarifs_competitors IS 'Competitor pricing in long format';
COMMENT ON TABLE booking_vs_market IS 'Historical market comparison';
COMMENT ON TABLE booking_vs_competitors IS 'Historical competitor comparison in long format';
COMMENT ON TABLE booking_export IS 'Reservation data from Booking.com exports';
COMMENT ON TABLE events_calendar IS 'Events and their expected impact on demand';

-- ============================================================================
-- SAMPLE DATA (optional, for testing)
-- ============================================================================

-- Uncomment to insert sample hotel
-- INSERT INTO hotels (hotel_id, hotel_name, city) 
-- VALUES ('H2258', 'Folkestone Opéra', 'Paris')
-- ON CONFLICT (hotel_id) DO NOTHING;
