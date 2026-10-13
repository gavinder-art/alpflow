const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding OEMs...');
  const defaultOrgId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  await prisma.oem.upsert({
    where: { id: defaultOrgId },
    update: { name: "Default Organization" },
    create: { id: defaultOrgId, name: "Default Organization" }
  });

  console.log('Seeding Orgs...');
  const orgs = [
    {
      id: "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      name: "Alpever",
      organization_id: defaultOrgId
    },
    {
      id: "e9b07384-d113-4956-a5db-8f1b67cf9d23",
      name: "Acme Corp",
      organization_id: defaultOrgId
    }
  ];
  for (const org of orgs) {
    await prisma.org.upsert({
      where: { id: org.id },
      update: { name: org.name, organization_id: org.organization_id },
      create: { id: org.id, name: org.name, organization_id: org.organization_id }
    });
  }

  console.log('Seeding Users...');
  const passHash = "$2a$10$/sZDk.yZ2Yd2X8.g3m2LYuHAWi4kwgjth7aopcancyET4QscIOuW2"; // "12345678"
  const users = [
    {
      id: "1b6a3a39-776f-4911-b1f8-aea1a916f13a",
      org_id: "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      email: "user1@gmail.com",
      password: passHash,
      role: "USER",
      created_date: new Date("2026-07-02T10:38:28.439Z"),
      updated_date: new Date("2026-07-02T10:38:28.439Z"),
      is_deleted: false
    },
    {
      id: "7ceb489a-0007-475e-97c2-dfaa3f19326d",
      org_id: "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      email: "user@gmail.com",
      password: passHash,
      role: "USER",
      created_date: new Date("2026-07-02T07:07:17.556Z"),
      updated_date: new Date("2026-07-05T09:12:37.874Z"),
      is_deleted: false
    },
    {
      id: "39a0ddd1-faf2-47c8-916e-bb49e9d1b0a0",
      org_id: null,
      email: "admin@alpever.com",
      password: passHash,
      role: "SUPERADMIN",
      created_date: new Date("2026-07-02T06:09:10.453Z"),
      updated_date: new Date("2026-07-10T09:47:14.306Z"),
      is_deleted: false
    },
    {
      id: "2de0cb0f-ee5b-41e9-89cf-4d161b12a583",
      org_id: "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      email: "orgadmin@alpever.com",
      password: passHash,
      role: "ADMIN",
      created_date: new Date("2026-07-11T11:00:00.000Z"),
      updated_date: new Date("2026-07-11T11:00:00.000Z"),
      is_deleted: false
    },
    {
      id: "7de0cb0f-ee5b-41e9-89cf-4d161b12a584",
      org_id: "e9b07384-d113-4956-a5db-8f1b67cf9d23",
      email: "acmeadmin@alpever.com",
      password: passHash,
      role: "ADMIN",
      created_date: new Date("2026-07-11T11:00:00.000Z"),
      updated_date: new Date("2026-07-11T11:00:00.000Z"),
      is_deleted: false
    },
    {
      id: "8de0cb0f-ee5b-41e9-89cf-4d161b12a585",
      org_id: "e9b07384-d113-4956-a5db-8f1b67cf9d23",
      email: "acmeuser@gmail.com",
      password: passHash,
      role: "USER",
      created_date: new Date("2026-07-11T11:00:00.000Z"),
      updated_date: new Date("2026-07-11T11:00:00.000Z"),
      is_deleted: false
    }
  ];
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
  const callAgents = [
    {
      "id": "e913ef94-7afb-41b4-8029-1fd6f70a2e60",
      "org_id": "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      "agent_name": "Service Agent",
      "provider": "Robylon",
      "workflow_id": "7d5e8efe-96fa-4096-8ffe-40b15c317f41",
      "api_key": "key_3261224b838ecdc00e90d8b3",
      "parameters": [
        { "key": "customer_name", "label": "Customer name", "db_field": "name", "required": true },
        { "key": "mobile_number", "label": "Mobile Number", "db_field": "number", "required": true },
        { "key": "vehicle_number", "label": "Vehicle Number", "required": true },
        { "key": "service_due_date", "label": "Due Date", "required": true },
        { "key": "city", "label": "City", "required": false },
        { "key": "dealership_name", "label": "Company Name", "required": true },
        { "key": "vehicle_model", "label": "Vehicle Model", "required": true },
        { "key": "service_type", "label": "Service Type", "required": true }
      ],
      "goal_key": "appointment_status",
      "goal_value": "Booked",
      "source": "service_reminder",
      "user_id": "7ceb489a-0007-475e-97c2-dfaa3f19326d",
      "created_at": new Date("2026-07-02T06:09:10.493Z"),
      "updated_at": new Date("2026-07-02T12:22:11.939Z"),
      "is_deleted": false
    },
    {
      "id": "fd71502d-46d7-4d78-88c6-e7e91c1ca9bd",
      "org_id": "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      "agent_name": "Sales Agent",
      "provider": "Robylon",
      "workflow_id": "5e95b070-befc-4452-a7dc-e5998b8736dc",
      "api_key": "key_3261224b838ecdc00e90d8b3",
      "parameters": [
        { "key": "customer_name", "label": "Customer name", "db_field": "name", "required": true },
        { "key": "mobile_number", "label": "Mobile Number", "db_field": "number", "required": true },
        { "key": "dealership_name", "label": "Company Name", "db_field": "name", "required": true }
      ],
      "goal_key": "interested",
      "goal_value": "Yes",
      "source": "sales_calling",
      "user_id": "7ceb489a-0007-475e-97c2-dfaa3f19326d",
      "created_at": new Date("2026-07-02T06:55:04.984Z"),
      "updated_at": new Date("2026-07-05T09:13:20.748Z"),
      "is_deleted": false
    }
  ];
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
  const campaigns = [
    {
      "id": "04b0cb0f-ee5b-41e9-89cf-4d161b12a582",
      "org_id": "d3b07384-d113-4956-a5db-8f1b67cf9d22",
      "user_id": "7ceb489a-0007-475e-97c2-dfaa3f19326d",
      "name": "Test Service Agent",
      "agent_id": "e913ef94-7afb-41b4-8029-1fd6f70a2e60",
      "status": "Running",
      "retry_enabled": false,
      "retry_max": 3,
      "retry_intervals": [{ "type": "DAY", "value": 1 }],
      "calls_made": 7,
      "calls_connected": 5,
      "calls_not_connected": 2,
      "total_contacts": 7,
      "is_api": false,
      "created_date": new Date(),
      "updated_date": new Date(),
      "is_deleted": false
    },
    {
      "id": "c9b0cb0f-ee5b-41e9-89cf-4d161b12a599",
      "org_id": "e9b07384-d113-4956-a5db-8f1b67cf9d23",
      "user_id": "8de0cb0f-ee5b-41e9-89cf-4d161b12a585",
      "name": "Acme Test Campaign",
      "agent_id": "e913ef94-7afb-41b4-8029-1fd6f70a2e60",
      "status": "Running",
      "retry_enabled": false,
      "retry_max": 3,
      "retry_intervals": [{ "type": "DAY", "value": 1 }],
      "calls_made": 7,
      "calls_connected": 5,
      "calls_not_connected": 2,
      "total_contacts": 7,
      "is_api": false,
      "created_date": new Date(),
      "updated_date": new Date(),
      "is_deleted": false
    }
  ];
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

  console.log('Seeding Verification Contacts & CallHistories...');
  const now = new Date();
  const getPastDate = (daysAgo, hoursAgo = 0) => {
    const d = new Date(now.getTime());
    d.setDate(d.getDate() - daysAgo);
    d.setHours(d.getHours() - hoursAgo);
    return d;
  };

  const orgsToSeed = [
    { org_id: "d3b07384-d113-4956-a5db-8f1b67cf9d22", campaign_id: "04b0cb0f-ee5b-41e9-89cf-4d161b12a582", prefix: "alpever" },
    { org_id: "e9b07384-d113-4956-a5db-8f1b67cf9d23", campaign_id: "c9b0cb0f-ee5b-41e9-89cf-4d161b12a599", prefix: "acme" }
  ];

  for (const orgItem of orgsToSeed) {
    const contactsData = [
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000001`, name: "Rahul Sharma", number: "+919876543210" },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000002`, name: "Priya Patel", number: "+919876543211" },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000003`, name: "Amit Kumar", number: "+919876543212" },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000004`, name: "Sneha Reddy", number: "+919876543213" },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000005`, name: "Vikram Singh", number: "+919876543214" },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000006`, name: "Ananya Roy", number: "+919876543215" },
      { id: `c0010000-0000-4000-8000-${orgItem.prefix}000007`, name: "Rohan Gupta", number: "+919876543216" }
    ];

    for (const c of contactsData) {
      await prisma.contact.upsert({
        where: { id: c.id },
        update: {
          name: c.name,
          number: c.number,
          status: "CALLED",
          is_called: true
        },
        create: {
          id: c.id,
          org_id: orgItem.org_id,
          campaign_id: orgItem.campaign_id,
          name: c.name,
          number: c.number,
          status: "CALLED",
          is_called: true,
          attempts: 1
        }
      });
    }

    const callLogsData = [
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000001`,
        call_id: `call_${orgItem.prefix}_101`,
        contact_number: "+919876543210",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000001`,
        status: "COMPLETED",
        duration: 145,
        conversation_tone: "Happy",
        meaningful_conversation: true,
        call_end_reason: "AI_END_CALL",
        extracted_entities: { appointment_status: "Booked", service_type: "General Service" },
        created_date: getPastDate(0, 2)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000002`,
        call_id: `call_${orgItem.prefix}_102`,
        contact_number: "+919876543211",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000002`,
        status: "CONNECTED",
        duration: 98,
        conversation_tone: "Cooperative",
        meaningful_conversation: true,
        call_end_reason: "CUSTOMER_HANGUP",
        extracted_entities: { appointment_status: "Booked", service_type: "Oil Change" },
        created_date: getPastDate(1, 4)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000003`,
        call_id: `call_${orgItem.prefix}_103`,
        contact_number: "+919876543212",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000003`,
        status: "COMPLETED",
        duration: 75,
        conversation_tone: "Neutral",
        meaningful_conversation: true,
        call_end_reason: "CUSTOMER_HANGUP",
        extracted_entities: { appointment_status: "No", service_not_booked_reason: "High Price" },
        created_date: getPastDate(2, 1)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000004`,
        call_id: `call_${orgItem.prefix}_104`,
        contact_number: "+919876543213",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000004`,
        status: "BUSY",
        duration: 0,
        conversation_tone: null,
        meaningful_conversation: false,
        call_end_reason: null,
        extracted_entities: null,
        created_date: getPastDate(2, 6)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000005`,
        call_id: `call_${orgItem.prefix}_105`,
        contact_number: "+919876543214",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000005`,
        status: "NO_ANSWER",
        duration: 0,
        conversation_tone: null,
        meaningful_conversation: false,
        call_end_reason: null,
        extracted_entities: null,
        created_date: getPastDate(3, 3)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000006`,
        call_id: `call_${orgItem.prefix}_106`,
        contact_number: "+919876543215",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000006`,
        status: "COMPLETED",
        duration: 110,
        conversation_tone: "Frustrated",
        meaningful_conversation: true,
        call_end_reason: "CUSTOMER_HANGUP",
        extracted_entities: { appointment_status: "No", service_not_booked_reason: "Serviced Elsewhere" },
        created_date: getPastDate(4, 5)
      },
      {
        id: `h0010000-0000-4000-8000-${orgItem.prefix}000007`,
        call_id: `call_${orgItem.prefix}_107`,
        contact_number: "+919876543216",
        contact_id: `c0010000-0000-4000-8000-${orgItem.prefix}000007`,
        status: "FAILED",
        duration: 0,
        conversation_tone: null,
        meaningful_conversation: false,
        call_end_reason: "INTERNAL_ERROR",
        extracted_entities: null,
        created_date: getPastDate(5, 2)
      }
    ];

    for (const log of callLogsData) {
      await prisma.callHistory.upsert({
        where: { id: log.id },
        update: {
          status: log.status,
          duration: log.duration,
          conversation_tone: log.conversation_tone,
          meaningful_conversation: log.meaningful_conversation,
          call_end_reason: log.call_end_reason,
          extracted_entities: log.extracted_entities,
          created_date: log.created_date
        },
        create: {
          id: log.id,
          org_id: orgItem.org_id,
          campaign_id: orgItem.campaign_id,
          agent_id: "e913ef94-7afb-41b4-8029-1fd6f70a2e60",
          call_id: log.call_id,
          contact_number: log.contact_number,
          contact_id: log.contact_id,
          status: log.status,
          duration: log.duration,
          conversation_tone: log.conversation_tone,
          meaningful_conversation: log.meaningful_conversation,
          call_end_reason: log.call_end_reason,
          extracted_entities: log.extracted_entities,
          created_date: log.created_date
        }
      });
    }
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
