
import { readdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import ExcelJS from 'exceljs';

const MODELS_DIR = 'MODELES DE FICHIERS';

async function diagnose() {
    console.log('Starting diagnosis of model files...');
    const invalidValues: Record<string, number> = {};
    const files = readdirSync(MODELS_DIR).filter(f => f.endsWith('.xlsx') && !f.startsWith('~$'));

    for (const file of files) {
        console.log(`\nAnalyzing ${file}...`);
        try {
            const buffer = readFileSync(join(MODELS_DIR, file));
            const workbook = new ExcelJS.Workbook();
            await workbook.xlsx.load(buffer);

            workbook.eachSheet((sheet, id) => {
                console.log(`  Sheet: ${sheet.name} (Rows: ${sheet.rowCount})`);

                // Sample 500 rows to find non-numeric stuff
                let rowCount = 0;
                sheet.eachRow((row, rowNumber) => {
                    rowCount++;
                    row.eachCell((cell, colNumber) => {
                        const val = cell.value;
                        if (val && typeof val !== 'number') {
                            let str = '';
                            if (typeof val === 'object') {
                                if ((val as any).richText) str = (val as any).richText.map((t: any) => t.text).join('');
                                else if ((val as any).result) str = String((val as any).result);
                                else str = JSON.stringify(val);
                            } else {
                                str = String(val).trim();
                            }

                            // If it looks like it SHOULD be a number but isn't
                            // (heuristic: longer than 2 chars, contains digits, but fails parseFloat)
                            // Or just collect ALL string values to see what we have
                            // Filter out obvious text
                            const isLikelyText = /^[a-zA-Z\s]+$/.test(str);
                            const isDate = normalizeDateCHeck(val);

                            if (!isLikelyText && !isDate) {
                                // removing spaces/formatting to see if it parses
                                const simple = str.replace(/[\s,.]/g, '');
                                if (!/^\d+$/.test(simple)) {
                                    // It has non-digit chars
                                    invalidValues[str] = (invalidValues[str] || 0) + 1;
                                }
                            }
                        }
                    });
                });
            });

        } catch (e: any) {
            console.error(`  ERROR processing ${file}: ${e.message}`);
        }
    }

    console.log('\n--- POTENTIAL NON-NUMERIC ISSUES SUMMARY ---');
    console.table(Object.entries(invalidValues).sort((a, b) => b[1] - a[1]).slice(0, 50));
}

function normalizeDateCHeck(value: any) {
    if (value instanceof Date) return true;
    return false;
}

diagnose();
