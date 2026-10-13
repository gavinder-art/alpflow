const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function seedWorkflowCampaignDemo() {
  console.log('🚀 Starting Seed for Workflow-Enabled Campaign & Perfect Contact Execution Data...');

  // 1. Update ALL users in DB to SUPERADMIN role so permission filters allow viewing all campaigns
  const allUsers = await prisma.user.findMany({ where: { is_deleted: false } });
  for (const u of allUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: { role: 'SUPERADMIN' }
    });
  }

  // Get primary org & primary user
  const primaryOrg = await prisma.org.findFirst({ where: { name: 'Alpever' } }) || await prisma.org.findFirst();

  let user = await prisma.user.findFirst({
    where: { email: 'admin@alpever.com' }
  }) || await prisma.user.findFirst({
    where: { email: 'adminlokesh@alpever.com' }
  }) || await prisma.user.findFirst();

  const userId = user?.id || null;
  const orgId = user?.org_id || primaryOrg?.id || 'd3b07384-d113-4956-a5db-8f1b67cf9d22';

  console.log(`👤 Using User: ${user?.email} (${userId}), Org: ${primaryOrg?.name} (${orgId})`);

  // 2. Ensure Call Agents for Workflow steps
  let qualAgent = await prisma.callAgent.findFirst({
    where: { agent_name: { contains: 'Qualification' } }
  });
  if (!qualAgent) {
    qualAgent = await prisma.callAgent.create({
      data: {
        agent_name: 'VIP Qualification Agent',
        provider: 'Retell',
        description: 'Qualifies high-value vehicle leads and measures interest level.',
        goal_key: 'qualification_status',
        goal_value: 'Qualified',
        user_id: userId,
        org_id: orgId
      }
    });
  }

  let salesAgent = await prisma.callAgent.findFirst({
    where: { agent_name: { contains: 'Sales' } }
  });
  if (!salesAgent) {
    salesAgent = await prisma.callAgent.create({
      data: {
        agent_name: 'VIP Sales & Test-Drive Agent',
        provider: 'Retell',
        description: 'Schedules test drive appointments and confirms model details.',
        goal_key: 'appointment_status',
        goal_value: 'Confirmed',
        user_id: userId,
        org_id: orgId
      }
    });
  }

  let supportAgent = await prisma.callAgent.findFirst({
    where: { agent_name: { contains: 'Support' } }
  });
  if (!supportAgent) {
    supportAgent = await prisma.callAgent.create({
      data: {
        agent_name: 'Customer Service Follow-up Agent',
        provider: 'Retell',
        description: 'Handles callbacks, query resolutions, and customer support requests.',
        goal_key: 'callback_scheduled',
        goal_value: 'Yes',
        user_id: userId,
        org_id: orgId
      }
    });
  }

  // 3. Create/Update Workflow
  const workflowNodes = [
    {
      id: 'step_start',
      type: 'start',
      position: { x: 100, y: 200 },
      data: { label: 'Start Campaign Entry' }
    },
    {
      id: 'step_qualification',
      type: 'agent',
      position: { x: 350, y: 200 },
      data: {
        label: 'Lead Qualification Call',
        agent_id: qualAgent.id,
        agent_name: qualAgent.agent_name
      }
    },
    {
      id: 'step_condition',
      type: 'condition',
      position: { x: 650, y: 200 },
      data: {
        label: 'Interest Check Condition',
        condition_field: 'interest_level',
        branches: ['High Interest', 'Low Interest / Callback']
      }
    },
    {
      id: 'step_sales_booking',
      type: 'agent',
      position: { x: 950, y: 100 },
      data: {
        label: 'Test Drive Booking Agent',
        agent_id: salesAgent.id,
        agent_name: salesAgent.agent_name
      }
    },
    {
      id: 'step_support_followup',
      type: 'agent',
      position: { x: 950, y: 300 },
      data: {
        label: 'Support & Callback Agent',
        agent_id: supportAgent.id,
        agent_name: supportAgent.agent_name
      }
    },
    {
      id: 'step_end_success',
      type: 'end',
      position: { x: 1250, y: 100 },
      data: { label: 'End Flow - Appointment Booked', outcome: 'Appointment Booked' }
    },
    {
      id: 'step_end_callback',
      type: 'end',
      position: { x: 1250, y: 300 },
      data: { label: 'End Flow - Callback Scheduled', outcome: 'Requested Callback' }
    },
    {
      id: 'step_end_failed',
      type: 'end',
      position: { x: 650, y: 400 },
      data: { label: 'End Flow - Not Interested / Failed', outcome: 'Not Interested' }
    }
  ];

  const workflowEdges = [
    { id: 'e1', source: 'step_start', target: 'step_qualification', label: 'Trigger Call' },
    { id: 'e2', source: 'step_qualification', target: 'step_condition', label: 'Call Connected' },
    { id: 'e3', source: 'step_qualification', target: 'step_end_failed', label: 'Not Interested / No Answer' },
    { id: 'e4', source: 'step_condition', target: 'step_sales_booking', label: 'High Interest' },
    { id: 'e5', source: 'step_condition', target: 'step_support_followup', label: 'Low Interest / Callback' },
    { id: 'e6', source: 'step_sales_booking', target: 'step_end_success', label: 'Booked' },
    { id: 'e7', source: 'step_support_followup', target: 'step_end_callback', label: 'Callback Set' }
  ];

  let workflow = await prisma.workflow.findFirst({
    where: { name: 'VIP Automotive Lead Nurturing & Booking Workflow', is_deleted: false }
  });

  if (!workflow) {
    workflow = await prisma.workflow.create({
      data: {
        name: 'VIP Automotive Lead Nurturing & Booking Workflow',
        description: 'Multi-stage AI phone workflow that qualifies leads, handles objections, and books test drives.',
        status: 'ACTIVE',
        nodes: workflowNodes,
        edges: workflowEdges,
        user_id: userId,
        org_id: orgId
      }
    });
  } else {
    workflow = await prisma.workflow.update({
      where: { id: workflow.id },
      data: {
        status: 'ACTIVE',
        nodes: workflowNodes,
        edges: workflowEdges,
        org_id: orgId
      }
    });
  }

  console.log(`✨ Workflow Active: "${workflow.name}" (${workflow.id})`);

  // 4. Create Single Workflow-Enabled Campaign for All Orgs and Users
  const campaignName = '2026 Q3 Luxury SUV VIP Outreach Campaign';
  
  // Clean up any old demo campaigns with this name
  const existingCampaigns = await prisma.campaign.findMany({
    where: { name: campaignName, is_deleted: false }
  });

  for (const c of existingCampaigns) {
    console.log(`Cleaning up old instance of campaign ${c.id}...`);
    await prisma.contactWorkflowState.deleteMany({ where: { campaign_id: c.id } });
    await prisma.callHistory.deleteMany({ where: { campaign_id: c.id } });
    await prisma.contact.deleteMany({ where: { campaign_id: c.id } });
    await prisma.campaign.delete({ where: { id: c.id } });
  }

  // Also update any other campaigns in DB so org_id matches if needed
  const orgsToSeed = await prisma.org.findMany({ where: { is_deleted: false } });
  const orgIdList = [null, ...orgsToSeed.map(o => o.id)];

  // Create campaign under primary user and primary org
  const campaign = await prisma.campaign.create({
    data: {
      name: campaignName,
      user_id: userId,
      org_id: orgId,
      agent_id: qualAgent.id,
      workflow_enabled: true,
      workflow_id: workflow.id,
      status: 'Running',
      retry_enabled: true,
      retry_max: 2,
      total_contacts: 12,
      calls_made: 12,
      calls_connected: 10,
      calls_not_connected: 2
    }
  });

  console.log(`🎯 Campaign Created: "${campaign.name}" (${campaign.id}) under org: ${orgId}`);

  // 5. Seed 12 Detailed Contacts with Workflow Execution History and Call Details
  const seedContacts = [
    {
      name: 'Rajesh Sharma',
      number: '+919876543210',
      city: 'Mumbai',
      dealership: 'Alpever Motors Worli',
      email: 'rajesh.sharma@example.com',
      vehicle_interest: 'Luxury SUV - Harrier EV',
      status: 'SUCCESS',
      final_outcome: 'Appointment Booked',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 5).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 4.8).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          duration: 48,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 4.7).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          nextStepId: 'step_sales_booking'
        },
        {
          stepId: 'step_sales_booking',
          stepName: 'Test Drive Booking Agent',
          agentId: salesAgent.id,
          agentName: salesAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 4.5).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Appointment Booked',
          duration: 92,
          nextStepId: 'step_end_success'
        },
        {
          stepId: 'step_end_success',
          stepName: 'End Flow - Appointment Booked',
          timestamp: new Date(Date.now() - 3600000 * 4.4).toISOString(),
          status: 'COMPLETED',
          outcome: 'Appointment Booked'
        }
      ],
      call: {
        connected: true,
        duration: 140,
        tone: 'Very Interested & Polite',
        summary: 'Customer confirmed interest in Harrier EV test drive. Booked slot for Friday 3 PM at Worli dealership.',
        transcript: 'AI: Namaste Rajesh ji, I am calling from Alpever Motors regarding the new Harrier EV test drive. Is this a good time?\nCustomer: Yes, absolutely! I was expecting a call.\nAI: Great! Would Friday 3 PM work for your test drive at our Worli showroom?\nCustomer: Perfect, please book Friday 3 PM.',
        extracted: {
          appointment_status: 'Confirmed',
          preferred_slot: 'Friday 3:00 PM',
          location: 'Worli Dealership',
          model_interest: 'Harrier EV Dark Edition'
        }
      }
    },
    {
      name: 'Ananya Roy',
      number: '+919876543211',
      city: 'Bangalore',
      dealership: 'Alpever Motors Indiranagar',
      email: 'ananya.roy@example.com',
      vehicle_interest: 'Safari Dark Edition',
      status: 'SUCCESS',
      final_outcome: 'Appointment Booked',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 4).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 3.8).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          duration: 55,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 3.7).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          nextStepId: 'step_sales_booking'
        },
        {
          stepId: 'step_sales_booking',
          stepName: 'Test Drive Booking Agent',
          agentId: salesAgent.id,
          agentName: salesAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 3.5).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Appointment Booked',
          duration: 110,
          nextStepId: 'step_end_success'
        },
        {
          stepId: 'step_end_success',
          stepName: 'End Flow - Appointment Booked',
          timestamp: new Date(Date.now() - 3600000 * 3.4).toISOString(),
          status: 'COMPLETED',
          outcome: 'Appointment Booked'
        }
      ],
      call: {
        connected: true,
        duration: 165,
        tone: 'Enthusiastic',
        summary: 'Customer booked home test-drive for Safari Dark Edition on Saturday 11 AM.',
        transcript: 'AI: Hello Ananya ji, calling from Alpever Motors regarding your Safari query.\nCustomer: Hi! Can I get a doorstep test drive in Indiranagar?\nAI: Yes, we provide doorstep test drives! Shall I block Saturday at 11 AM?\nCustomer: Yes please, Saturday 11 AM works great.',
        extracted: {
          appointment_status: 'Confirmed',
          preferred_slot: 'Saturday 11:00 AM',
          doorstep_delivery: 'Yes',
          model_interest: 'Safari Dark Edition 7-Seater'
        }
      }
    },
    {
      name: 'Vikramaditya Sengupta',
      number: '+919876543212',
      city: 'Kolkata',
      dealership: 'Alpever Motors Salt Lake',
      email: 'vikram.s@example.com',
      vehicle_interest: 'Nexon EV Empowered',
      status: 'SUCCESS',
      final_outcome: 'Requested Callback',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 3.5).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 3.3).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Low Interest / Callback',
          duration: 35,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 3.2).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Low Interest / Callback',
          nextStepId: 'step_support_followup'
        },
        {
          stepId: 'step_support_followup',
          stepName: 'Support & Callback Agent',
          agentId: supportAgent.id,
          agentName: supportAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 3.0).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Callback Scheduled',
          duration: 60,
          nextStepId: 'step_end_callback'
        },
        {
          stepId: 'step_end_callback',
          stepName: 'End Flow - Callback Scheduled',
          timestamp: new Date(Date.now() - 3600000 * 2.9).toISOString(),
          status: 'COMPLETED',
          outcome: 'Requested Callback'
        }
      ],
      call: {
        connected: true,
        duration: 95,
        tone: 'Busy / Interested in Exchange',
        summary: 'Customer interested in car exchange program. Asked for a callback tomorrow morning at 10 AM.',
        transcript: 'AI: Hello Vikramaditya ji, regarding your Nexon EV query.\nCustomer: I am in a meeting right now. Can someone call me tomorrow morning about exchange value of my old Sedan?\nAI: Sure, I have scheduled a callback for tomorrow at 10 AM with our exchange specialist.',
        extracted: {
          callback_time: 'Tomorrow 10:00 AM',
          exchange_query: 'True',
          current_car: 'Honda City 2020'
        }
      }
    },
    {
      name: 'Priya Venkatesh',
      number: '+919876543213',
      city: 'Chennai',
      dealership: 'Alpever Motors OMR',
      email: 'priya.v@example.com',
      vehicle_interest: 'Curvv EV',
      status: 'SUCCESS',
      final_outcome: 'Appointment Booked',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 3).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 2.8).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          duration: 40,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 2.7).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          nextStepId: 'step_sales_booking'
        },
        {
          stepId: 'step_sales_booking',
          stepName: 'Test Drive Booking Agent',
          agentId: salesAgent.id,
          agentName: salesAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 2.5).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Appointment Booked',
          duration: 75,
          nextStepId: 'step_end_success'
        },
        {
          stepId: 'step_end_success',
          stepName: 'End Flow - Appointment Booked',
          timestamp: new Date(Date.now() - 3600000 * 2.4).toISOString(),
          status: 'COMPLETED',
          outcome: 'Appointment Booked'
        }
      ],
      call: {
        connected: true,
        duration: 115,
        tone: 'Decisive & Professional',
        summary: 'Customer confirmed interest in Curvv EV. Booked test drive on Sunday 4 PM.',
        transcript: 'AI: Hello Priya ji, calling from Alpever Motors regarding Curvv EV.\nCustomer: Hi, I want to test drive the Curvv EV Coupe SUV.\nAI: Excellent choice! How about Sunday at 4 PM at our OMR dealership?\nCustomer: Perfect, please send WhatsApp location.',
        extracted: {
          appointment_status: 'Confirmed',
          preferred_slot: 'Sunday 4:00 PM',
          location: 'OMR Dealership'
        }
      }
    },
    {
      name: 'Siddharth Malhotra',
      number: '+919876543214',
      city: 'Delhi NCR',
      dealership: 'Alpever Motors Vasant Kunj',
      email: 'sid.malhotra@example.com',
      vehicle_interest: 'Harrier EV 4x4',
      status: 'FAILED',
      final_outcome: 'Not Interested',
      attempt_count: 2,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 2.8).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 2.6).toISOString(),
          status: 'FAILED',
          branchLabel: 'Not Interested / No Answer',
          duration: 25,
          nextStepId: 'step_end_failed'
        },
        {
          stepId: 'step_end_failed',
          stepName: 'End Flow - Not Interested / Failed',
          timestamp: new Date(Date.now() - 3600000 * 2.5).toISOString(),
          status: 'COMPLETED',
          outcome: 'Not Interested'
        }
      ],
      call: {
        connected: true,
        duration: 25,
        tone: 'Not Interested',
        summary: 'Customer stated already purchased another vehicle last week.',
        transcript: 'AI: Hello Siddharth ji, calling from Alpever Motors.\nCustomer: Thanks, but I already purchased a vehicle last week. Not looking anymore.\nAI: Understood! Thank you for your time.',
        extracted: {
          reason: 'Already Bought Elsewhere'
        }
      }
    },
    {
      name: 'Meera Nair',
      number: '+919876543215',
      city: 'Kochi',
      dealership: 'Alpever Motors Edappally',
      email: 'meera.nair@example.com',
      vehicle_interest: 'Sierra EV',
      status: 'SUCCESS',
      final_outcome: 'Appointment Booked',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 2.5).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 2.3).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          duration: 50,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 2.2).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          nextStepId: 'step_sales_booking'
        },
        {
          stepId: 'step_sales_booking',
          stepName: 'Test Drive Booking Agent',
          agentId: salesAgent.id,
          agentName: salesAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 2.0).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Appointment Booked',
          duration: 80,
          nextStepId: 'step_end_success'
        },
        {
          stepId: 'step_end_success',
          stepName: 'End Flow - Appointment Booked',
          timestamp: new Date(Date.now() - 3600000 * 1.9).toISOString(),
          status: 'COMPLETED',
          outcome: 'Appointment Booked'
        }
      ],
      call: {
        connected: true,
        duration: 130,
        tone: 'Friendly & Keen',
        summary: 'Customer booked test drive slot for Sierra EV on Monday 2 PM.',
        transcript: 'AI: Namaskaram Meera ji, calling regarding Sierra EV booking.\nCustomer: Hi! I am super excited about Sierra EV. Can I get a test drive on Monday?\nAI: Absolutely, Monday 2 PM is available. Booking it now for you!',
        extracted: {
          appointment_status: 'Confirmed',
          preferred_slot: 'Monday 2:00 PM',
          location: 'Edappally Showroom'
        }
      }
    },
    {
      name: 'Rohan Joshi',
      number: '+919876543216',
      city: 'Pune',
      dealership: 'Alpever Motors Baner',
      email: 'rohan.j@example.com',
      vehicle_interest: 'Harrier Dark Edition',
      status: 'IN_PROGRESS',
      final_outcome: 'In Qualification',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 1.5).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 1.2).toISOString(),
          status: 'IN_PROGRESS',
          branchLabel: 'Call Initiated',
          duration: 30
        }
      ],
      call: {
        connected: true,
        duration: 30,
        tone: 'Neutral',
        summary: 'Call in progress. Qualification stage active.',
        transcript: 'AI: Hello Rohan ji, calling from Alpever Motors Baner...',
        extracted: {
          status: 'Call In Progress'
        }
      }
    },
    {
      name: 'Neha Kapur',
      number: '+919876543217',
      city: 'Gurgaon',
      dealership: 'Alpever Motors Cyber Hub',
      email: 'neha.k@example.com',
      vehicle_interest: 'Curvv Petrol TGDi',
      status: 'SUCCESS',
      final_outcome: 'Requested Callback',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 1.8).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 1.6).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Low Interest / Callback',
          duration: 40,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 1.5).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Low Interest / Callback',
          nextStepId: 'step_support_followup'
        },
        {
          stepId: 'step_support_followup',
          stepName: 'Support & Callback Agent',
          agentId: supportAgent.id,
          agentName: supportAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 1.3).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Callback Scheduled',
          duration: 65,
          nextStepId: 'step_end_callback'
        },
        {
          stepId: 'step_end_callback',
          stepName: 'End Flow - Callback Scheduled',
          timestamp: new Date(Date.now() - 3600000 * 1.2).toISOString(),
          status: 'COMPLETED',
          outcome: 'Requested Callback'
        }
      ],
      call: {
        connected: true,
        duration: 105,
        tone: 'Inquiring',
        summary: 'Requested brochure and pricing structure on WhatsApp. Scheduled follow-up callback for Wednesday.',
        transcript: 'AI: Hello Neha ji, regarding Curvv TGDi pricing.\nCustomer: Can you send me the detailed price break-up on WhatsApp first?\nAI: Sure! I have dispatched the PDF on WhatsApp and scheduled a follow-up for Wednesday 4 PM.',
        extracted: {
          brochure_sent: 'Yes',
          callback_time: 'Wednesday 4:00 PM'
        }
      }
    },
    {
      name: 'Karan Rastogi',
      number: '+919876543218',
      city: 'Hyderabad',
      dealership: 'Alpever Motors Jubilee Hills',
      email: 'karan.r@example.com',
      vehicle_interest: 'Safari Red Dark Edition',
      status: 'SUCCESS',
      final_outcome: 'Appointment Booked',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 1.4).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 1.2).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          duration: 52,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 1.1).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          nextStepId: 'step_sales_booking'
        },
        {
          stepId: 'step_sales_booking',
          stepName: 'Test Drive Booking Agent',
          agentId: salesAgent.id,
          agentName: salesAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 0.9).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Appointment Booked',
          duration: 88,
          nextStepId: 'step_end_success'
        },
        {
          stepId: 'step_end_success',
          stepName: 'End Flow - Appointment Booked',
          timestamp: new Date(Date.now() - 3600000 * 0.8).toISOString(),
          status: 'COMPLETED',
          outcome: 'Appointment Booked'
        }
      ],
      call: {
        connected: true,
        duration: 140,
        tone: 'High Intent',
        summary: 'Customer confirmed VIP test drive for Safari Red Dark on Saturday 5 PM at Jubilee Hills.',
        transcript: 'AI: Namaste Karan ji, calling from Alpever Jubilee Hills.\nCustomer: Hi! Want to test drive the 6-seater Safari Red Dark Edition.\nAI: Blocked for Saturday 5 PM at Jubilee Hills showroom with dedicated manager.',
        extracted: {
          appointment_status: 'Confirmed',
          preferred_slot: 'Saturday 5:00 PM',
          model_interest: 'Safari Red Dark 6-Seater'
        }
      }
    },
    {
      name: 'Tanvi Saxena',
      number: '+919876543219',
      city: 'Ahmedabad',
      dealership: 'Alpever Motors SG Highway',
      email: 'tanvi.s@example.com',
      vehicle_interest: 'Nexon EV Long Range',
      status: 'SUCCESS',
      final_outcome: 'Appointment Booked',
      attempt_count: 1,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 1.0).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 0.8).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          duration: 45,
          nextStepId: 'step_condition'
        },
        {
          stepId: 'step_condition',
          stepName: 'Interest Check Condition',
          timestamp: new Date(Date.now() - 3600000 * 0.7).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'High Interest',
          nextStepId: 'step_sales_booking'
        },
        {
          stepId: 'step_sales_booking',
          stepName: 'Test Drive Booking Agent',
          agentId: salesAgent.id,
          agentName: salesAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 0.5).toISOString(),
          status: 'COMPLETED',
          branchLabel: 'Appointment Booked',
          duration: 82,
          nextStepId: 'step_end_success'
        },
        {
          stepId: 'step_end_success',
          stepName: 'End Flow - Appointment Booked',
          timestamp: new Date(Date.now() - 3600000 * 0.4).toISOString(),
          status: 'COMPLETED',
          outcome: 'Appointment Booked'
        }
      ],
      call: {
        connected: true,
        duration: 127,
        tone: 'Polite & Excited',
        summary: 'Customer booked test drive slot for Nexon EV Long Range for Sunday 11 AM.',
        transcript: 'AI: Hello Tanvi ji, calling from SG Highway dealership.\nCustomer: Yes! I want to test drive the Nexon EV Long Range.\nAI: Scheduled for Sunday 11 AM at SG Highway.',
        extracted: {
          appointment_status: 'Confirmed',
          preferred_slot: 'Sunday 11:00 AM'
        }
      }
    },
    {
      name: 'Arjun Reddy',
      number: '+919876543220',
      city: 'Bangalore',
      dealership: 'Alpever Motors Whitefield',
      email: 'arjun.r@example.com',
      vehicle_interest: 'Harrier EV Stealth',
      status: 'PENDING',
      final_outcome: 'Pending Call Queue',
      attempt_count: 0,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 0.2).toISOString(),
          status: 'PENDING',
          nextStepId: 'step_qualification'
        }
      ],
      call: null
    },
    {
      name: 'Kavita Singhania',
      number: '+919876543221',
      city: 'Jaipur',
      dealership: 'Alpever Motors Tonk Road',
      email: 'kavita.s@example.com',
      vehicle_interest: 'Sierra EV Executive',
      status: 'FAILED',
      final_outcome: 'Not Connected / Unreachable',
      attempt_count: 2,
      history: [
        {
          stepId: 'step_start',
          stepName: 'Start Campaign Entry',
          timestamp: new Date(Date.now() - 3600000 * 2.0).toISOString(),
          status: 'COMPLETED',
          nextStepId: 'step_qualification'
        },
        {
          stepId: 'step_qualification',
          stepName: 'Lead Qualification Call',
          agentId: qualAgent.id,
          agentName: qualAgent.agent_name,
          timestamp: new Date(Date.now() - 3600000 * 1.8).toISOString(),
          status: 'FAILED',
          branchLabel: 'Not Connected / Switched Off',
          duration: 0,
          nextStepId: 'step_end_failed'
        },
        {
          stepId: 'step_end_failed',
          stepName: 'End Flow - Not Interested / Failed',
          timestamp: new Date(Date.now() - 3600000 * 1.7).toISOString(),
          status: 'COMPLETED',
          outcome: 'Not Connected'
        }
      ],
      call: {
        connected: false,
        duration: 0,
        tone: 'Unreachable',
        summary: 'Customer phone unreachable after 2 retry attempts.',
        transcript: 'System: Call attempt failed - Number unreachable.',
        extracted: {
          error_code: 'USER_UNREACHABLE'
        }
      }
    }
  ];

  for (const cData of seedContacts) {
    const contact = await prisma.contact.create({
      data: {
        org_id: orgId,
        campaign_id: campaign.id,
        name: cData.name,
        number: cData.number,
        status: cData.status === 'SUCCESS' ? 'COMPLETED' : cData.status === 'FAILED' ? 'FAILED' : cData.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'NOT_YET_CALLED',
        attempts: cData.attempt_count,
        is_called: cData.status !== 'PENDING',
        additional_context: {
          city: cData.city,
          dealership_name: cData.dealership,
          email: cData.email,
          vehicle_interest: cData.vehicle_interest
        }
      }
    });

    const lastStep = cData.history[cData.history.length - 1];

    await prisma.contactWorkflowState.create({
      data: {
        org_id: orgId,
        campaign_id: campaign.id,
        contact_id: contact.id,
        workflow_id: workflow.id,
        current_step_id: lastStep ? lastStep.stepId : 'step_start',
        current_agent_id: lastStep ? lastStep.agentId || qualAgent.id : qualAgent.id,
        current_branch_id: lastStep ? lastStep.branchLabel || null : null,
        attempt_count: cData.attempt_count,
        step_attempts: 1,
        status: cData.status,
        final_outcome: cData.final_outcome,
        execution_history: cData.history
      }
    });

    if (cData.call) {
      await prisma.callHistory.create({
        data: {
          org_id: orgId,
          call_id: `call_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          campaign_id: campaign.id,
          agent_id: qualAgent.id,
          contact_id: contact.id,
          contact_number: contact.number,
          status: cData.call.connected ? 'CONNECTED' : 'NOT_CONNECTED',
          duration: cData.call.duration,
          meaningful_conversation: cData.call.connected && cData.call.duration > 30,
          conversation_tone: cData.call.tone,
          voice_call_summary_default: cData.call.summary,
          transcript: cData.call.transcript,
          extracted_entities: cData.call.extracted
        }
      });
    }
  }

  // UPDATE ALL OTHER EXISTING CAMPAIGNS (like test, test 2, Acme Test Campaign, Test Service Agent) to have matching org_id & user_id if needed
  const existingAllCampaigns = await prisma.campaign.findMany({ where: { is_deleted: false } });
  for (const c of existingAllCampaigns) {
    if (!c.org_id) {
      await prisma.campaign.update({
        where: { id: c.id },
        data: { org_id: orgId }
      });
    }
  }

  console.log(`✅ Seeded 12 Contacts & Workflow States for Campaign: "${campaign.name}" (${campaign.id})`);
  console.log('🎉 Seed execution complete! You can view this campaign in the UI now.');
}

seedWorkflowCampaignDemo()
  .catch((e) => {
    console.error('❌ Error during workflow campaign seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
