import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { encryptSecret, decryptSecret } from './crypto';

export interface SupabaseSettings {
    supabase_url: string;
    supabase_service_role_key: string;
    recent_user?: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'settings.sqlite');

/**
 * SQLite-based settings store for Supabase credentials
 * Stores encrypted Service Role Key using AES-256-GCM
 */
class SettingsStore {
    private db: Database.Database;

    constructor() {
        // Ensure data directory exists
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
        }

        this.db = new Database(DB_PATH);
        this.initializeDatabase();
    }

    private initializeDatabase() {
        this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        supabase_url TEXT NOT NULL,
        supabase_service_role_key_enc TEXT NOT NULL,
        recent_user TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

        // Defensive: Check if recent_user column exists (for migrations from older versions)
        const info = this.db.prepare("PRAGMA table_info(app_settings)").all() as any[];
        const hasRecentUser = info.some(col => col.name === 'recent_user');

        if (!hasRecentUser) {
            try {
                this.db.exec("ALTER TABLE app_settings ADD COLUMN recent_user TEXT");
                console.log('Successfully added recent_user column to app_settings');
            } catch (e) {
                console.error('Failed to add recent_user column', e);
            }
        }
    }

    /**
     * Saves Supabase settings (encrypts the service role key)
     */
    saveSettings(url: string, serviceRoleKey: string, recentUser?: string): void {
        const encrypted = encryptSecret(serviceRoleKey);

        const stmt = this.db.prepare(`
      INSERT INTO app_settings (id, supabase_url, supabase_service_role_key_enc, recent_user, updated_at)
      VALUES (1, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        supabase_url = excluded.supabase_url,
        supabase_service_role_key_enc = excluded.supabase_service_role_key_enc,
        recent_user = excluded.recent_user,
        updated_at = excluded.updated_at
    `);

        stmt.run(url, encrypted, recentUser || null);
    }

    /**
     * Retrieves and decrypts Supabase settings
     * Returns null if not configured
     */
    getSettings(): SupabaseSettings | null {
        const row = this.db.prepare('SELECT supabase_url, supabase_service_role_key_enc, recent_user FROM app_settings WHERE id = 1').get() as
            { supabase_url: string; supabase_service_role_key_enc: string; recent_user: string | null } | undefined;

        if (!row) return null;

        try {
            const decrypted = decryptSecret(row.supabase_service_role_key_enc);
            return {
                supabase_url: row.supabase_url,
                supabase_service_role_key: decrypted,
                recent_user: row.recent_user || undefined
            };
        } catch (e) {
            console.error('Failed to decrypt settings:', e);
            return null;
        }
    }

    /**
     * Checks if settings are configured
     */
    hasSettings(): boolean {
        const row = this.db.prepare('SELECT 1 FROM app_settings WHERE id = 1').get();
        return !!row;
    }

    /**
     * Closes the database connection
     */
    close(): void {
        this.db.close();
    }
}

// Singleton instance
export const settingsStore = new SettingsStore();
