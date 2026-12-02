// PetArt API. Run with `npm start` (port 3001 by default).
// Order matters: load the environment, THEN install the meters (before anything creates an
// OpenAI client, because the SDK keeps a reference to fetch), THEN everything else.
// The OpenAI meter records every photo check; the Google meter watches Google calls inside a
// portrait job, so a portrait that fails part-way is still counted.
// This file never migrates the database: run `npm run migrate` for that.
require('./env');
require('./lib/openaiMeter').install();
require('./lib/googleMeter').install();

const express = require('express');
const cors = require('cors');
const { ApiError } = require('./lib/errors');
const { runCleanup } = require('./lib/cleanup');
const portraitJob = require('./lib/portraitJob');
const costsApi = require('./lib/costsApi');

const app = express();
// req.ip comes from the socket unless we're told we sit behind a known proxy.
app.set('trust proxy', String(process.env.TRUST_PROXY).toLowerCase() === 'true');

app.use(cors({
  origin: process.env.CLIENT_URL,
  allowedHeaders: ['Authorization', 'X-Guest-Id', 'Content-Type'],
  exposedHeaders: ['Content-Disposition'],
  methods: ['GET', 'POST', 'OPTIONS'],
}));
app.use(express.json({ limit: '100kb' }));

app.use('/api', require('./routes/me'));
app.use('/api', require('./routes/auth'));
app.use('/api', require('./routes/photos'));
app.use('/api', require('./routes/portraits'));
app.use('/api', require('./routes/orders'));
app.use('/api', require('./routes/admin'));

app.use((req, res) => res.status(404).json({ error: 'not_found', message: 'Route not found.' }));

// Every error leaves as { error, message, ...extra }.
app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'validation_error', message: 'Request body must be valid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'validation_error', message: 'Request body is too large.' });
  }
  console.error('Unexpected error:', err.message || err);
  res.status(500).json({ error: 'server_error', message: 'Something went wrong. Please try again.' });
});

const port = Number(process.env.PORT) || 3001;
// Listen on this computer only (not the local network) unless HOST is set on purpose.
const host = process.env.HOST || 'localhost';
app.listen(port, host, () => {
  console.log(`PetArt API listening on http://localhost:${port}`);
  const engineMode = require('./lib/portraitEngine').engineName();
  const aiStub = require('./lib/openai').isStubbed();
  console.log(`Portrait engine: ${engineMode === 'stub' ? 'stub (free placeholder, no Google call)' : 'real (Google, paid)'} | AI_STUB=${aiStub} (photo checks ${aiStub ? 'stubbed, no OpenAI call' : 'on OpenAI, paid'})`);

  // Housekeeping now (this also fails portraits left "generating" by a restart) and every 6 hours.
  const cleanup = () => runCleanup({ isRunning: portraitJob.isRunning }).catch((err) => console.error('Cleanup failed:', err.message));
  cleanup();
  setInterval(cleanup, 6 * 60 * 60 * 1000).unref();

  // OpenAI's own spend figure, every 10 minutes (only when OPENAI_ADMIN_KEY is set).
  costsApi.start();
});
