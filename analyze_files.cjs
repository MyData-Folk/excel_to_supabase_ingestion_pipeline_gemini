const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const DIR = 'MODELES DE FICHIERS';
const FILES = {
    export: 'BookingExport(15).xlsx',
    planning: 'H2258 - FOLKESTONE OPERA - Planning (15).xlsx',
    lowest: 'folkestone-opéra_bookingdotcom_lowest_los1_2guests.xlsx'
};

async function analyze() {
    console.log('--- START ANALYSIS ---');

    const results = {};

    // 1. Analyze Booking Export Headers
    try {
        console.log(`\n(1) Analyzing ${FILES.export}...`);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(path.join(DIR, FILES.export));
        const sheet = wb.getWorksheet(1);
        if (sheet) {
            const headers = [];
            sheet.getRow(1).eachCell(c => headers.push(String(c.value).trim()));
            results.export_headers = headers;
        } else {
            // Original error message for no sheet found
            results.export_error = 'No sheet found in export.';
        }
    } catch (e) {
        results.export_error = e.message;
    }

    // 2. Analyze Planning File
    try {
        console.log(`\n(2) Analyzing ${FILES.planning}...`);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(path.join(DIR, FILES.planning));
        results.planning_sheets = wb.worksheets.map(w => w.name);
        results.planning_status = 'success';
    } catch (e) {
        results.planning_error = e.message;
        results.planning_stack = e.stack;
    }

    // 3. Analyze Booking Lowest (Competitors)
    try {
        console.log(`\n(3) Analyzing ${FILES.lowest}...`);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(path.join(DIR, FILES.lowest));
        const sheet = wb.getWorksheet('Tarifs');
        if (sheet) {
            const headers = [];
            sheet.getRow(4).eachCell((c, col) => headers.push({ col, val: String(c.value).trim() }));
            results.lowest_headers = headers;
        } else {
            // Original error message for sheet not found
            results.lowest_error = 'Sheet "Tarifs" not found.';
        }
    } catch (e) {
        results.lowest_error = e.message;
    }

    fs.writeFileSync('analysis.json', JSON.stringify(results, null, 2), 'utf8');
    console.log('Analysis saved to analysis.json');

    console.log('\n--- END ANALYSIS ---');
}

analyze();
