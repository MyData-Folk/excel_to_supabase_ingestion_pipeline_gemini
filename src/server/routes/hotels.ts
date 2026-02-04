import { Router } from 'express';
import * as supabaseClient from '../../supabase/client.js';

const router = Router();

/**
 * GET /api/hotels
 * List all hotels
 */
router.get('/', async (req, res) => {
    try {
        const hotels = await supabaseClient.listHotels();
        res.json(hotels);
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * POST /api/hotels
 * Add a new hotel
 */
router.post('/', async (req, res) => {
    const { hotel_id, hotel_name } = req.body;
    if (!hotel_id || !hotel_name) {
        return res.status(400).json({ error: 'hotel_id and hotel_name are required' });
    }

    try {
        const id = await supabaseClient.upsertHotel(hotel_id, hotel_name);
        await supabaseClient.logSystemEvent('info', `Hotel added: ${hotel_name} (${hotel_id})`, { id }, 'API');
        res.status(201).json({ id, hotel_id, hotel_name });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * PUT /api/hotels/:id
 * Update an existing hotel
 */
router.put('/:id', async (req, res) => {
    const { id } = req.params;
    const { hotel_id, hotel_name } = req.body;

    try {
        await supabaseClient.updateHotel(Number(id), { hotel_id, hotel_name });
        await supabaseClient.logSystemEvent('info', `Hotel updated: ID ${id}`, { hotel_id, hotel_name }, 'API');
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * DELETE /api/hotels/:id
 * Delete a hotel
 */
router.delete('/:id', async (req, res) => {
    const { id } = req.params;

    try {
        await supabaseClient.deleteHotel(Number(id));
        await supabaseClient.logSystemEvent('warning', `Hotel deleted: ID ${id}`, null, 'API');
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
