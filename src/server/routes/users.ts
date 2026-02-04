import { Router } from 'express';
import * as supabaseClient from '../../supabase/client.js';

const router = Router();

/**
 * GET /api/users
 * List all users
 */
router.get('/', async (req, res) => {
    try {
        const users = await supabaseClient.listUsers();
        res.json(users);
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * POST /api/users
 * Upsert a user
 */
router.post('/', async (req, res) => {
    const { username, role } = req.body;
    if (!username) {
        return res.status(400).json({ error: 'username is required' });
    }

    try {
        await supabaseClient.upsertUser(username, role || 'user');
        await supabaseClient.logSystemEvent('info', `User upserted: ${username}`, { role }, 'API');
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
