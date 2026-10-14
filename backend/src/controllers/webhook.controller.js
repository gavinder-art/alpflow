const { webhookQueue } = require('../queues/_queue');
const Responder = require('../utils/responder');
const fs = require('fs');
const path = require('path');

const handleCallWebhook = async (req, res) => {
  try {
    const rawBody = req.body;
    const timestamp = new Date().toISOString();
    const sourceIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

    let formattedJson;
    try {
      const parsed = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
      formattedJson = JSON.stringify(parsed, null, 2);
    } catch {
      formattedJson = typeof rawBody === 'object' ? JSON.stringify(rawBody) : String(rawBody);
    }

    console.log(`\n==================== [WEBHOOK RECEIVED: ${req.originalUrl}] ====================`);
    console.log(`Timestamp : ${timestamp}`);
    console.log(`Method    : ${req.method}`);
    console.log(`URL       : ${req.originalUrl}`);
    console.log(`IP        : ${sourceIp}`);
    if (req.query && Object.keys(req.query).length > 0) {
      console.log(`Query     : ${JSON.stringify(req.query)}`);
    }
    console.log(`-------------------- EXACT WEBHOOK JSON PAYLOAD --------------------`);
    console.log(formattedJson);
    console.log(`======================================================================\n`);
    
    // Construct request log entry
    const logPath = path.join(__dirname, '../../../webhook-log.jsonl');
    const logEntry = {
      timestamp,
      method: req.method,
      url: req.originalUrl,
      headers: req.headers,
      query: req.query,
      body: rawBody,
      ip: sourceIp
    };

    // Append to file asynchronously
    fs.appendFile(logPath, JSON.stringify(logEntry) + '\n', (err) => {
      if (err) {
        console.error('[Webhook Logger] Failed to write log:', err.message);
      } else {
        console.log(`[Webhook Logger] Logged details to: ${logPath}`);
      }
    });

    await webhookQueue.add(
      'webhook-job',
      rawBody,
    );
    return Responder.success(res, { success: true, message: 'Webhook queued successfully' });
  } catch (error) {
    console.error('Error queuing webhook:', error.message);
    return Responder.error(res, 'Failed to queue webhook.');
  }
};

module.exports = {
  handleCallWebhook
};
