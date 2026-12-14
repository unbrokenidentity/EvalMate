import 'dotenv/config';
import { setServers } from 'node:dns/promises';
import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { studiesRouter } from './routes/studies.js';

if (!process.env.VERCEL) {
  setServers(['1.1.1.1', '8.8.8.8']);
}

const PORT = parseInt(process.env.PORT ?? '4000', 10);

const rawOrigins = process.env.CORS_ORIGIN ?? '*';
const allowedOrigins = rawOrigins
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

let connectPromise: Promise<typeof mongoose> | null = null;

async function connectToDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Missing MONGODB_URI environment variable.');
  }
  if (!connectPromise) {
    connectPromise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 10000,
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }
  return connectPromise;
}

const app = express();

app.use(
  cors({
    origin: allowedOrigins.includes('*') ? true : allowedOrigins,
  })
);
app.use(express.json({ limit: '1mb' }));

app.post('/api/translate', async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const target = req.body?.target === 'ru' || req.body?.target === 'es' ? req.body.target : 'ru';

  if (!text) {
    return res.status(400).json({ error: 'Text is required' });
  }

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      target
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const upstream = await fetch(url);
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
      db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      db: 'error',
      error: err instanceof Error ? err.message : 'Database connection failed',
    });
  }
});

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