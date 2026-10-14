require('dotenv').config();
const prisma = require('../src/config/prisma');
const aiService = require('../src/services/ai.service');

async function syncVistaraAgent() {
  console.log('=== SYNCING VISTARA AI AGENT TO LOCAL DATABASE ===');
  
  // 1. Fetch agents from Vistara AI
  console.log('Fetching agents from Vistara AI API...');
  const vistaraResponse = await aiService.listAgents({ include_system_instruction: true });
  
  const agents = vistaraResponse.data || [];
  if (agents.length === 0) {
    console.error('No agents found in Vistara AI account!');
    process.exit(1);
  }

  const vAgent = agents[0];
  console.log(`Found Vistara Agent: "${vAgent.name}" (ID: ${vAgent.id})`);

  const expectedWebhook = aiService.getWebhookUrl();
  if (vAgent.webhook_url !== expectedWebhook) {
    console.log(`Updating Vistara AI webhook_url to: ${expectedWebhook}`);
    await aiService.updateAgent(vAgent.id, { webhook_url: expectedWebhook });
    vAgent.webhook_url = expectedWebhook;
    console.log('Successfully configured webhook_url on Vistara AI!');
  } else {
    console.log(`Vistara AI webhook_url is already synchronized: ${vAgent.webhook_url}`);
  }

  // 2. Resolve Organization and User
  let org = await prisma.org.findFirst({
    where: { is_deleted: false }
  });
  if (!org) {
    console.log('No Org found, checking Organization...');
    org = await prisma.org.findFirst();
  }
  console.log(`Assigned Org: ${org?.name} (ID: ${org?.id})`);

  let user = await prisma.user.findFirst({
    where: { org_id: org?.id, is_deleted: false }
  });
  if (!user) {
    user = await prisma.user.findFirst({
      where: { role: 'SUPERADMIN', is_deleted: false }
    });
  }
  console.log(`Assigned User: ${user?.email} (ID: ${user?.id})`);

  // 3. Extract goal key/value from deliverables
  let goalKey = null;
  let goalValue = null;
  if (Array.isArray(vAgent.deliverables)) {
    const goalItem = vAgent.deliverables.find(d => d.isGoal);
    if (goalItem) {
      goalKey = goalItem.question;
      goalValue = goalItem.goalValue || 'Yes';
    }
  }

  // 4. Default / extracted parameters matching the prompt & greeting placeholders
  const defaultParameters = [
    { key: 'customer_name', label: 'Customer Name', db_field: 'name', required: true },
    { key: 'mobile_number', label: 'Mobile Number', db_field: 'number', required: true },
    { key: 'vehicle_model_1', label: 'Vehicle Model', required: false },
    { key: 'vehicle_registration_number_last_four', label: 'Registration Last 4 Digits', required: false },
    { key: 'visit_date', label: 'Last Visit Date', required: false },
    { key: 'offer_validity_note', label: 'Offer Validity Note', required: false }
  ];

  // 5. Upsert into database
  const syncedAgent = await prisma.callAgent.upsert({
    where: { id: vAgent.id },
    create: {
      id: vAgent.id,
      agent_name: vAgent.name,
      description: 'Sakshi - Customer Retention Executive (Tata Motors Authorised Dealership - Lexus Motors)',
      org_id: org ? org.id : null,
      user_id: user ? user.id : null,
      system_instruction: vAgent.system_instruction || null,
      first_message: vAgent.first_message || null,
      language: vAgent.language || 'Bengali',
      voice: vAgent.voice || 'mishka',
      calling_method: vAgent.calling_method || 'traditional',
      deliverables: vAgent.deliverables || [],
      parameters: defaultParameters,
      goal_key: goalKey || 'Interest',
      goal_value: goalValue || 'Yes',
      is_deleted: false
    },
    update: {
      agent_name: vAgent.name,
      description: 'Sakshi - Customer Retention Executive (Tata Motors Authorised Dealership - Lexus Motors)',
      org_id: org ? org.id : null,
      user_id: user ? user.id : null,
      system_instruction: vAgent.system_instruction || null,
      first_message: vAgent.first_message || null,
      language: vAgent.language || 'Bengali',
      voice: vAgent.voice || 'mishka',
      calling_method: vAgent.calling_method || 'traditional',
      deliverables: vAgent.deliverables || [],
      parameters: defaultParameters,
      goal_key: goalKey || 'Interest',
      goal_value: goalValue || 'Yes',
      is_deleted: false
    }
  });

  console.log('\n Agent successfully synced to database!');
  console.log({
    id: syncedAgent.id,
    agent_name: syncedAgent.agent_name,
    language: syncedAgent.language,
    voice: syncedAgent.voice,
    calling_method: syncedAgent.calling_method,
    deliverables_count: Array.isArray(syncedAgent.deliverables) ? syncedAgent.deliverables.length : 0,
    parameters_count: Array.isArray(syncedAgent.parameters) ? syncedAgent.parameters.length : 0,
    goal_key: syncedAgent.goal_key,
    goal_value: syncedAgent.goal_value,
    org_id: syncedAgent.org_id,
    user_id: syncedAgent.user_id
  });

  // 6. Also link existing CallHistory records back if they belong to this org and have no agent_id
  const updatedHistory = await prisma.callHistory.updateMany({
    where: {
      agent_id: null,
      org_id: org?.id
    },
    data: {
      agent_id: syncedAgent.id
    }
  });
  if (updatedHistory.count > 0) {
    console.log(`Re-associated ${updatedHistory.count} existing CallHistory records with this agent.`);
  }

  await prisma.$disconnect();
}

syncVistaraAgent().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
