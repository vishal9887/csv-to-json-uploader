const express = require('express');
const dotenv = require('dotenv');
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.get('/process', async (req, res) => {
  res.json({ status: 'started' });
  const processor = require('./processor');
  // run async, do not await so HTTP returns quickly
  processor.main?.().catch(err => {
    console.error('Background job failed:', err);
  });
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
  console.log('GET /process to trigger CSV processing (runs in background).');
});
