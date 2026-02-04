# EXCEL-SUPABASE Revenue Management Pipeline

<div align="center">

![Status](https://img.shields.io/badge/status-production--ready-green)
![Node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)
![TypeScript](https://img.shields.io/badge/typescript-5.8-blue)

**Secure, production-grade ETL pipeline for hotel revenue management data**

[Features](#features) • [Quick Start](#quick-start) • [Architecture](#architecture) • [API](#api-reference) • [CLI](#cli-usage) • [Deployment](#deployment)

</div>

---

## Overview

A full-stack TypeScript application that ingests Excel files from various hotel management systems (Planning, Booking.com, Events) and normalizes them into a Supabase PostgreSQL database. Features encrypted credential storage, server-side processing, and comprehensive error handling.

### Key Features

- 🔐 **Secure by Design**: AES-256-GCM encryption for Supabase credentials, never exposed to client
- 🏨 **Multi-Hotel Support**: Dynamic competitor tracking without hardcoded columns
- 📊 **4 Template Types**: Planning, Booking.com Market Insight, Booking Export, Events Calendar
- 🔄 **Robust Normalization**: Handles French/English number formats, date parsing, missing data
- 📝 **Audit Trail**: Complete import run logging with metadata and error tracking
- 🎯 **Dry Run Mode**: Preview ingestion without database writes
- 🚀 **Production Ready**: Docker support, Coolify compatible, comprehensive error handling

---

## Quick Start

### Prerequisites

- **Node.js** >= 18.0.0
- **Supabase** instance (self-hosted or cloud)
- **PostgreSQL** database via Supabase

### Installation

```bash
# Clone the repository
cd revenue-management-data-pipeline

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env and set APP_MASTER_KEY (32+ bytes)
```

### Generate Encryption Key

```bash
# Generate a secure APP_MASTER_KEY
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the output and set it in `.env`:

```env
APP_MASTER_KEY=your-generated-key-here
```

### Run Database Migration

```bash
# Connect to your Supabase PostgreSQL instance
psql -h <your-supabase-host> -U postgres -d postgres

# Run the migration
\i supabase/migrations/001_init.sql
```

### Start the Application

```bash
# Development mode (runs both frontend and backend)
npm run dev:all

# Or run separately:
npm run dev      # Frontend (Vite) on http://localhost:5173
npm run server   # Backend (Express) on http://localhost:3001
```

### Configure Supabase Settings

1. Open http://localhost:5173
2. Navigate to **Paramètres Supabase** (Settings)
3. Enter your Supabase URL (e.g., `https://yourproject.supabase.co`)
4. Enter your **Service Role Key** (found in Supabase Dashboard → Settings → API)
5. Click **Mettre à jour la connexion**
6. Click **Tester la connexion** to verify

---

## Architecture

### Tech Stack

**Frontend:**
- React 19 + TypeScript
- Vite (build tool)
- Lucide React (icons)

**Backend:**
- Node.js + Express
- TypeScript
- better-sqlite3 (settings storage)
- Multer (file uploads)
- ExcelJS (Excel parsing)

**Database:**
- Supabase (PostgreSQL)
- Long-format tables (no dynamic columns)

### Security Model

```
┌─────────────┐                    ┌──────────────┐
│   Browser   │                    │   Express    │
│  (React UI) │ ──── HTTPS ────▶   │   Server     │
└─────────────┘                    └──────────────┘
                                           │
      Service Role Key                     │
      sent ONCE on setup                   ▼
                                   ┌──────────────┐
                                   │   SQLite     │
                                   │  (encrypted) │
                                   └──────────────┘
                                           │
                                           │ Decrypted
                                           ▼
                                   ┌──────────────┐
                                   │   Supabase   │
                                   │  PostgreSQL  │
                                   └──────────────┘
```

**Key Points:**
- Service Role Key encrypted with AES-256-GCM before storage
- Key never returned to client after initial save
- All database operations happen server-side
- Encryption key (`APP_MASTER_KEY`) stored in environment variables

### Directory Structure

```
revenue-management-data-pipeline/
├── src/
│   ├── server/
│   │   ├── server.ts              # Express app entry point
│   │   └── routes/
│   │       ├── settings.ts        # Settings API endpoints
│   │       └── ingest.ts          # Ingestion API endpoint
│   ├── settings/
│   │   ├── crypto.ts              # AES-256-GCM encryption
│   │   └── settingsStore.ts       # SQLite settings persistence
│   ├── supabase/
│   │   └── client.ts              # Server-side Supabase client
│   ├── ingest/
│   │   └── ingestEngine.ts        # Excel parsing & normalization
│   ├── cli/
│   │   └── ingest.ts              # CLI tool for batch processing
│   └── utils/
│       └── parsers.ts             # Date/numeric parsing utilities
├── supabase/
│   └── migrations/
│       └── 001_init.sql           # Complete database schema
├── data/                          # SQLite database (created at runtime)
├── App.tsx                        # React frontend
├── types.ts                       # Shared TypeScript types
├── .env                           # Environment configuration
└── package.json
```

---

## API Reference

### Settings Endpoints

#### `POST /api/settings`

Save Supabase credentials (encrypted server-side).

**Request:**
```json
{
  "supabase_url": "https://yourproject.supabase.co",
  "supabase_service_role_key": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Response:**
```json
{
  "ok": true
}
```

#### `GET /api/settings/status`

Check configuration status.

**Response:**
```json
{
  "configured": true,
  "supabase_url": "https://yourproject.supabase.co",
  "can_connect": true
}
```

#### `POST /api/settings/test`

Test Supabase connection.

**Response:**
```json
{
  "ok": true
}
```

### Ingestion Endpoint

#### `POST /api/ingest`

Upload and process Excel file.

**Request (multipart/form-data):**
- `file`: Excel file (.xlsx)
- `template`: `planning` | `booking_lowest` | `booking_export` | `events`
- `hotel_id`: Hotel internal code (e.g., `H2258`)
- `hotel_name`: Hotel display name
- `is_dry_run`: `true` | `false` (optional)

**Response:**
```json
{
  "rowsInserted": 1250,
  "rowsSkipped": 5,
  "coercedValues": 12,
  "errors": [],
  "warnings": [
    {
      "rowNumber": 42,
      "column": "Col 5",
      "message": "Coerced '1 234,56' to 1234.56",
      "raw": "1 234,56"
    }
  ]
}
```

---

## CLI Usage

### Basic Ingestion

```bash
npm run ingest -- \
  --file="data/planning.xlsx" \
  --template="planning" \
  --hotel_id="H2258" \
  --hotel_name="Folkestone Opéra"
```

### Dry Run (Preview Only)

```bash
npm run ingest -- \
  --file="data/booking.xlsx" \
  --template="booking_lowest" \
  --hotel_id="H2258" \
  --hotel_name="Folkestone Opéra" \
  --dry-run
```

### Template Types

| Template | Description | Example File |
|----------|-------------|--------------|
| `planning` | Hotel internal pricing & availability | `H2258 - Planning Tarifs.xlsx` |
| `booking_lowest` | Booking.com market insight (Aperçu, Tarifs, vs. sheets) | `folkestone-opéra_bookingdotcom_lowest_los1_2guests.xlsx` |
| `booking_export` | Booking.com reservation exports | `BookingExport(15).xlsx` |
| `events` | Events calendar with demand impact | `DATE SALONS ET EVENEMENTS.xlsx` |

---

## Database Schema

### Core Tables

- **`hotels`**: Master property list (hotel_id, hotel_name)
- **`hotel_competitor_set`**: Dynamic competitor tracking (long format)
- **`import_runs`**: Audit log for all ingestion operations

### Planning Tables

- **`planning_tarifs`**: Rate plans by room type and date
- **`disponibilites`**: Room availability by type and date

### Booking.com Tables

- **`booking_apercu`**: Market overview snapshot
- **`booking_tarifs_market`**: Market demand data
- **`booking_tarifs_competitors`**: Competitor pricing (long format)
- **`booking_vs_market`**: Historical market comparison
- **`booking_vs_competitors`**: Historical competitor comparison (long format)
- **`booking_export`**: Reservation data with split datetime columns

### Events Table

- **`events_calendar`**: Events with expected demand impact

### Views

- **`vw_booking_tarifs_wide_json`**: Competitor pricing pivoted to JSON
- **`vw_booking_vs_wide_json`**: Historical comparison pivoted to JSON

---

## Deployment

### Docker

```dockerfile
# Build
docker build -t rms-pipeline .

# Run
docker run -d \
  -p 3001:3001 \
  -v $(pwd)/data:/app/data \
  -e APP_MASTER_KEY=your-key-here \
  --name rms-pipeline \
  rms-pipeline
```

### Coolify

1. Create new service from Git repository
2. Set environment variables:
   - `APP_MASTER_KEY`: Your encryption key
   - `PORT`: 3001
   - `NODE_ENV`: production
3. Set persistent volume: `/app/data` → `./data`
4. Deploy

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `APP_MASTER_KEY` | ✅ | Encryption key (32+ bytes) |
| `PORT` | ❌ | Server port (default: 3001) |
| `NODE_ENV` | ❌ | `development` or `production` |
| `FRONTEND_URL` | ❌ | CORS origin (default: http://localhost:5173) |

---

## Troubleshooting

### PostgREST Schema Cache

After running migrations, refresh PostgREST schema cache:

```bash
# Via Supabase CLI
supabase db reset

# Or via SQL
NOTIFY pgrst, 'reload schema';
```

### Common Issues

**"APP_MASTER_KEY not set"**
- Ensure `.env` file exists with `APP_MASTER_KEY` set
- Restart server after changing `.env`

**"Supabase settings not configured"**
- Navigate to Settings page in UI
- Enter Supabase URL and Service Role Key
- Click "Mettre à jour la connexion"

**"Failed to decrypt settings"**
- `APP_MASTER_KEY` changed after initial setup
- Delete `data/settings.sqlite` and reconfigure

**Import fails with "table does not exist"**
- Run database migration: `psql ... -f supabase/migrations/001_init.sql`
- Refresh PostgREST cache

---

## Development

### Run Tests

```bash
npm run test
```

### Build for Production

```bash
# Build frontend
npm run build

# Build backend
npm run build:server
```

### Code Structure

- **Parsers** (`utils/parsers.ts`): Robust numeric/date parsing
- **Templates** (`ingest/ingestEngine.ts`): Template-specific logic
- **Encryption** (`settings/crypto.ts`): AES-256-GCM implementation
- **API Routes** (`server/routes/`): Express endpoints

---

## License

Proprietary - All rights reserved

---

## Support

For issues or questions, contact the development team.

**Production URLs:**
- Admin: https://admin.hotelmanager.fr
- API: https://api.hotelmanager.fr
- Frontend: https://hotel.hotelmanager.fr
