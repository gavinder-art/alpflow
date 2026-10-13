const http = require('http');
const express = require('express');
const axios = require('axios');
const prisma = require('../src/config/prisma');
const { initiateCallApi } = require('../src/controllers/developer.controller');
const webhookWorker = require('../src/queues/webhook.worker');
const callWorker = require('../src/queues/call.worker');

const TARGET_PORT = 9999;
const SERVER_PORT = process.env.PORT || 3333;
const BASE_URL = `http://localhost:${SERVER_PORT}`;

// Captured forwarded webhooks
const receivedWebhooks = [];

async function runVerification() {
  console.log('====================================================');
  console.log('STARTING WEBHOOK FIX VERIFICATION SUITE');
  console.log('====================================================\n');

  // 1. Start target client webhook listener on port 9999
  const app = express();
  app.use(express.json());
  app.post('/webhook', (req, res) => {
    console.log(`[Target Client Webhook] Received webhook payload for call_id: ${req.body.call_id}`);
    receivedWebhooks.push(req.body);
    res.json({ success: true });
  });

  const server = app.listen(TARGET_PORT, () => {
    console.log(`[Target Client Webhook] Listening on http://localhost:${TARGET_PORT}/webhook`);
  });

  try {
    // 2. Setup test data in DB
    const orgId = 'test-webhook-org-id';
    const userId = 'test-webhook-user-id';
    const agentId = 'test-webhook-agent-id';
    const campaignId = 'test-webhook-campaign-id';
    const apiKey = 'test-webhook-api-key-12345';

    await prisma.org.upsert({
      where: { id: orgId },
      update: { name: 'Test Webhook Org', walletBalance: 100 },
      create: { id: orgId, name: 'Test Webhook Org', walletBalance: 100 }
    });

    await prisma.user.upsert({
      where: { id: userId },
      update: {
        org_id: orgId,
        proxy_api_key: apiKey,
        webhook_url: `http://localhost:${TARGET_PORT}/webhook`
      },
      create: {
        id: userId,
        email: 'testwebhook@example.com',
        password: 'password123',
        role: 'ADMIN',
        org_id: orgId,
        proxy_api_key: apiKey,
        webhook_url: `http://localhost:${TARGET_PORT}/webhook`
      }
    });

    await prisma.callAgent.upsert({
      where: { id: agentId },
      update: { user_id: userId, agent_name: 'Test Agent', provider: 'Alpever' },
      create: { id: agentId, user_id: userId, agent_name: 'Test Agent', provider: 'Alpever', workflow_id: 'wf-123' }
    });

    await prisma.campaign.upsert({
      where: { id: campaignId },
      update: {
        org_id: orgId,
        user_id: userId,
        agent_id: agentId,
        is_api: true,
        status: 'ACTIVE',
        webhookTargetUrl: `http://localhost:${TARGET_PORT}/webhook`
      },
      create: {
        id: campaignId,
        org_id: orgId,
        user_id: userId,
        agent_id: agentId,
        name: 'API Test Campaign',
        is_api: true,
        status: 'ACTIVE',
        webhookTargetUrl: `http://localhost:${TARGET_PORT}/webhook`
      }
    });

    console.log('[Setup] Test org, user, agent, and campaign configured.');

    // Helper mock req/res for developer initiate call API
    async function callInitiate(mobileNumber, customerName) {
      return new Promise((resolve, reject) => {
        const req = {
          body: {
            campaign_id: campaignId,
            mobile_number: mobileNumber,
            customer_name: customerName,
            vehicle_number: 'MH-12-AB-1234',
            service_due_date: '2026-08-15'
          },
          user: {
            id: userId,
            role: 'ADMIN',
            org_id: orgId
          }
        };
        const res = {
          status: (code) => ({
            json: (data) => resolve({ statusCode: code, data })
          })
        };
        initiateCallApi(req, res).catch(reject);
      });
    }

    // Helper to simulate incoming webhook from provider to our backend
    async function simulateIncomingProviderWebhook(providerCallId, customerMobile, appCallId) {
      const providerPayload = {
        event_type: 'CC_VOICE_CALL_COMPLETE',
        event_id: `evt-${Math.random().toString(36).substring(2, 9)}`,
        call_id: providerCallId,
        call_status: 'COMPLETED',
        call_duration: 25,
        started_at: new Date(Date.now() - 25000).toISOString(),
        ended_at: new Date().toISOString(),
        customer_mobile: customerMobile,
        phone_number: customerMobile,
        tenant_id: 'internal-tenant-id-123',
        org_id: orgId,
        campaign_id: campaignId,
        user_turns: 5,
        appointment_status: 'Yes',
        meaningful_conversation: true,
        conversation_tone: 'Positive',
        recording_url: 'https://storage.example.com/recording1.mp3',
        voice_call_summary_default: 'Customer booked service appointment.',
        service_slot_booked_at: new Date(Date.now() + 86400 * 2000).toISOString(),
        service_not_booked_reason: null,
        vehicle_kilometers_travelled: '15500',
        alternate_number: '9876543211',
        preferred_day: 'Monday'
      };

      const { processWebhookJob } = require('../src/queues/webhook.worker');
      await processWebhookJob(providerPayload);
    }

    // ----------------------------------------------------
    // TEST 1: Single Call Lifecycle Verification
    // ----------------------------------------------------
    console.log('\n--- TEST 1: Single Call Lifecycle & call_id Correlation ---');
    receivedWebhooks.length = 0; // Clear buffer

    const initiateRes = await callInitiate('9999900001', 'Alice');
    console.log('[Initiate Response]:', JSON.stringify(initiateRes));

    if (!initiateRes.data || !initiateRes.data.success || !initiateRes.data.call_id) {
      throw new Error(`TEST 1 FAILED: Initiate call API did not return success & call_id.`);
    }

    const appCallId = initiateRes.data.call_id;
    console.log(`[TEST 1] Application Call ID generated: ${appCallId}`);

    // Verify contact in DB
    const contactInDb = await prisma.contact.findUnique({ where: { id: appCallId } });
    if (!contactInDb) {
      throw new Error(`TEST 1 FAILED: Contact/Call record ${appCallId} not found in database.`);
    }
    console.log(`[TEST 1] Verified database Contact record created with ID: ${contactInDb.id}`);

    // Simulate provider call execution and initial history record
    const providerCallId = `provider-call-${Math.random().toString(36).substring(2, 10)}`;
    await prisma.callHistory.create({
      data: {
        org_id: orgId,
        call_id: appCallId,
        provider_call_id: providerCallId,
        campaign_id: campaignId,
        agent_id: agentId,
        contact_number: '9999900001',
        contact_id: appCallId,
        status: 'INITIATED',
        duration: 0
      }
    });
    console.log(`[TEST 1] CallHistory initialized in DB (call_id: ${appCallId}, provider_call_id: ${providerCallId})`);

    // Simulate Provider Webhook callback
    console.log(`[TEST 1] Simulating provider webhook with provider_call_id: ${providerCallId}...`);
    await simulateIncomingProviderWebhook(providerCallId, '9999900001', appCallId);

    // Wait for async queue worker to process and forward webhook to port 9999
    await new Promise(r => setTimeout(r, 4000));

    if (receivedWebhooks.length === 0) {
      throw new Error(`TEST 1 FAILED: Forwarded webhook was not received by client listener.`);
    }

    const fwdWebhook = receivedWebhooks[receivedWebhooks.length - 1];
    console.log('[TEST 1] Forwarded Webhook Received by Client:', JSON.stringify(fwdWebhook, null, 2));

    // Verify call_id match
    if (fwdWebhook.call_id !== appCallId) {
      throw new Error(`TEST 1 FAILED: Forwarded call_id (${fwdWebhook.call_id}) DOES NOT MATCH initiate response call_id (${appCallId})!`);
    }
    console.log(`✅ [PASS] Forwarded call_id (${fwdWebhook.call_id}) EXACTLY MATCHES initiate API call_id (${appCallId})!`);

    // Verify removed fields
    const prohibitedFields = ['tenant_id', 'event_id', 'event_type', 'user_turns', 'customer_mobile', 'org_id', 'campaign_id'];
    for (const field of prohibitedFields) {
      if (fwdWebhook[field] !== undefined) {
        throw new Error(`TEST 1 FAILED: Prohibited field "${field}" was found in forwarded webhook payload!`);
      }
    }
    console.log(`✅ [PASS] All prohibited internal fields (${prohibitedFields.join(', ')}) were successfully REMOVED!`);

    // ----------------------------------------------------
    // TEST 2: Multiple Sequential Calls
    // ----------------------------------------------------
    console.log('\n--- TEST 2: Multiple Sequential Calls ---');
    receivedWebhooks.length = 0;

    for (let i = 1; i <= 3; i++) {
      const phone = `999990000${i}`;
      const name = `Sequential User ${i}`;
      const init = await callInitiate(phone, name);
      const cId = init.data.call_id;
      const pId = `seq-provider-${i}-${Math.random().toString(36).substring(2, 8)}`;

      await prisma.callHistory.create({
        data: {
          org_id: orgId,
          call_id: cId,
          provider_call_id: pId,
          campaign_id: campaignId,
          agent_id: agentId,
          contact_number: phone,
          contact_id: cId,
          status: 'INITIATED',
          duration: 0
        }
      });

      await simulateIncomingProviderWebhook(pId, phone, cId);
      await new Promise(r => setTimeout(r, 3000));

      const matchedFwd = receivedWebhooks.find(w => w.call_id === cId);
      if (!matchedFwd) {
        throw new Error(`TEST 2 FAILED: Sequential call ${i} (ID: ${cId}) did not receive forwarded webhook.`);
      }
      for (const field of prohibitedFields) {
        if (matchedFwd[field] !== undefined) {
          throw new Error(`TEST 2 FAILED: Sequential call ${i} payload contains prohibited field "${field}".`);
        }
      }
      console.log(`✅ [PASS] Sequential Call ${i}: API call_id (${cId}) matches webhook call_id & internal fields sanitized.`);
    }

    // ----------------------------------------------------
    // TEST 3: Concurrent Calls
    // ----------------------------------------------------
    console.log('\n--- TEST 3: Concurrent Calls ---');
    receivedWebhooks.length = 0;

    const concurrentCount = 5;
    const concurrentCalls = [];

    for (let i = 1; i <= concurrentCount; i++) {
      const phone = `988880000${i}`;
      const name = `Concurrent User ${i}`;
      concurrentCalls.push(callInitiate(phone, name).then(async (init) => {
        const cId = init.data.call_id;
        const pId = `conc-provider-${i}-${Math.random().toString(36).substring(2, 8)}`;
        await prisma.callHistory.create({
          data: {
            org_id: orgId,
            call_id: cId,
            provider_call_id: pId,
            campaign_id: campaignId,
            agent_id: agentId,
            contact_number: phone,
            contact_id: cId,
            status: 'INITIATED',
            duration: 0
          }
        });
        return { cId, pId, phone };
      }));
    }

    const createdCalls = await Promise.all(concurrentCalls);

    // Simulate incoming webhooks concurrently
    await Promise.all(createdCalls.map(c => simulateIncomingProviderWebhook(c.pId, c.phone, c.cId)));

    await new Promise(r => setTimeout(r, 2500));

    console.log(`[TEST 3] Received ${receivedWebhooks.length} webhooks for ${concurrentCount} concurrent calls.`);

    for (const c of createdCalls) {
      const matched = receivedWebhooks.find(w => w.call_id === c.cId);
      if (!matched) {
        throw new Error(`TEST 3 FAILED: Concurrent call with ID ${c.cId} did not receive matching webhook!`);
      }
      for (const field of prohibitedFields) {
        if (matched[field] !== undefined) {
          throw new Error(`TEST 3 FAILED: Concurrent call ${c.cId} payload contains prohibited field "${field}".`);
        }
      }
    }
    console.log(`✅ [PASS] All ${concurrentCount} concurrent calls successfully matched their exact initiate call_id with 0 cross-talk or field leakage!`);

    console.log('\n====================================================');
    console.log('ALL VERIFICATION TESTS PASSED SUCCESSFULLY! 🎉');
    console.log('====================================================\n');

  } catch (err) {
    console.error('\n❌ VERIFICATION FAILED:', err.message);
    console.error(err.stack);
    process.exitCode = 1;
  } finally {
    server.close();
    await prisma.$disconnect();
    process.exit(process.exitCode || 0);
  }
}

runVerification();
