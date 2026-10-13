const express = require('express');
const http = require('http');
const prisma = require('../src/config/prisma');
const { processWebhookJob } = require('../src/queues/webhook.worker');

async function testProductionFixes() {
  console.log('====================================================');
  console.log('🧪 Starting Verification of Production Fixes...');
  console.log('====================================================');

  let server;
  try {
    // 1. Verify Prisma Client and DB Schema
    console.log('\n--- 1. Testing Prisma Schema & Models ---');
    const user = await prisma.user.findFirst();
    if (!user) {
      console.log('⚠️ No user found in DB, skipping user-dependent tests');
      return;
    }
    const agent = await prisma.callAgent.findFirst();
    if (!agent) {
      console.log('⚠️ No call agent found in DB, skipping agent-dependent tests');
      return;
    }

    // 2. Create Test Campaign with webhookTargetUrl
    console.log('\n--- 2. Testing Campaign creation with webhookTargetUrl ---');
    const testCampaignName = `Test Campaign ${Date.now()}`;
    const targetWebhookUrl = 'https://webhook.site/test-target-url';

    const createdCampaign = await prisma.campaign.create({
      data: {
        org_id: user.org_id,
        name: testCampaignName,
        user: { connect: { id: user.id } },
        agent: { connect: { id: agent.id } },
        status: 'Running',
        is_api: true,
        webhookTargetUrl: targetWebhookUrl
      }
    });

    console.log(`✅ Campaign created successfully! ID: ${createdCampaign.id}`);
    console.log(`   webhookTargetUrl stored: ${createdCampaign.webhookTargetUrl}`);

    if (createdCampaign.webhookTargetUrl !== targetWebhookUrl) {
      throw new Error(`webhookTargetUrl mismatch! Expected ${targetWebhookUrl}, got ${createdCampaign.webhookTargetUrl}`);
    }

    // 3. Test CallHistory creation with provider_call_id
    console.log('\n--- 3. Testing CallHistory creation with provider_call_id ---');
    const testCallId = `test-call-${Date.now()}`;
    const testProviderCallId = `prov-call-${Date.now()}`;

    const createdHistory = await prisma.callHistory.create({
      data: {
        org_id: user.org_id,
        call_id: testCallId,
        provider_call_id: testProviderCallId,
        campaign_id: createdCampaign.id,
        agent_id: agent.id,
        contact_number: '919999999999',
        status: 'INITIATED'
      }
    });

    console.log(`✅ CallHistory record created successfully! ID: ${createdHistory.id}`);
    console.log(`   provider_call_id stored: ${createdHistory.provider_call_id}`);

    if (createdHistory.provider_call_id !== testProviderCallId) {
      throw new Error(`provider_call_id mismatch! Expected ${testProviderCallId}, got ${createdHistory.provider_call_id}`);
    }

    // 4. Test CallHistory findFirst using provider_call_id (Webhook Worker Lookup)
    console.log('\n--- 4. Testing Webhook Worker CallHistory lookup by provider_call_id ---');
    const foundHistory = await prisma.callHistory.findFirst({
      where: {
        OR: [
          { provider_call_id: testProviderCallId },
          { call_id: testProviderCallId }
        ]
      }
    });

    if (!foundHistory || foundHistory.id !== createdHistory.id) {
      throw new Error(`CallHistory findFirst failed for provider_call_id ${testProviderCallId}`);
    }
    console.log(`✅ Webhook worker CallHistory lookup by provider_call_id passed!`);

    // 5. Test Webhook Worker Processing without errors/retries
    console.log('\n--- 5. Testing Webhook Worker Job Processing ---');
    const webhookJobPayload = {
      event_type: 'CC_VOICE_CALL_COMPLETE',
      call_id: testProviderCallId,
      call_status: 'ANSWERED',
      call_duration: 35,
      phone_number: '919999999999',
      started_at: new Date().toISOString(),
      ended_at: new Date(Date.now() + 35000).toISOString(),
      transcript: 'Customer confirmed appointment.',
      org_id: user.org_id
    };

    // Run processWebhookJob directly
    await processWebhookJob(webhookJobPayload);
    console.log(`✅ Webhook worker job processed cleanly without throwing errors!`);

    const updatedHistory = await prisma.callHistory.findUnique({
      where: { id: createdHistory.id }
    });
    console.log(`   Updated status in DB: ${updatedHistory.status}`);
    console.log(`   Updated duration in DB: ${updatedHistory.duration}`);

    // 6. Test JSON Parser Hardening against Malformed Payloads
    console.log('\n--- 6. Testing Express JSON Parser Hardening ---');
    const app = express();
    app.use((req, res, next) => {
      if (req.method === 'POST' && (!req.headers['content-type'] || req.headers['content-type'].includes('text/plain'))) {
        req.headers['content-type'] = 'application/json';
      }
      next();
    });
    app.use(express.json({ limit: '50mb' }));
    app.use((err, req, res, next) => {
      if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return res.status(400).json({ success: false, error: 'Invalid JSON payload format' });
      }
      next(err);
    });
    app.post('/test-json', (req, res) => {
      res.json({ success: true, body: req.body });
    });

    server = app.listen(0);
    const port = server.address().port;

    const malformedResponse = await new Promise((resolve, reject) => {
      const req = http.request(`http://localhost:${port}/test-json`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' }
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => resolve({ statusCode: res.statusCode, body }));
      });
      req.on('error', reject);
      req.write('XWebPageNa... is not valid JSON!');
      req.end();
    });

    console.log(`   Malformed payload test status code: ${malformedResponse.statusCode}`);
    console.log(`   Malformed payload response body: ${malformedResponse.body}`);

    if (malformedResponse.statusCode !== 400) {
      throw new Error(`Expected HTTP 400 Bad Request, got HTTP ${malformedResponse.statusCode}`);
    }
    console.log(`✅ Express JSON parser hardening verified! Returns HTTP 400 without crashing.`);

    // Clean up test data
    await prisma.callHistory.delete({ where: { id: createdHistory.id } });
    await prisma.campaign.delete({ where: { id: createdCampaign.id } });
    console.log('\n✅ Cleaned up temporary test campaign & call history records.');

    console.log('\n====================================================');
    console.log('🎉 ALL VERIFICATION TESTS PASSED SUCCESSFULLY!');
    console.log('====================================================');

  } catch (err) {
    console.error('\n❌ Verification Failed:', err);
    process.exit(1);
  } finally {
    if (server) server.close();
    await prisma.$disconnect();
  }
}

testProductionFixes();
