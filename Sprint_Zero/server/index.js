// PetArt API. Run with `node index.js` (port 3001 by default).
require('./env');
const express = require('express');
const cors = require('cors');
const { ApiError } = require('./lib/errors');

const app = express();
app.set('trust proxy', false); // guests are rate limited by req.ip

app.use(cors({
  origin: 'http://localhost:5173',
  allowedHeaders: ['Authorization', 'X-Guest-Id', 'Content-Type'],
  methods: ['GET', 'POST', 'OPTIONS'],
}));
app.use(express.json({ limit: '100kb' }));

app.use('/api', require('./routes/me'));
app.use('/api', require('./routes/uploads'));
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
  console.error('Unexpected error:', err.message || err);
  res.status(500).json({ error: 'server_error', message: 'Something went wrong. Please try again.' });
});

const port = Number(process.env.PORT) || 3001;
// Listen on this computer only (not the local network) unless HOST is set on purpose.
const host = process.env.HOST || 'localhost';
const server = app.listen(port, host, () => console.log(`PetArt API listening on http://localhost:${port}`));
// Portrait generation can take ~90s; give every request up to 3 minutes.
server.requestTimeout = 180_000;
server.headersTimeout = 60_000;
