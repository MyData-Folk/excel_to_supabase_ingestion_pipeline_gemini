import { parseNumeric, parseDelta, normalizeDate, splitDateTime, parseBookingUpdateTimestamp } from '../../utils/parsers.js';
import { ImportTemplate, IngestSummary } from '../../types.js';
import * as supabaseClient from '../supabase/client.js';

const getCellText = (cell: any): string => {
    if (!cell || cell.value === null || cell.value === undefined) return '';
    if (typeof cell.value === 'object' && cell.value.richText) {
        return cell.value.richText.map((t: any) => t.text).join('');
    }
    if (typeof cell.value === 'object' && cell.value.result !== undefined) {
        return String(cell.value.result);
    }
    return String(cell.value).trim();
};

export class IngestEngine {
    async processFile(
        fileBuffer: ArrayBuffer | Buffer,
        fileName: string,
        template: ImportTemplate,
        hotelId: string,
        hotelName: string,
        isDryRun: boolean = false
    ): Promise<IngestSummary> {
        console.log(`[IngestEngine] Processing ${fileName} (Template: ${template}, DryRun: ${isDryRun})`);

        try {
            const { createRequire } = await import('module');
            const require = createRequire(import.meta.url);
            const ExcelJS = require('exceljs');

            const buffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer as any);
            let workbook = new ExcelJS.Workbook();
            await workbook.xlsx.load(buffer);

            const hotel_fk = await this.resolveHotelId(hotelId, hotelName, isDryRun);
            const runId = isDryRun ? 0 : await supabaseClient.createImportRun(hotel_fk, fileName, template);

            let summary: IngestSummary = {
                rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: []
            };

            switch (template) {
                case 'planning':
                    summary = await this.handlePlanning(workbook, hotel_fk, isDryRun);
                    break;
                case 'booking_lowest':
                    summary = await this.handleBookingLowest(workbook, hotel_fk, isDryRun, hotelId);
                    break;
                case 'booking_export':
                    summary = await this.handleBookingExport(workbook, hotel_fk, isDryRun);
                    break;
                case 'events':
                    summary = await this.handleEvents(workbook, hotel_fk, isDryRun);
                    break;
            }

            this.compactWarnings(summary);

            if (!isDryRun) {
                await supabaseClient.updateImportRun(runId, 'success', { summary, is_dry_run: isDryRun });
            }

            return summary;
        } catch (e: any) {
            console.error('[IngestEngine] CRITICAL ERROR:', e.message);
            console.error(e.stack);
            throw e;
        }
    }

    private compactWarnings(summary: IngestSummary) {
        const groups: Record<string, { count: number, example: any }> = {};
        summary.warnings.forEach(w => {
            const key = w.message;
            if (!groups[key]) groups[key] = { count: 0, example: w };
            groups[key].count++;
        });

        if (summary.warnings.length > 50) {
            summary.warnings = Object.values(groups).map(g => ({
                rowNumber: 0, column: 'MULTIPLE', message: `${g.example.message} (x${g.count} occurrences)`, raw: g.example.raw
            }));
        }
    }

    private async resolveHotelId(code: string, name: string, isDryRun: boolean): Promise<any> {
        if (isDryRun) return 0;
        return await supabaseClient.upsertHotel(code, name);
    }

    private async handlePlanning(workbook: any, hotel_fk: number, isDryRun: boolean): Promise<IngestSummary> {
        const sheet = workbook.getWorksheet('Planning') || workbook.getWorksheet(1);
        const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };

        let dateRowIndex = -1;
        let dates: { col: number, date: string }[] = [];

        sheet.eachRow((row: any, i: number) => {
            if (dateRowIndex !== -1) return;
            let dateCount = 0;
            row.eachCell((cell: any) => { if (normalizeDate(cell.value)) dateCount++; });
            if (dateCount > 3) dateRowIndex = i;
        });

        if (dateRowIndex === -1) throw new Error('Could not find header row with dates');

        const headerRow = sheet.getRow(dateRowIndex);
        headerRow.eachCell((cell: any, col: number) => {
            const d = normalizeDate(cell.value);
            if (d) dates.push({ col, date: d });
        });

        const dispoData: any[] = [];
        const tarifsData: any[] = [];

        sheet.eachRow((row: any, i: number) => {
            if (i <= dateRowIndex) return;
            const roomType = getCellText(row.getCell(1));
            const ratePlan = getCellText(row.getCell(2));
            const metric = getCellText(row.getCell(3));

            if (!roomType || !metric) return;

            if (metric.toLowerCase().includes('left for sale')) {
                dates.forEach(d => {
                    const rawVal = row.getCell(d.col).value;
                    const rawStr = getCellText(row.getCell(d.col)).toLowerCase();
                    let dispoVal = null;
                    let fermeVal = null;

                    if (rawStr === 'x') { dispoVal = 0; fermeVal = 'x'; } else {
                        const parsed = parseNumeric(rawVal, true);
                        if (parsed.value !== null) dispoVal = parsed.value;
                    }

                    if (dispoVal !== null || fermeVal !== null) {
                        dispoData.push({
                            hotel_fk, date: d.date, type_de_chambre: roomType,
                            disponibilites: dispoVal, ferme_a_la_vente: fermeVal
                        });
                    }
                });
            } else if (metric.toLowerCase().includes('price') || metric.toLowerCase().includes('tarif')) {
                dates.forEach(d => {
                    const rawVal = row.getCell(d.col).value;
                    const parsed = parseNumeric(rawVal, true);
                    if (parsed.value !== null) {
                        tarifsData.push({
                            hotel_fk, date: d.date, type_de_chambre: roomType,
                            plan_tarifaire: ratePlan, tarif: parsed.value
                        });
                    }
                });
            }
        });

        if (!isDryRun) {
            await supabaseClient.batchInsert('disponibilites', dispoData);
            await supabaseClient.batchInsert('planning_tarifs', tarifsData);
        }
        summary.rowsInserted = dispoData.length + tarifsData.length;
        return summary;
    }

    private async handleBookingLowest(workbook: any, hotel_fk: number, isDryRun: boolean, hotelCode: string): Promise<IngestSummary> {
        console.log('[Debug] handleBookingLowest start');
        const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
        const tarifsSheet = workbook.getWorksheet('Tarifs');
        console.log('[Debug] Tarifs sheet found:', !!tarifsSheet);

        const updateRaw = tarifsSheet ? getCellText(tarifsSheet.getCell('G3')) : '';
        const date_mise_a_jour = parseBookingUpdateTimestamp(updateRaw);
        console.log('[Debug] Update timestamp:', date_mise_a_jour);

        if (tarifsSheet) await this.processBookingCompetitors(tarifsSheet, hotel_fk, isDryRun);
        console.log('[Debug] Competitors processed');

        const sheetsConfig = [
            { name: 'Tarifs', numericTable: 'booking_tarifs', infoTable: 'booking_infos_tarifs', hasDelta: false },
            { name: 'vs. Hier', numericTable: 'booking_vs_hier', infoTable: 'booking_infos_vs_hier', hasDelta: true, prefix: 'vs.hier__' },
            { name: 'vs. 3 jours', numericTable: 'booking_vs_3j', infoTable: 'booking_infos_vs_3j', hasDelta: true, prefix: 'vs.3j__' },
            { name: 'vs. 7 jours', numericTable: 'booking_vs_7j', infoTable: 'booking_infos_vs_7j', hasDelta: true, prefix: 'vs.7j__' },
        ];

        const apercuSheet = workbook.getWorksheet('Aperçu');
        if (apercuSheet) await this.processBookingApercu(apercuSheet, hotel_fk, date_mise_a_jour, isDryRun, summary);
        console.log('[Debug] Apercu processed');

        for (const cfg of sheetsConfig) {
            console.log('[Debug] Processing sheet:', cfg.name);
            const sheet = workbook.getWorksheet(cfg.name);
            if (!sheet) continue;
            const numericRows: any[] = [];
            const infoRows: any[] = [];
            const headerRow = sheet.getRow(5);
            const colMap: Map<string, number> = new Map();
            headerRow.eachCell((c: any, i: number) => {
                const t = getCellText(c).trim();
                if (t && t.toLowerCase() !== 'null') colMap.set(t, i);
            });

            if (!isDryRun) {
                for (const [colName] of colMap.entries()) {
                    if (['Jour', 'Date', 'Demande du marché'].includes(colName)) continue;
                    await supabaseClient.ensureCompetitorColumn(cfg.numericTable, colName, 'NUMERIC');
                    await supabaseClient.ensureCompetitorColumn(cfg.infoTable, colName, 'TEXT');
                    if (cfg.hasDelta && cfg.prefix) {
                        const deltaName = `${cfg.prefix}${colName}`;
                        await supabaseClient.ensureCompetitorColumn(cfg.numericTable, deltaName, 'NUMERIC');
                        await supabaseClient.ensureCompetitorColumn(cfg.infoTable, deltaName, 'TEXT');
                    }
                }
            }

            sheet.eachRow((row: any, i: number) => {
                if (i <= 5) return;
                const dateVal = normalizeDate(row.getCell(colMap.get('Date') || 3).value);
                if (!dateVal) return;
                const rowNum: any = { hotel_id: hotel_fk, date_mise_a_jour, Date: dateVal };
                const rowInfo: any = { hotel_id: hotel_fk, date_mise_a_jour, Date: dateVal };
                if (colMap.has('Jour')) {
                    rowNum['Jour'] = getCellText(row.getCell(colMap.get('Jour')));
                    rowInfo['Jour'] = rowNum['Jour'];
                }
                for (const [colName, colIdx] of colMap.entries()) {
                    if (colName === 'Date' || colName === 'Jour') continue;
                    const rawVal = getCellText(row.getCell(colIdx));
                    const parsed = parseNumeric(rawVal);
                    if (parsed.wasCoerced) summary.coercedValues++;
                    rowNum[colName] = parsed.value;
                    rowInfo[colName] = rawVal;
                    if (cfg.hasDelta && cfg.prefix) {
                        const deltaName = `${cfg.prefix}${colName}`;
                        const rawDelta = getCellText(row.getCell(colIdx + 1));
                        const parsedDelta = parseNumeric(rawDelta);
                        rowNum[deltaName] = parsedDelta.value;
                        rowInfo[deltaName] = rawDelta;
                    }
                }
                numericRows.push(rowNum);
                infoRows.push(rowInfo);
            });
            if (!isDryRun) {
                await supabaseClient.batchInsert(cfg.numericTable, numericRows);
                await supabaseClient.batchInsert(cfg.infoTable, infoRows);
            }
            summary.rowsInserted += numericRows.length;
        }
        return summary;
    }

    private async processBookingCompetitors(sheet: any, hotel_fk: number, isDryRun: boolean) {
        const headerRow = sheet.getRow(5);
        const competitors: { name: string, idx: number }[] = [];
        let startCollecting = false;
        headerRow.eachCell((c: any, i: number) => {
            const txt = getCellText(c).trim();
            if (txt === 'Demande du marché') { startCollecting = true; return; }
            if (startCollecting && txt && txt.toLowerCase() !== 'null') competitors.push({ name: txt, idx: i });
        });
        if (!isDryRun && competitors.length > 0) {
            await supabaseClient.upsertCompetitorsNew(hotel_fk, 'booking_lowest_los1', competitors.map(c => ({ name: c.name, order: c.idx })));
        }
    }

    private async processBookingApercu(sheet: any, hotel_fk: number, date_mise_a_jour: string | null, isDryRun: boolean, summary: IngestSummary) {
        const rows: any[] = [];
        const colMap: Map<string, number> = new Map();
        const headerRow = sheet.getRow(5);
        headerRow.eachCell((c: any, i: number) => colMap.set(getCellText(c).trim(), i));
        sheet.eachRow((row: any, i: number) => {
            if (i <= 5) return;
            const dateVal = normalizeDate(row.getCell(colMap.get('Date') || 2).value);
            if (!dateVal) return;
            const obj: any = { hotel_id: hotel_fk, date_mise_a_jour, Date: dateVal };
            const mapping: Record<string, string> = {
                'Jour': 'Jour', 'Votre hôtel le plus bas': 'Votre hôtel le plus bas', 'Tarif le plus bas': 'Tarif le plus bas',
                'médiane du compset': 'médiane du compset', 'Classement des tarifs du compset': 'Classement des tarifs du compset',
                'Demande du marché': 'Demande du marché', 'Booking.com Classement': 'Booking.com Classement',
                'Jours fériés': 'Jours fériés', 'Événements': 'Événements'
            };
            for (const [excelHeader, dbCol] of Object.entries(mapping)) {
                if (colMap.has(excelHeader)) {
                    const idx = colMap.get(excelHeader)!;
                    const val = getCellText(row.getCell(idx));
                    if (['Votre hôtel le plus bas', 'Tarif le plus bas', 'médiane du compset', 'Demande du marché'].includes(dbCol)) {
                        obj[dbCol] = parseNumeric(val).value;
                    } else { obj[dbCol] = val; }
                }
            }
            rows.push(obj);
        });
        if (!isDryRun) await supabaseClient.batchInsert('booking_apercu', rows);
        summary.rowsInserted += rows.length;
    }

    private async handleBookingExport(workbook: any, hotel_fk: number, isDryRun: boolean): Promise<IngestSummary> {
        const sheet = workbook.getWorksheet(1);
        const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
        if (!sheet) return summary;
        const mapping: Record<string, string> = {
            'Etat': 'Etat', 'Référence': 'Référence', 'Hôtel': 'Hôtel', 'Titre': 'Titre', 'Prénom': 'Prénom', 'Nom': 'Nom',
            'E-Mail': 'E-Mail', 'Type de chambre': 'Type de chambre', 'Tarif': 'Tarif', 'Détail du panier': 'Détail du panier',
            'Tarifs multiples': 'Tarifs multiples', 'Demande de réservation': 'Demande de réservation', 'Code promo': 'Code promo',
            'Visibilité du code promo': 'Visibilité du code promo', 'Monnaie': 'Monnaie', 'Mode de paiement': 'Mode de paiement',
            'Plateforme': 'Plateforme', 'Assurance annulation': 'Assurance annulation', 'Etat du paiement': 'Etat du paiement',
            'Produit': 'Produit', 'Type d’origine': 'Type d’origine', 'Origine': 'Origine', 'Partenaire de distribution': 'Partenaire de distribution',
            'Référence partenaire': 'Référence partenaire', 'Evaluation client': 'Evaluation client', 'Langue': 'Langue',
            'Pays': 'Pays', 'Code postal client': 'Code postal client', 'Téléphone': 'Téléphone', 'Moteur de réservation': 'Moteur de réservation',
            'Referrer': 'Referrer', 'Origin': 'Origin', 'Commentaire client (BE seulement)': 'Commentaire client (BE seulement)',
            'Compte société': 'Compte société', 'Utilisateur compte société': 'Utilisateur compte société', 'Société': 'Société',
            'Opt-in hôtel accepté': 'Opt-in hôtel accepté', 'Opt-in partenaires accepté': 'Opt-in partenaires accepté',
            "Motif de l'annulation": "Motif de l'annulation", "Facturation de l'annulation": "Facturation de l'annulation",
            'Montant restant': 'Montant restant', 'Montant total': 'Montant total', 'Montant du panier': 'Montant du panier'
        };
        const headers: Map<string, number> = new Map();
        sheet.getRow(1).eachCell((c: any, i: number) => headers.set(getCellText(c).trim(), i));
        const rows: any[] = [];
        sheet.eachRow((row: any, i: number) => {
            if (i === 1) return;
            const obj: any = { hotel_id: hotel_fk };
            const dateMap = { "Date d'arrivée": "Date d'arrivée", "Date de départ": "Date de départ" };
            for (const [key, dbCol] of Object.entries(dateMap)) {
                if (headers.has(key)) obj[dbCol] = normalizeDate(row.getCell(headers.get(key)!).value);
            }
            const splitMap = {
                "Date d'achat": { date: "Date d'achat", time: "Heure d'achat" },
                "Dernière modification": { date: "Dernière modification", time: "Heure de dernière modification" },
                "Date d'annulation": { date: "Date d'annulation", time: "Heure d'annulation" },
            };
            for (const [key, target] of Object.entries(splitMap)) {
                if (headers.has(key)) {
                    const val = row.getCell(headers.get(key)!).value;
                    const split = splitDateTime(val);
                    obj[target.date] = split.date;
                    obj[target.time] = split.time;
                }
            }
            for (const [header, dbCol] of Object.entries(mapping)) {
                if (!headers.has(header)) continue;
                const cell = row.getCell(headers.get(header)!);
                const val = getCellText(cell);
                if (['Montant total', 'Montant du panier', 'Montant restant', 'Assurance annulation'].includes(header)) {
                    obj[dbCol] = parseNumeric(val).value;
                } else if (['Hôtel (ID)', 'Nuits', 'Chambres', 'Adultes', 'Enfants', 'Bébés', 'Garantie', 'Partenaire de distribution (ID)'].includes(header)) {
                    const p = parseNumeric(val);
                    obj[dbCol] = p.value ? Math.floor(p.value) : null;
                } else { obj[dbCol] = val; }
            }
            rows.push(obj);
        });
        if (!isDryRun) await supabaseClient.batchInsert('booking_export', rows);
        summary.rowsInserted = rows.length;
        return summary;
    }

    private async handleEvents(workbook: any, hotel_fk: number, isDryRun: boolean): Promise<IngestSummary> {
        const sheet = workbook.getWorksheet(1);
        const summary: IngestSummary = { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [], warnings: [] };
        if (!sheet) return summary;
        const rows: any[] = [];
        sheet.eachRow((row: any, i: number) => {
            if (i === 1) return;
            const evt = getCellText(row.getCell(1));
            if (!evt) return;
            rows.push({
                hotel_id: hotel_fk, "Événement": evt,
                "Début": normalizeDate(row.getCell(2).value), "Fin": normalizeDate(row.getCell(3).value),
                "Indice impact attendu sur la demande /10": parseNumeric(row.getCell(4).value).value,
                "Multiplicateur": parseNumeric(row.getCell(5).value).value,
                "Pourquoi cet indice": getCellText(row.getCell(6)), "Conseils yield": getCellText(row.getCell(7))
            });
        });
        if (!isDryRun) await supabaseClient.batchInsert('events_calendar', rows);
        summary.rowsInserted = rows.length;
        return summary;
    }
}
export const ingestEngine = new IngestEngine();
