import { format, parse, isValid } from 'date-fns';
import * as ExcelJSModule from 'exceljs';
const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;

/**
 * Robust numeric parser for Revenue Management.
 * Handles: "1 234,56", "1,234.56", "1234.56", "1234,56"
 * Non-numeric text is optionally coerced to 0, otherwise NULL (if strict).
 */
export const parseNumeric = (value: any, strict: boolean = false): { value: number | null; wasCoerced: boolean; raw: string } => {
  if (value === null || value === undefined) return { value: strict ? null : 0, wasCoerced: false, raw: '' };

  const raw = String(value).trim();
  if (!raw) return { value: strict ? null : 0, wasCoerced: false, raw: '' };

  // Common non-numeric markers that should be 0
  const zeroMarkers = ['-', 'n/a', 'na', 'fermé', 'complet', 'épuisé', 'vidange', 'ma', 'zero', 'teste'];
  if (zeroMarkers.includes(raw.toLowerCase())) {
    return { value: 0, wasCoerced: true, raw };
  }

  // Remove spaces and special non-breaking spaces
  let cleaned = raw.replace(/[\s\u00A0\u202F]/g, '');

  // Detect and fix common Excel-to-text issues (e.g. € or % symbols)
  cleaned = cleaned.replace(/[€$%]/g, '');

  const commaIndex = cleaned.lastIndexOf(',');
  const dotIndex = cleaned.lastIndexOf('.');

  if (commaIndex > dotIndex) {
    // Comma is the decimal separator (FR style: 1.234,56 or 1234,56)
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (dotIndex > commaIndex) {
    // Dot is the decimal separator (EN style: 1,234.56 or 1234.56)
    cleaned = cleaned.replace(/,/g, '');
  } else if (commaIndex !== -1) {
    // Only commas (e.g., 1234,56)
    cleaned = cleaned.replace(',', '.');
  }

  const result = parseFloat(cleaned);

  if (isNaN(result)) {
    // If strict, returns null (for DB nullable columns)
    // If not strict, returns 0 (for numeric calculations)
    return { value: strict ? null : 0, wasCoerced: true, raw };
  }

  // Round to 2 decimals to avoid floating point noise in currency
  return { value: Math.round(result * 100) / 100, wasCoerced: false, raw };
};

/**
 * Specifically handles deltas which might contain "+" signs or be percentages
 */
export const parseDelta = (value: any): { value: number | null; wasCoerced: boolean; raw: string } => {
  const raw = String(value || '').trim();
  let cleaned = raw.replace('+', '');
  // % handling? Usually just numeric value
  return parseNumeric(cleaned);
};

/**
 * Normalizes dates to ISO YYYY-MM-DD
 */
export const normalizeDate = (value: any): string | null => {
  if (!value) return null;

  // Handle Excel Serial Dates
  if (typeof value === 'number') {
    const excelEpoch = new Date(1899, 11, 30);
    const d = new Date(excelEpoch.getTime() + value * 24 * 60 * 60 * 1000);
    return format(d, 'yyyy-MM-dd');
  }

  try {
    let d: Date | null = null;
    if (value instanceof Date) {
      d = value;
    } else if (typeof value === 'string') {
      const raw = value.trim();
      // Try parsing common European format DD/MM/YYYY
      if (raw.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
        d = parse(raw, 'dd/MM/yyyy', new Date());
      } else if (raw.match(/^\d{4}-\d{2}-\d{2}$/)) {
        d = new Date(raw);
      } else {
        d = new Date(raw);
      }
    }

    if (d && isValid(d)) {
      return format(d, 'yyyy-MM-dd');
    }
  } catch { }

  return null;
};

/**
 * Splits datetime into ISO Date and Time strings.
 */
export const splitDateTime = (val: any): { date: string | null; time: string | null } => {
  if (!val) return { date: null, time: null };

  let d: Date | null = null;

  if (typeof val === 'number') {
    const excelEpoch = new Date(1899, 11, 30);
    d = new Date(excelEpoch.getTime() + val * 24 * 60 * 60 * 1000); // This preserves time
  } else if (val instanceof Date) {
    d = val;
  } else {
    // String parsing - tricky for Time.
    // Often Excel strings are just Date if no time, or Datetime.
    d = new Date(val);
  }

  if (!d || isNaN(d.getTime())) return { date: null, time: null };

  // Check if it's purely a date (often 00:00:00) vs datetime
  // But caller wants time if present.
  return {
    date: format(d, 'yyyy-MM-dd'),
    time: format(d, 'HH:mm:ss')
  };
};

/**
 * Parses update strings like "Mis à jour 24/01 01:45"
 * Returns ISO string with current year assumption
 */
export const parseBookingUpdateTimestamp = (text: string): string | null => {
  if (!text) return null;
  const match = text.match(/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})/);
  if (!match) return null;

  const now = new Date();
  const year = now.getFullYear();
  const [_, day, month, hour, min] = match;

  const d = new Date(year, parseInt(month) - 1, parseInt(day), parseInt(hour), parseInt(min));
  return d.toISOString();
};

/**
 * Checks if a row is a non-data annotation/marker
 * Updated list based on analysis
 */
export const isSkipRow = (values: any[]): boolean => {
  const skipMarkers = ['LOS2', 'Épuisé', 'Teste', 'N/A', 'Épuisée', 'Complet', 'Fermé'];
  // Be careful not to skip rows that contain valid data mixed with markers
  // But usually these markers appear in the 'Date' column or encompass the whole row
  // We'll refine this usage in the engine.
  // For now simple check:
  return false; // Disable global skip, handle per template
};
