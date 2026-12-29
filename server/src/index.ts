import 'dotenv/config';
import { createHash } from 'node:crypto';
import { setServers } from 'node:dns/promises';
import cors from 'cors';
import express from 'express';
import { TranslationModel } from './models/Translation.js';
import { chesscomRouter } from './routes/chesscom.js';
import { explorerRouter } from './routes/explorer.js';
import { studiesRouter } from './routes/studies.js';
import { connectToDatabase, isDatabaseConnected } from './utils/db.js';
import { createRateLimit } from './utils/rateLimit.js';

if (!process.env.VERCEL) {
  setServers(['1.1.1.1', '8.8.8.8']);
}

const PORT = parseInt(process.env.PORT ?? '4000', 10);

const configuredOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const allowedOrigins =
  configuredOrigins.length > 0
    ? configuredOrigins
    : [
        'http://localhost:5173',
        'http://localhost:4173',
        'http://localhost:4000',
        'http://localhost',
        'https://localhost',
        'capacitor://localhost',
      ];

const app = express();
app.set('trust proxy', 1);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS'));
    },
  })
);
app.use(express.json({ limit: '1mb' }));

const translateRateLimit = createRateLimit({ windowMs: 60_000, max: 40, prefix: 'translate' });
const chesscomRateLimit = createRateLimit({ windowMs: 60_000, max: 120, prefix: 'chesscom' });
const explorerRateLimit = createRateLimit({ windowMs: 60_000, max: 90, prefix: 'explorer' });

app.post('/api/translate', translateRateLimit, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const target = req.body?.target === 'ru' || req.body?.target === 'es' ? req.body.target : 'ru';

  if (!text) {
    return res.status(400).json({ error: 'Text is required' });
  }
  if (text.length > 2000) {
    return res.status(400).json({ error: 'Text is too long' });
  }

  const cacheKey = createHash('sha256').update(`${target}:${text}`).digest('hex');

  try {
    await connectToDatabase();
    const cached = await TranslationModel.findOne({ key: cacheKey })
      .select('translatedText')
      .lean();
    if (cached?.translatedText) {
      return res.json({ translatedText: cached.translatedText });
    }
  } catch {
  }

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      target
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!upstream.ok) {
      return res.status(502).json({ error: `Upstream error (${upstream.status})` });
    }
    const data = await upstream.json();
    const translatedText = Array.isArray(data?.[0])
      ? data[0].map((chunk) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : '')).join('')
      : '';

    if (!translatedText.trim()) {
      return res.status(502).json({ error: 'Empty translation response' });
    }

    try {
      await TranslationModel.updateOne(
        { key: cacheKey },
        { $setOnInsert: { key: cacheKey, target, sourceText: text, translatedText } },
        { upsert: true }
      ).exec();
    } catch {
    }

    return res.json({ translatedText });
  } catch {
    return res.status(502).json({ error: 'Translation request failed' });
  }
});

app.get('/', (_req, res) => {
  res.json({ ok: true, service: 'evalmate-api' });
});

app.get('/api/health', async (_req, res) => {
  try {
    await connectToDatabase();
    res.json({
      ok: true,
      db: isDatabaseConnected() ? 'connected' : 'disconnected',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      db: 'error',
      error: err instanceof Error ? err.message : 'Database connection failed',
    });
  }
});

app.use('/api/chesscom', chesscomRateLimit, chesscomRouter);

app.use('/api/explorer', explorerRateLimit, explorerRouter);

app.use('/api', async (_req, res, next) => {
  try {
    await connectToDatabase();
    next();
  } catch (err) {
    console.error('MongoDB connection error:', err);
    res.status(500).json({ error: 'Database connection failed.' });
  }
});

app.use('/api', studiesRouter);

if (!process.env.VERCEL) {
  connectToDatabase()
    .then(() => {
      console.log('Connected to MongoDB');
      app.listen(PORT, () => {
        console.log(`EvalMate API listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Server startup failed:', err);
      process.exit(1);
    });
}

export default app;