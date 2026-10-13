const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const prisma = new PrismaClient();

async function main() {
  console.log('Fetching current database records...');
  
  const orgs = await prisma.org.findMany();
  const users = await prisma.user.findMany();
  const callAgents = await prisma.callAgent.findMany();
  const campaigns = await prisma.campaign.findMany();

  console.log(`Found ${orgs.length} orgs, ${users.length} users, ${callAgents.length} call agents, ${campaigns.length} campaigns.`);

  const seedContent = `const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Orgs...');
  const orgs = ${JSON.stringify(orgs, null, 2)};
  for (const org of orgs) {
    await prisma.org.upsert({
      where: { id: org.id },
      update: { name: org.name },
      create: { id: org.id, name: org.name }
    });
  }

  console.log('Seeding Users...');
  const users = ${JSON.stringify(users, null, 2)};
  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        org_id: user.org_id,
        password: user.password,
        role: user.role,
        is_deleted: user.is_deleted,
      },
      create: {
        id: user.id,
        org_id: user.org_id,
        email: user.email,
        password: user.password,
        role: user.role,
        is_deleted: user.is_deleted,
      }
    });
  }

  console.log('Seeding Call Agents...');
  const callAgents = ${JSON.stringify(callAgents, null, 2)};
  for (const agent of callAgents) {
    await prisma.callAgent.upsert({
      where: { id: agent.id },
      update: {
        org_id: agent.org_id,
        agent_name: agent.agent_name,
        provider: agent.provider,
        workflow_id: agent.workflow_id,
        api_key: agent.api_key,
        parameters: agent.parameters,
        goal_key: agent.goal_key,
        goal_value: agent.goal_value,
        source: agent.source,
        user_id: agent.user_id,
        is_deleted: agent.is_deleted,
      },
      create: {
        id: agent.id,
        org_id: agent.org_id,
        agent_name: agent.agent_name,
        provider: agent.provider,
        workflow_id: agent.workflow_id,
        api_key: agent.api_key,
        parameters: agent.parameters,
        goal_key: agent.goal_key,
        goal_value: agent.goal_value,
        source: agent.source,
        user_id: agent.user_id,
        is_deleted: agent.is_deleted,
      }
    });
  }

  console.log('Seeding Campaigns...');
  const campaigns = ${JSON.stringify(campaigns, null, 2)};
  for (const campaign of campaigns) {
    await prisma.campaign.upsert({
      where: { id: campaign.id },
      update: {
        org_id: campaign.org_id,
        user_id: campaign.user_id,
        name: campaign.name,
        agent_id: campaign.agent_id,
        status: campaign.status,
        retry_enabled: campaign.retry_enabled,
        retry_max: campaign.retry_max,
        retry_intervals: campaign.retry_intervals,
        calls_made: campaign.calls_made,
        calls_connected: campaign.calls_connected,
        calls_not_connected: campaign.calls_not_connected,
        total_contacts: campaign.total_contacts,
        is_api: campaign.is_api,
        is_deleted: campaign.is_deleted,
      },
      create: {
        id: campaign.id,
        org_id: campaign.org_id,
        user_id: campaign.user_id,
        name: campaign.name,
        agent_id: campaign.agent_id,
        status: campaign.status,
        retry_enabled: campaign.retry_enabled,
        retry_max: campaign.retry_max,
        retry_intervals: campaign.retry_intervals,
        calls_made: campaign.calls_made,
        calls_connected: campaign.calls_connected,
        calls_not_connected: campaign.calls_not_connected,
        total_contacts: campaign.total_contacts,
        is_api: campaign.is_api,
        is_deleted: campaign.is_deleted,
      }
    });
  }

  console.log('Seed execution completed successfully.');
}

main()
  .catch((e) => {
    console.error('Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
`;

  const seedFilePath = path.join(__dirname, 'seed.js');
  fs.writeFileSync(seedFilePath, seedContent);
  console.log('Successfully updated seed.js with current database records.');
}

main()
  .catch(e => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
