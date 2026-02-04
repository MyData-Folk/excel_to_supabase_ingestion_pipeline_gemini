import express, { Request, Response } from 'express';
import { settingsStore } from '../../settings/settingsStore';
import { resetSupabaseClient, testConnection } from '../../supabase/client';

const router = express.Router();

/**
 * POST /api/settings
 * Saves Supabase URL and Service Role Key (encrypted)
 */
router.post('/', async (req: Request, res: Response) => {
    try {
        const { supabase_url, supabase_service_role_key, recent_user } = req.body;

        // Validate URL
        if (!supabase_url || typeof supabase_url !== 'string') {
            return res.status(400).json({ error: 'supabase_url is required' });
        }

        if (!supabase_url.startsWith('https://')) {
            return res.status(400).json({ error: 'supabase_url must start with https://' });
        }

        // Validate key
        if (!supabase_service_role_key || typeof supabase_service_role_key !== 'string') {
            return res.status(400).json({ error: 'supabase_service_role_key is required' });
        }

        if (supabase_service_role_key.length < 32) {
            return res.status(400).json({ error: 'supabase_service_role_key appears invalid (too short)' });
        }

        // Save settings (key will be encrypted)
        settingsStore.saveSettings(supabase_url, supabase_service_role_key, recent_user);

        // Reset cached client so next request uses new settings
        resetSupabaseClient();

        res.json({ ok: true });
    } catch (e: any) {
        console.error('Error saving settings:', e);
        res.status(500).json({ error: e.message });
    }
});

/**
 * GET /api/settings/status
 * Returns configuration status (URL only, never the key)
 */
router.get('/status', (req: Request, res: Response) => {
    try {
        const settings = settingsStore.getSettings();

        if (!settings) {
            return res.json({
                configured: false,
                supabase_url: null,
                can_connect: false
            });
        }

        res.json({
            configured: true,
            supabase_url: settings.supabase_url,
            recent_user: settings.recent_user,
            can_connect: true // Will be tested in /test endpoint
        });
    } catch (e: any) {
        console.error('Error getting settings status:', e);
        res.status(500).json({ error: e.message });
    }
});

/**
 * POST /api/settings/test
 * Tests the Supabase connection
 */
router.post('/test', async (req: Request, res: Response) => {
    try {
        const result = await testConnection();
        res.json(result);
    } catch (e: any) {
        console.error('Error testing connection:', e);
        res.json({ ok: false, error: e.message });
    }
});

export default router;
