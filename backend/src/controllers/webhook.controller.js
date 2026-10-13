const { webhookQueue } = require('../queues/_queue');
const Responder = require('../utils/responder');
const fs = require('fs');
const path = require('path');

const handleCallWebhook = async (req, res) => {
  try {
    console.log("[Webhook] Received incoming webhook");
    
    // Construct request log entry
    const logPath = path.join(__dirname, '../../../webhook-log.jsonl');
    const logEntry = {
      timestamp: new Date().toISOString(),
      method: req.method,
      headers: req.headers,
      query: req.query,
      body: req.body,
      ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress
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
      req.body,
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
