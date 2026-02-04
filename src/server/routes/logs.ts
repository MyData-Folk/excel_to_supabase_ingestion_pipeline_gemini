import { Router } from 'express';
import * as supabaseClient from '../../supabase/client.js';

const router = Router();

/**
 * GET /api/logs
 * List system logs
 */
router.get('/', async (req, res) => {
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    try {
        const logs = await supabaseClient.listLogs(limit);
        res.json(logs);
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
