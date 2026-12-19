require('dotenv').config();
require('./utils/logger');
const express = require('express');
const cors = require('cors');

const apiRoutes = require('./routes/index.routes');
// In-process event-loop queue workers (Unified server process)
if (process.env.START_WORKERS !== 'false') {
  console.log('[Server] Starting in-process queue workers...');
  require('./queues/contact.worker');
  require('./queues/webhook.worker');
  require('./queues/call.worker');
  const { startRetryScheduler } = require('./queues/retry.scheduler');
  startRetryScheduler(60 * 1000);
  const { startDispatcherWorker } = require('./queues/queue.manager');
  startDispatcherWorker(15000);
} else {
  console.log('[Server] Running server without in-process queue workers (START_WORKERS=false).');
}

const { startAiJobMaintenance } = require('./services/ai-agent/jobs.service');
startAiJobMaintenance();


const app = express();

// Configure CORS to support session credentials
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3030',
  credentials: true
}));

// Middleware to handle missing/text-plain Content-Type headers for incoming webhooks
app.use((req, res, next) => {
  if (req.method === 'POST' && (!req.headers['content-type'] || req.headers['content-type'].includes('text/plain'))) {
    req.headers['content-type'] = 'application/json';
  }
  next();
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));



// Express Error Middleware to gracefully handle malformed JSON payloads (HTTP 400 Bad Request)
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    console.warn(`[JSON Parser] Malformed JSON payload received from ${req.ip} on ${req.method} ${req.originalUrl}:`, err.message);
    return res.status(400).json({
      success: false,
      error: 'Invalid JSON payload format'
    });
  }
  next(err);
});


// API Routes
app.use('/api', apiRoutes);

// 404 Handler for unhandled API routes (prevents SPA HTML fallback for API endpoints)
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: 'API endpoint not found' });
});

// Serve Frontend Static Assets
const path = require('path');
const publicPath = path.join(__dirname, '../public/');
app.use(express.static(publicPath, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (filePath.includes(`${path.sep}assets${path.sep}`) || filePath.includes('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

// Fallback for SPA routing (React/Vite router handles other paths)
app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(publicPath, 'index.html'), { cacheControl: false, etag: false, lastModified: false });
});

const PORT = process.env.PORT || 3333;

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Server running on port ${PORT}`);
});
// Trigger nodemon restart for recipient edit endpoint


