
import * as ExcelJSModule from 'exceljs';
import { supabase } from './supabase';
import { parseNumeric, parseDelta, normalizeDate, splitDateTime, parseBookingUpdateTimestamp, isSkipRow } from '../utils/parsers';
import { ImportTemplate, IngestSummary, BookingHorizon } from '../types';

// Handle different ESM export styles from CDNs (esm.sh / unpkg)
const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;

/**
 * Defensive utility to extract text from an ExcelJS cell.
 * Prevents "TypeError: Cannot read properties of null (reading 'toString')"
 */
const getCellText = (cell: any): string => {
  if (!cell || cell.value === null || cell.value === undefined) return '';
  if (typeof cell.value === 'object' && cell.value.richText) {
    return cell.value.richText.map((t: any) => t.text).join('');
  }
  if (typeof cell.value === 'object' && cell.value.result !== undefined) {
    return String(cell.value.result); // Handle formula results
  }
  return String(cell.value).trim();
};

export class IngestEngine {
  async processFile(
    fileBuffer: ArrayBuffer, 
    fileName: string, 
    template: ImportTemplate, 
    hotelId: string, 
    hotelName: string,
    isDryRun: boolean = false
  ): Promise<IngestSummary> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(fileBuffer);

    // 1. Ensure Property exists
    const hotel_db_id = await supabase.upsertHotel(hotelId, hotelName);
    
    // 2. Log the Run
    const runId = await supabase.createImportRun(hotel_db_id, fileName, template);

    let summary: IngestSummary = {
      rowsInserted: 0,
      rowsSkipped: 0,
      coercedValues: 0,
      errors: [],
      warnings: []
    };

    try {
      switch (template) {
        case 'planning':
          summary = await this.handlePlanning(workbook, hotel_db_id, isDryRun);
          break;
        case 'booking_lowest':
          summary = await this.handleBookingLowest(workbook, hotel_db_id, isDryRun);
          break;
        case 'booking_export':
          summary = await this.handleBookingExport(workbook, hotel_db_id, isDryRun);
          break;
        case 'events':
          summary = await this.handleEvents(workbook, hotel_db_id, isDryRun);
          break;
      }
      
      await supabase.updateImportRun(runId, 'success', { summary, is_dry_run: isDryRun });
    } catch (e: any) {
      summary.errors.push(e.message);
      await supabase.updateImportRun(runId, 'failed', { error: e.message, summary });
      throw e;
    }

