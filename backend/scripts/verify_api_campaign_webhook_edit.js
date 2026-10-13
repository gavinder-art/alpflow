const express = require('express');
const prisma = require('../src/config/prisma');
const campaignController = require('../src/controllers/campaign.controller');
const { processWebhookJob } = require('../src/queues/webhook.worker');

const OLD_WEBHOOK_PORT = 9997;
const NEW_WEBHOOK_PORT = 9998;

const receivedOldWebhooks = [];
const receivedNewWebhooks = [];

async function runVerification() {
  console.log('====================================================');
  console.log('STARTING API CAMPAIGN WEBHOOK EDIT VERIFICATION SUITE');
  console.log('====================================================\n');

  // 1. Start Old Webhook Server (Port 9997)
  const oldApp = express();
  oldApp.use(express.json());
  oldApp.post('/old-webhook', (req, res) => {
    console.log('[OLD Webhook Listener] Received payload:', req.body.call_id);
    receivedOldWebhooks.push(req.body);
    res.json({ success: true });
  });
  const oldServer = oldApp.listen(OLD_WEBHOOK_PORT, () => {
    console.log(`[OLD Webhook Listener] Running at http://localhost:${OLD_WEBHOOK_PORT}/old-webhook`);
  });

  // 2. Start New Webhook Server (Port 9998)
  const newApp = express();
  newApp.use(express.json());
  newApp.post('/new-webhook', (req, res) => {
    console.log('[NEW Webhook Listener] Received payload:', req.body.call_id);
    receivedNewWebhooks.push(req.body);
    res.json({ success: true });
  });
  const newServer = newApp.listen(NEW_WEBHOOK_PORT, () => {
    console.log(`[NEW Webhook Listener] Running at http://localhost:${NEW_WEBHOOK_PORT}/new-webhook`);
  });

  try {
    // Setup test identifiers
    const orgId = 'test-webhook-edit-org-id';
    const adminUserId = 'test-webhook-edit-admin-user-id';
    const normalUserId = 'test-webhook-edit-normal-user-id';
    const agentId = 'test-webhook-edit-agent-id';
    const normalCampaignId = 'test-normal-campaign-id';
    const apiCampaignId = 'test-api-campaign-id';

    const oldWebhookUrl = `http://localhost:${OLD_WEBHOOK_PORT}/old-webhook`;
    const newWebhookUrl = `http://localhost:${NEW_WEBHOOK_PORT}/new-webhook`;

    // Upsert Org
    await prisma.org.upsert({
      where: { id: orgId },
      update: { name: 'Webhook Edit Test Org', walletBalance: 100 },
      create: { id: orgId, name: 'Webhook Edit Test Org', walletBalance: 100 }
    });

    // Upsert Admin User
    await prisma.user.upsert({
      where: { id: adminUserId },
      update: { role: 'ADMIN', org_id: orgId },
      create: {
        id: adminUserId,
        email: 'adminedit@example.com',
        password: 'password123',
        role: 'ADMIN',
        org_id: orgId
      }
    });

    // Upsert Normal User (Non-Admin)
    await prisma.user.upsert({
      where: { id: normalUserId },
      update: { role: 'USER', org_id: orgId },
      create: {
        id: normalUserId,
        email: 'useredit@example.com',
        password: 'password123',
        role: 'USER',
        org_id: orgId
      }
    });

    // Upsert Call Agent
    await prisma.callAgent.upsert({
      where: { id: agentId },
      update: { user_id: adminUserId, agent_name: 'Test Edit Agent', provider: 'Alpever' },
      create: { id: agentId, user_id: adminUserId, agent_name: 'Test Edit Agent', provider: 'Alpever', workflow_id: 'wf-edit-123' }
    });

    // Upsert Normal Campaign (is_api = false)
    await prisma.campaign.upsert({
      where: { id: normalCampaignId },
      update: { org_id: orgId, user_id: adminUserId, agent_id: agentId, is_api: false, is_deleted: false },
      create: {
        id: normalCampaignId,
        org_id: orgId,
        user_id: adminUserId,
        agent_id: agentId,
        name: 'Normal Test Campaign',
        is_api: false,
        is_deleted: false,
        webhookTargetUrl: null
      }
    });

    // Upsert API Campaign (is_api = true, initially using OLD webhook URL)
    await prisma.campaign.upsert({
      where: { id: apiCampaignId },
      update: {
        org_id: orgId,
        user_id: adminUserId,
        agent_id: agentId,
        is_api: true,
        is_deleted: false,
        webhookTargetUrl: oldWebhookUrl,
        calls_made: 5,
        calls_connected: 3
      },
      create: {
        id: apiCampaignId,
        org_id: orgId,
        user_id: adminUserId,
        agent_id: agentId,
        name: 'API Test Campaign Initial',
        is_api: true,
        is_deleted: false,
        webhookTargetUrl: oldWebhookUrl,
        calls_made: 5,
        calls_connected: 3
      }
    });

    console.log('[Setup] Test data initialized.');

    // Helper mock HTTP request/response handler
    function mockReqRes(reqData, userObj) {
      let responseObj = {};
      const req = {
        params: reqData.params || {},
        body: reqData.body || {},
        user: userObj
      };
      const res = {
        status: (code) => {
          responseObj.statusCode = code;
          return {
            json: (data) => {
              responseObj.data = data;
              return responseObj;
            }
          };
        }
      };
      return { req, res, getResult: () => responseObj };
    }

    // ----------------------------------------------------
    // TEST 1: Non-Admin Role Authorization Check
    // ----------------------------------------------------
    console.log('\n--- TEST 1: Non-Admin Role Authorization Check ---');
    const { req: req1, res: res1, getResult: getResult1 } = mockReqRes(
      {
        params: { id: apiCampaignId },
        body: { name: 'API Campaign Updated', webhookTargetUrl: newWebhookUrl }
      },
      { id: normalUserId, role: 'USER', org_id: orgId }
    );
    await campaignController.updateCampaign(req1, res1);
    const result1 = getResult1();
    console.log('[Test 1 Result]: Status', result1.statusCode, 'Body:', result1.data);

    if (result1.statusCode !== 403) {
      throw new Error(`TEST 1 FAILED: Expected status 403 Forbidden for USER role, got ${result1.statusCode}`);
    }
    console.log('✅ [PASS] Non-admin update request rejected with 403 Forbidden!');

    // ----------------------------------------------------
    // TEST 2: Normal Campaign Edit Restriction
    // ----------------------------------------------------
    console.log('\n--- TEST 2: Normal Campaign Edit Restriction ---');
    const { req: req2, res: res2, getResult: getResult2 } = mockReqRes(
      {
        params: { id: normalCampaignId },
        body: { name: 'Normal Campaign Updated Attempt', webhookTargetUrl: newWebhookUrl }
      },
      { id: adminUserId, role: 'ADMIN', org_id: orgId }
    );
    await campaignController.updateCampaign(req2, res2);
    const result2 = getResult2();
    console.log('[Test 2 Result]: Status', result2.statusCode, 'Body:', result2.data);

    if (result2.statusCode !== 400 || !result2.data?.message?.includes('Only API campaigns can be edited')) {
      throw new Error(`TEST 2 FAILED: Expected 400 Bad Request for normal campaign edit attempt, got ${result2.statusCode}`);
    }
    console.log('✅ [PASS] Normal campaign edit attempt rejected with 400 Bad Request!');

    // ----------------------------------------------------
    // TEST 3: API Campaign Webhook Update by Admin
    // ----------------------------------------------------
    console.log('\n--- TEST 3: API Campaign Webhook Update by Admin ---');
    const { req: req3, res: res3, getResult: getResult3 } = mockReqRes(
      {
        params: { id: apiCampaignId },
        body: {
          name: 'API Campaign Updated Name',
          webhookTargetUrl: newWebhookUrl
        }
      },
      { id: adminUserId, role: 'ADMIN', org_id: orgId }
    );
    await campaignController.updateCampaign(req3, res3);
    const result3 = getResult3();
    console.log('[Test 3 Result]: Status', result3.statusCode, 'Body:', result3.data?.name, result3.data?.webhookTargetUrl);

    if (result3.statusCode !== 200 || result3.data?.webhookTargetUrl !== newWebhookUrl) {
      throw new Error(`TEST 3 FAILED: Expected status 200 OK and updated webhook URL, got ${result3.statusCode}`);
    }

    // Verify campaign in database
    const dbCampaign = await prisma.campaign.findUnique({ where: { id: apiCampaignId } });
    if (dbCampaign.webhookTargetUrl !== newWebhookUrl) {
      throw new Error(`TEST 3 FAILED: DB webhookTargetUrl (${dbCampaign.webhookTargetUrl}) !== expected (${newWebhookUrl})`);
    }
    if (dbCampaign.calls_made !== 5 || dbCampaign.calls_connected !== 3) {
      throw new Error(`TEST 3 FAILED: Campaign statistics were altered!`);
    }
    console.log('✅ [PASS] API Campaign webhook URL successfully updated to new URL in Postgres database!');

    // ----------------------------------------------------
    // TEST 4: Actual Webhook Routing Verification
    // ----------------------------------------------------
    console.log('\n--- TEST 4: Actual Webhook Routing Verification ---');
    receivedOldWebhooks.length = 0;
    receivedNewWebhooks.length = 0;

    const callId = `call-test-${Math.random().toString(36).substring(2, 9)}`;

    // Create call history record correlated with this campaign
    await prisma.callHistory.create({
      data: {
        org_id: orgId,
        call_id: callId,
        provider_call_id: `provider-${callId}`,
        campaign_id: apiCampaignId,
        agent_id: agentId,
        contact_number: '919999888877',
        contact_id: callId,
        status: 'INITIATED',
        duration: 0
      }
    });

    const providerPayload = {
      event_type: 'CC_VOICE_CALL_COMPLETE',
      event_id: `evt-${Math.random().toString(36).substring(2, 9)}`,
      call_id: `provider-${callId}`,
      call_status: 'COMPLETED',
      call_duration: 30,
      started_at: new Date(Date.now() - 30000).toISOString(),
      ended_at: new Date().toISOString(),
      customer_mobile: '919999888877',
      phone_number: '919999888877',
      org_id: orgId,
      campaign_id: apiCampaignId,
      meaningful_conversation: true,
      recording_url: 'https://storage.example.com/test-rec.mp3',
      voice_call_summary_default: 'Verified webhook edit feature.'
    };

    console.log(`[Test 4] Dispatching call complete event for campaign ${apiCampaignId}...`);
    await processWebhookJob(providerPayload);

    // Give worker time to process forwardWebhook call
    await new Promise(r => setTimeout(r, 3000));

    console.log(`[Test 4] Webhooks received on OLD listener: ${receivedOldWebhooks.length}`);
    console.log(`[Test 4] Webhooks received on NEW listener: ${receivedNewWebhooks.length}`);

    if (receivedOldWebhooks.length > 0) {
      throw new Error(`TEST 4 FAILED: OLD Webhook URL received a request after campaign edit!`);
    }
    if (receivedNewWebhooks.length !== 1) {
      throw new Error(`TEST 4 FAILED: NEW Webhook URL expected 1 request, got ${receivedNewWebhooks.length}`);
    }

    const forwardedData = receivedNewWebhooks[0];
    if (forwardedData.call_id !== callId) {
      throw new Error(`TEST 4 FAILED: Forwarded call_id mismatch! Expected ${callId}, got ${forwardedData.call_id}`);
    }

    console.log(`✅ [PASS] Webhook was successfully delivered to NEW URL (${newWebhookUrl}) and NOT to OLD URL!`);

    console.log('\n====================================================');
    console.log('ALL API CAMPAIGN EDIT VERIFICATION TESTS PASSED! 🎉');
    console.log('====================================================\n');
  } catch (err) {
    console.error('\n❌ VERIFICATION FAILED:', err.message);
    console.error(err.stack);
    process.exitCode = 1;
  } finally {
    oldServer.close();
    newServer.close();
    await prisma.$disconnect();
    process.exit(process.exitCode || 0);
  }
}

runVerification();
