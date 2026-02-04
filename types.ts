
export type ImportTemplate = 'planning' | 'booking_lowest' | 'booking_export' | 'events';

export type BookingHorizon = 'hier' | '3j' | '7j';

export interface Hotel {
  id: number;
  hotel_id: string;
  hotel_name: string;
  city?: string;
}

export interface ImportRun {
  id?: number;
  hotel_fk: number;
  source_file_name: string;
  template: ImportTemplate;
  started_at: string;
  finished_at?: string;
  status: 'running' | 'success' | 'failed';
  error_message?: string;
  is_dry_run?: boolean;
  meta: {
    summary?: IngestSummary;
    [key: string]: any;
  };
}

export interface RowWarning {
  rowNumber: number;
  column?: string;
  message: string;
  raw?: any;
}

export interface IngestSummary {
  rowsInserted: number;
  rowsSkipped: number;
  coercedValues: number;
  errors: string[];
  warnings: RowWarning[];
}
