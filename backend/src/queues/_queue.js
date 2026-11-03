const crypto = require('crypto');

/**
 * Lightweight In-Process Asynchronous Job Queue
 * Replaces AWS SQS FIFO queues with direct event loop dispatching (setImmediate).
 * Provides the same queue.add(name, data) interface without external network dependencies.
 * Includes real-time waiting/active job tracking and getJobCounts() for accurate concurrency guards.
 */
class InMemoryQueue {
  constructor(name) {
    this.name = name;
    this.waitingCount = 0;
    this.activeCount = 0;
  }

  async getJobCounts() {
    return {
      waiting: this.waitingCount,
      active: this.activeCount
    };
  }

  async add(jobName, data, options = {}) {
    const jobId = options.jobId || `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const job = {
      id: jobId,
      name: jobName,
      data: data || {},
      timestamp: new Date()
    };

    this.waitingCount++;
    console.log(`[Queue Dispatcher] Enqueued job "${jobName}" (${jobId}) on ${this.name} (Waiting: ${this.waitingCount}, Active: ${this.activeCount})`);

    // Asynchronously dispatch job execution without blocking the caller
    setImmediate(async () => {
      this.waitingCount = Math.max(0, this.waitingCount - 1);
      this.activeCount++;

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
      } finally {
        this.activeCount = Math.max(0, this.activeCount - 1);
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
