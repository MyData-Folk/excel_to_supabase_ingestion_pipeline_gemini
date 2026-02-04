import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import settingsRouter from './routes/settings';
import ingestRouter from './routes/ingest';
import hotelsRouter from './routes/hotels';
import usersRouter from './routes/users';
import logsRouter from './routes/logs';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API Routes
app.use('/api/settings', settingsRouter);
app.use('/api/ingest', ingestRouter);
app.use('/api/hotels', hotelsRouter);
app.use('/api/users', usersRouter);
app.use('/api/logs', logsRouter);

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve static frontend in production
if (process.env.NODE_ENV === 'production') {
    const distPath = path.join(__dirname, '../../dist');
    app.use(express.static(distPath));

    app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
    });
}

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Server error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`📊 API endpoints:`);
    console.log(`   - POST /api/settings`);
    console.log(`   - GET  /api/settings/status`);
    console.log(`   - POST /api/settings/test`);
    console.log(`   - POST /api/ingest`);
    console.log(`   - GET  /api/hotels`);
    console.log(`   - GET  /api/health`);

    if (!process.env.APP_MASTER_KEY) {
        console.warn('⚠️  WARNING: APP_MASTER_KEY not set. Encryption will fail.');
    }
});

export default app;