    return summary;
  }

  private async handlePlanning(workbook: any, hotel_fk: string, isDryRun: boolean): Promise<IngestSummary> {
    const sheet = workbook.getWorksheet('Planning') || workbook.getWorksheet(1);
    if (!sheet) throw new Error('Sheet "Planning" not found');

    const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
    const dates: string[] = [];
    
    const headerRow = sheet.getRow(1);
    headerRow.eachCell((cell: any, colNumber: number) => {
      if (colNumber > 1) {
        const d = normalizeDate(cell.value);
        if (d) dates.push(d);
      }
    });

    const tarifs: any[] = [];
    const dispo: any[] = [];
    let currentRoomType = '';

    sheet.eachRow((row: any, rowNumber: number) => {
      if (rowNumber <= 1) return;
      const firstCol = getCellText(row.getCell(1));
      if (!firstCol) return;

      if (row.actualCellCount < 5 && !firstCol.includes('Left for sale') && !firstCol.includes('Rate plan')) {
        currentRoomType = firstCol;
        return;
      }

      if (!currentRoomType) return;

      if (firstCol === 'Left for sale') {
        dates.forEach((date, idx) => {
          const cell = row.getCell(idx + 2);
          const rawVal = cell.value;
          const isFerme = String(rawVal || '').toLowerCase() === 'x';
          const num = parseNumeric(rawVal);
          if (num.wasCoerced && !isFerme) {
            summary.coercedValues++;
            summary.warnings.push({ rowNumber, column: `Col ${idx + 2}`, message: `Coerced '${rawVal}' to 0`, raw: rawVal });
          }
          
          dispo.push({
            hotel_fk, date, type_de_chambre: currentRoomType,
            disponibilites: isFerme ? 0 : num.value,
            ferme_a_la_vente: isFerme ? 'x' : null
          });
        });
        summary.rowsInserted += dates.length;
      } else if (firstCol !== currentRoomType) {
        dates.forEach((date, idx) => {
          const rawVal = row.getCell(idx + 2).value;
          const num = parseNumeric(rawVal);
          if (num.wasCoerced) {
            summary.coercedValues++;
            summary.warnings.push({ rowNumber, column: `Col ${idx + 2}`, message: `Coerced '${rawVal}' to 0 for rate plan ${firstCol}`, raw: rawVal });
          }
          
          tarifs.push({
            hotel_fk, date, type_de_chambre: currentRoomType, plan_tarifaire: firstCol, tarif: num.value
          });
        });
        summary.rowsInserted += dates.length;
      }
    });

    if (!isDryRun) {
      await supabase.batchInsert('planning_tarifs', tarifs);
      await supabase.batchInsert('disponibilites', dispo);
    }
    return summary;
  }

  private async handleBookingLowest(workbook: any, hotel_fk: string, isDryRun: boolean): Promise<IngestSummary> {
    const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
    
    const tarifsSheet = workbook.getWorksheet('Tarifs');
    const updateRaw = tarifsSheet ? getCellText(tarifsSheet.getCell('G3')) : '';
    const date_mise_a_jour = parseBookingUpdateTimestamp(updateRaw);

    const apercuSheet = workbook.getWorksheet('Aperçu');
    if (apercuSheet) {
      const data: any[] = [];
      apercuSheet.eachRow((row: any, i: number) => {
        if (i < 5) return;
        if (isSkipRow(row.values as any[])) {
          summary.rowsSkipped++;
          summary.warnings.push({ rowNumber: i, message: `Skipped marker row: ${getCellText(row.getCell(1))}` });
          return;
        }
        const date = normalizeDate(row.getCell(3).value);
        if (!date) return;

        data.push({
          hotel_fk, date_mise_a_jour,
          Jour: getCellText(row.getCell(2)),
          Date: date,
          "Votre hôtel le plus bas": parseNumeric(row.getCell(4).value).value,
          "Classement des tarifs du compset": getCellText(row.getCell(5)),
          "Demande du marché": parseNumeric(row.getCell(6).value).value,
          "Booking.com Classement": getCellText(row.getCell(7)),
          "Jours fériés": getCellText(row.getCell(8)),
          "Événements": getCellText(row.getCell(9)),
          raw_row: row.values
        });
      });
      if (!isDryRun) await supabase.batchInsert('booking_apercu', data);
      summary.rowsInserted += data.length;
    }

    if (tarifsSheet) {
      const competitors: string[] = [];
      const headerRow = tarifsSheet.getRow(4);
      headerRow.eachCell((c: any, col: number) => { if (col > 4) competitors.push(getCellText(c)); });
      if (!isDryRun) await supabase.upsertCompetitors(hotel_fk, 'booking', competitors);

      const mData: any[] = [];
      const cData: any[] = [];
      tarifsSheet.eachRow((row: any, i: number) => {
        if (i < 5 || isSkipRow(row.values as any[])) return;
        const date = normalizeDate(row.getCell(3).value);
        if (!date) return;

        mData.push({
          hotel_fk, date_mise_a_jour, Date: date, Jour: getCellText(row.getCell(2)),
          "Demande du marché": parseNumeric(row.getCell(4).value).value,
          raw_row: row.values
        });

        competitors.forEach((name, idx) => {
          const raw = getCellText(row.getCell(idx + 5));
          const parsed = parseNumeric(raw);
          if (parsed.wasCoerced) summary.coercedValues++;
          cData.push({
            hotel_fk, date_mise_a_jour, Date: date, competitor_name: name,
            price: parsed.value, raw_price: raw
          });
        });
      });
      if (!isDryRun) {
        await supabase.batchInsert('booking_tarifs_market', mData);
        await supabase.batchInsert('booking_tarifs_competitors', cData);
      }
      summary.rowsInserted += mData.length + cData.length;
    }

    const horizons: Record<string, BookingHorizon> = {
      'vs. Hier': 'hier',
      'vs. 3 jours': '3j',
      'vs. 7 jours': '7j'
    };

    for (const [sheetName, horizon] of Object.entries(horizons)) {
      const vsSheet = workbook.getWorksheet(sheetName);
      if (!vsSheet) continue;

      const comps: string[] = [];
      vsSheet.getRow(4).eachCell((c: any, col: number) => {
        if (col >= 6 && (col % 2 === 0)) comps.push(getCellText(c));
      });

      const vmData: any[] = [];
      const vcData: any[] = [];

      vsSheet.eachRow((row: any, i: number) => {
        if (i < 5 || isSkipRow(row.values as any[])) return;
        const date = normalizeDate(row.getCell(3).value);
        if (!date) return;

        vmData.push({
          hotel_fk, date_mise_a_jour, horizon, Date: date,
          "Demande du marché": parseNumeric(row.getCell(4).value).value,
          delta: parseDelta(row.getCell(5).value).value
        });

        comps.forEach((name, idx) => {
          const pCol = 6 + (idx * 2);
          const dCol = 7 + (idx * 2);
          const rawP = getCellText(row.getCell(pCol));
          const rawD = getCellText(row.getCell(dCol));

          vcData.push({
            hotel_fk, date_mise_a_jour, horizon, Date: date, competitor_name: name,
            price: parseNumeric(rawP).value,
            delta: parseDelta(rawD).value,
            raw_price: rawP,
            raw_delta: rawD
          });
        });
      });
      if (!isDryRun) {
        await supabase.batchInsert('booking_vs_market', vmData);
        await supabase.batchInsert('booking_vs_competitors', vcData);
      }
      summary.rowsInserted += vmData.length + vcData.length;
    }

    return summary;
  }

  private async handleBookingExport(workbook: any, hotel_fk: string, isDryRun: boolean): Promise<IngestSummary> {
    const sheet = workbook.getWorksheet(1);
    const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
    const rows: any[] = [];
    if (!sheet) return summary;

    const headers: string[] = [];
    sheet.getRow(1).eachCell((c: any) => headers.push(getCellText(c)));

    sheet.eachRow((row: any, i: number) => {
      if (i === 1) return;
      const obj: any = { hotel_fk };
      headers.forEach((h, idx) => {
        const val = row.getCell(idx + 1).value;
        if (['Date d\'achat', 'Dernière modification', 'Date d\'annulation'].includes(h)) {
          const split = splitDateTime(val);
          obj[h] = split.date;
          obj[`Heure d'${h.toLowerCase().replace("date d'", "")}`] = split.time;
        } else if (['Montant total', 'Montant du panier', 'Montant restant'].includes(h)) {
          const p = parseNumeric(val);
          obj[h] = p.value;
          if (p.wasCoerced) {
            summary.coercedValues++;
            summary.warnings.push({ rowNumber: i, column: h, message: `Coerced value '${val}' to 0` });
          }
        } else {
          obj[h] = val;
        }
      });
      rows.push(obj);
      summary.rowsInserted++;
    });

    if (!isDryRun) await supabase.batchInsert('booking_export', rows);
    return summary;
  }

  private async handleEvents(workbook: any, hotel_fk: string, isDryRun: boolean): Promise<IngestSummary> {
    const sheet = workbook.getWorksheet(1);
    const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
    const rows: any[] = [];
    if (!sheet) return summary;

    sheet.eachRow((row: any, i: number) => {
      if (i === 1) return;
      rows.push({
        hotel_fk,
        "Événement": getCellText(row.getCell(1)),
        "Début": normalizeDate(row.getCell(2).value),
        "Fin": normalizeDate(row.getCell(3).value),
        "Indice impact attendu sur la demande /10": parseNumeric(row.getCell(4).value).value,
        "Multiplicateur": parseNumeric(row.getCell(5).value).value,
        "Pourquoi cet indice": getCellText(row.getCell(6)),
        "Conseils yield": getCellText(row.getCell(7))
      });
      summary.rowsInserted++;
    });

    if (!isDryRun) await supabase.batchInsert('events_calendar', rows);
    return summary;
  }
}

export const ingestEngine = new IngestEngine();
