const crypto = require('crypto');

/**
 * Lightweight In-Process Asynchronous Job Queue
 * Replaces AWS SQS FIFO queues with direct event loop dispatching (setImmediate).
 * Provides the same queue.add(name, data) interface without external network dependencies.
 */
class InMemoryQueue {
  constructor(name) {
    this.name = name;
  }

  async add(jobName, data, options = {}) {
    const jobId = options.jobId || `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const job = {
      id: jobId,
      name: jobName,
      data: data || {},
      timestamp: new Date()
    };

    console.log(`[Queue Dispatcher] Enqueued job "${jobName}" (${jobId}) on ${this.name}`);

    // Asynchronously dispatch job execution without blocking the caller
    setImmediate(async () => {
      try {
        if (this.name === 'contact-upload' || jobName === 'bulk-upload') {
          const { processContactUploadJob } = require('./contact.worker');
          if (typeof processContactUploadJob === 'function') {
            await processContactUploadJob(job);
          }
        } else if (this.name === 'call-trigger' || jobName === 'trigger-call') {
          const { processCallTriggerJob } = require('./call.worker');
          if (typeof processCallTriggerJob === 'function') {
            await processCallTriggerJob(job);
          }
        } else if (this.name === 'webhook-queue' || jobName === 'webhook-job') {
          const { processWebhookJob } = require('./webhook.worker');
          if (typeof processWebhookJob === 'function') {
            await processWebhookJob(job);
          }
        }
      } catch (err) {
        console.error(`[Queue Dispatcher Error] Failed processing job ${jobId} on ${this.name}:`, err.message);
      }
    });

    return {
      id: jobId,
      name: jobName,
      data
    };
  }
}

// Dummy worker interface for compatibility with any legacy worker instantiations
class DummyWorker {
  constructor(queueName, processor) {
    this.queueName = queueName;
    this.processor = processor;
  }
  async close() {
    return Promise.resolve();
  }
}

const contactQueue = new InMemoryQueue('contact-upload');
const webhookQueue = new InMemoryQueue('webhook-queue');
const callQueue = new InMemoryQueue('call-trigger');

module.exports = {
  contactQueue,
  webhookQueue,
  callQueue,
  Worker: DummyWorker
};
