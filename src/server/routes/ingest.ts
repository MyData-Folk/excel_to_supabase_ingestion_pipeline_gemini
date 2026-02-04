import express, { Request, Response } from 'express';
import multer from 'multer';
import { ingestEngine } from '../../ingest/ingestEngine.js';
import { ImportTemplate } from '../../../types.js';
import * as supabaseClient from '../../supabase/client.js';

const router = express.Router();

// Configure multer for file uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
    fileFilter: (req: any, file: any, cb: any) => {
        if (file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
            file.originalname.toLowerCase().endsWith('.xlsx')) {
            cb(null, true);
        } else {
            cb(new Error('Only .xlsx files are allowed'), false);
        }
    }
});

/**
 * POST /api/ingest
 * Handles Excel file upload and ingestion
 */
router.post('/', upload.single('file'), async (req: Request, res: Response) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const { template, hotel_id, hotel_name, is_dry_run } = req.body;

        // Validate required fields
        if (!template || !hotel_id || !hotel_name) {
            return res.status(400).json({
                error: 'Missing required fields: template, hotel_id, hotel_name'
            });
        }

        const validTemplates: ImportTemplate[] = ['planning', 'booking_lowest', 'booking_export', 'events'];
        if (!validTemplates.includes(template)) {
            return res.status(400).json({
                error: `Invalid template. Must be one of: ${validTemplates.join(', ')}`
            });
        }

        const isDryRun = is_dry_run === 'true' || is_dry_run === true;

        // Process the file
        const summary = await ingestEngine.processFile(
            req.file.buffer,
            req.file.originalname,
            template as ImportTemplate,
            hotel_id,
            hotel_name,
            isDryRun
        );

        await supabaseClient.logSystemEvent(
            'info',
            `Ingestion ${isDryRun ? '(DryRun)' : ''} completed for ${hotel_name}`,
            { fileName: req.file.originalname, template, rowsInserted: summary.rowsInserted },
            'IngestAPI'
        );

        res.json(summary);
    } catch (e: any) {
        console.error('Ingestion error:', e);

        const hotelName = req.body.hotel_name || 'unknown';
        await supabaseClient.logSystemEvent(
            'error',
            `Ingestion failed for ${hotelName}`,
            { error: e.message, template: req.body.template },
            'IngestAPI'
        );

        res.status(500).json({
            error: e.message,
            rowsInserted: 0,
            rowsSkipped: 0,
            coercedValues: 0,
            errors: [e.message],
            warnings: []
        });
    }
});

export default router;
