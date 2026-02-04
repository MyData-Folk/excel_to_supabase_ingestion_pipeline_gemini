
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfig {
  url: string;
  key: string;
}

export class SupabaseService {
  private config: SupabaseConfig | null = null;
  private client: SupabaseClient | null = null;

  constructor() {
    const saved = localStorage.getItem('rms_supabase_config');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.url && parsed.key) {
          this.config = parsed;
          this.client = createClient(parsed.url, parsed.key);
        }
      } catch (e) {
        console.error("Failed to load saved Supabase config", e);
      }
    }
  }

  setConfig(config: SupabaseConfig) {
    this.config = config;
    if (config.url && config.key) {
      this.client = createClient(config.url, config.key);
      localStorage.setItem('rms_supabase_config', JSON.stringify(config));
    } else {
      this.client = null;
      localStorage.removeItem('rms_supabase_config');
    }
  }

  isLive() {
    return this.client !== null;
  }

  private getClient(): SupabaseClient {
    if (!this.client) throw new Error("Supabase client not initialized. Configure URL and Key in Settings.");
    return this.client;
  }

  async upsertHotel(hotel_id: string, hotel_name: string): Promise<string> {
    console.log(`[DB] Upserting hotel: ${hotel_id} - ${hotel_name}`);
    if (!this.isLive()) return 'mock-hotel-uuid';

    const { data, error } = await this.getClient()
      .from('hotels')
      .upsert({ hotel_id, hotel_name }, { onConflict: 'hotel_id' })
      .select('id')
      .single();

    if (error) throw error;
    return data.id;
  }

  async createImportRun(hotel_fk: string, source_file_name: string, template: string): Promise<number> {
    console.log(`[DB] Creating import run for ${source_file_name}`);
    if (!this.isLive()) return Math.floor(Math.random() * 1000);

    const { data, error } = await this.getClient()
      .from('import_runs')
      .insert({
        hotel_fk,
        source_file_name,
        template,
        status: 'running',
        started_at: new Date().toISOString(),
        meta: {}
      })
      .select('id')
      .single();

    if (error) throw error;
    return data.id;
  }

  async updateImportRun(runId: number, status: 'success' | 'failed', payload: any) {
    console.log(`[DB] Updating run ${runId} to ${status}`);
    if (!this.isLive()) return;

    const updateData: any = {
      status,
      finished_at: new Date().toISOString(),
      meta: payload.summary || {}
    };

    if (payload.error) updateData.error_message = payload.error;
    if (payload.is_dry_run) updateData.is_dry_run = true;

    const { error } = await this.getClient()
      .from('import_runs')
      .update(updateData)
      .eq('id', runId);

    if (error) console.error("Error updating run status", error);
  }

  async batchInsert(table: string, data: any[]) {
    if (data.length === 0) return;
    console.log(`[DB] Batch inserting ${data.length} rows into ${table}`);
    
    if (!this.isLive()) return;

    // Supabase JS client handles large arrays, but we'll chunk to be safe for very large reports
    const chunkSize = 500;
    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize);
      const { error } = await this.getClient()
        .from(table)
        .insert(chunk);
      
      if (error) {
        console.error(`Error inserting into ${table}`, error);
        throw error;
      }
    }
  }

  async upsertCompetitors(hotel_fk: string, source: string, competitorNames: string[]) {
    if (competitorNames.length === 0) return;
    console.log(`[DB] Upserting ${competitorNames.length} competitors for ${source}`);
    
    if (!this.isLive()) return;

    const competitors = competitorNames.map(name => ({
      hotel_fk,
      source,
      name
    }));

    const { error } = await this.getClient()
      .from('competitors')
      .upsert(competitors, { onConflict: 'hotel_fk,source,name' });

    if (error) console.error("Error upserting competitors", error);
  }
}

export const supabase = new SupabaseService();
