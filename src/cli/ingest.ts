import 'dotenv/config';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
// const ExcelJS = require('exceljs'); // Removed unused
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ingestEngine } from '../ingest/ingestEngine.js';
import { ImportTemplate } from '../../types.js';

/**
 * CLI tool for Excel ingestion
 * Usage: npm run ingest -- --file="path/to/file.xlsx" --template="planning" --hotel_id="H2258" --hotel_name="Hotel Name" [--dry-run]
 */

interface CliArgs {
    file?: string;
    template?: string;
    hotel_id?: string;
    hotel_name?: string;
    'dry-run'?: boolean;
}

function parseArgs(): CliArgs {
    const args: CliArgs = {};

    process.argv.slice(2).forEach(arg => {
        const match = arg.match(/^--([^=]+)(?:=(.+))?$/);
        if (match) {
            const key = match[1];
            const value = match[2] || 'true';
            (args as any)[key] = value === 'true' ? true : value;
        }
    });

    return args;
}

function printUsage() {
    console.log(`
╔═══════════════════════════════════════════════════════════════════════════╗
║                     EXCEL-SUPABASE INGESTION CLI                          ║
╚═══════════════════════════════════════════════════════════════════════════╝

Usage:
  npm run ingest -- --file="<path>" --template="<type>" --hotel_id="<id>" --hotel_name="<name>" [--dry-run]

Required Arguments:
  --file         Path to Excel file (.xlsx)
  --template     Template type: planning | booking_lowest | booking_export | events
  --hotel_id     Hotel internal code (e.g., H2258)
  --hotel_name   Hotel display name (e.g., "Folkestone Opéra")

Optional Arguments:
  --dry-run      Preview ingestion without writing to database

Examples:
  npm run ingest -- --file="data/planning.xlsx" --template="planning" --hotel_id="H2258" --hotel_name="Folkestone Opéra"
  npm run ingest -- --file="data/booking.xlsx" --template="booking_lowest" --hotel_id="H2258" --hotel_name="Folkestone Opéra" --dry-run

Environment Variables Required:
  APP_MASTER_KEY    Encryption key for Supabase credentials (32+ bytes)

Note: Supabase settings must be configured before running ingestion.
      Use the web UI Settings page to configure Supabase URL and Service Role Key.
`);
}

async function main() {
    const args = parseArgs();

    // Validate required arguments
    if (!args.file || !args.template || !args.hotel_id || !args.hotel_name) {
        printUsage();
        process.exit(1);
    }

    const validTemplates: ImportTemplate[] = ['planning', 'booking_lowest', 'booking_export', 'events'];
    if (!validTemplates.includes(args.template as ImportTemplate)) {
        console.error(`❌ Invalid template: ${args.template}`);
        console.error(`   Valid templates: ${validTemplates.join(', ')}`);
        process.exit(1);
    }

    const filePath = resolve(args.file);
    const isDryRun = args['dry-run'] || false;

    console.log(`
╔═══════════════════════════════════════════════════════════════════════════╗
║                     STARTING INGESTION PIPELINE                           ║
╚═══════════════════════════════════════════════════════════════════════════╝
`);

    console.log(`📁 File:        ${filePath}`);
    console.log(`📋 Template:    ${args.template}`);
    console.log(`🏨 Hotel ID:    ${args.hotel_id}`);
    console.log(`🏨 Hotel Name:  ${args.hotel_name}`);
    console.log(`🔍 Mode:        ${isDryRun ? 'DRY RUN (preview only)' : 'LIVE (writing to database)'}`);
    console.log('');

    try {
        // Read file
        console.log('📖 Reading Excel file...');
        const fileBuffer = readFileSync(filePath);

        // Process
        console.log('⚙️  Processing...');
        const startTime = Date.now();

        const summary = await ingestEngine.processFile(
            fileBuffer,
            args.file,
            args.template as ImportTemplate,
            args.hotel_id,
            args.hotel_name,
            isDryRun
        );

        const duration = ((Date.now() - startTime) / 1000).toFixed(2);

        // Display results
        console.log('');
        console.log(`╔═══════════════════════════════════════════════════════════════════════════╗`);
        console.log(`║                          INGESTION COMPLETE                               ║`);
        console.log(`╚═══════════════════════════════════════════════════════════════════════════╝`);
        console.log('');
        console.log(`✅ Status:           ${summary.errors.length > 0 ? 'FAILED' : 'SUCCESS'}`);
        console.log(`⏱️  Duration:         ${duration}s`);
        console.log(`📊 Rows Inserted:    ${summary.rowsInserted}`);
        console.log(`⚠️  Rows Skipped:     ${summary.rowsSkipped}`);
        console.log(`🔄 Values Coerced:   ${summary.coercedValues}`);
        console.log('');

        if (summary.warnings.length > 0) {
            console.log(`⚠️  Warnings (${summary.warnings.length}):`);
            summary.warnings.slice(0, 10).forEach(w => {
                console.log(`   Row ${w.rowNumber}: ${w.message}`);
            });
            if (summary.warnings.length > 10) {
                console.log(`   ... and ${summary.warnings.length - 10} more`);
            }
            console.log('');
        }

        if (summary.errors.length > 0) {
            console.log(`❌ Errors (${summary.errors.length}):`);
            summary.errors.forEach(err => {
                console.log(`   ${err}`);
            });
            console.log('');
            process.exit(1);
        }

        console.log('✨ Ingestion completed successfully!');
        process.exit(0);

    } catch (error: any) {
        console.error('');
        console.error('╔═══════════════════════════════════════════════════════════════════════════╗');
        console.error('║                          INGESTION FAILED                                 ║');
        console.error('╚═══════════════════════════════════════════════════════════════════════════╝');
        console.error('');
        console.error(`❌ Error: ${error.message}`);
        console.error('');

        if (error.stack) {
            console.error('Stack trace:');
            console.error(error.stack);
        }

        process.exit(1);
    }
}

main();
