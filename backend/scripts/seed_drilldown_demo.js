const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding sample contacts and call histories for drill-down testing...');

  const campaigns = await prisma.campaign.findMany({
    where: { is_deleted: false },
    include: { agent: true }
  });

  if (campaigns.length === 0) {
    console.log('No active campaigns found.');
    return;
  }

  for (const campaign of campaigns) {
    console.log(`\nProcessing Campaign: "${campaign.name}" (${campaign.id})`);
    const goalKey = campaign.agent?.goal_key || 'appointment_status';
    const goalValue = campaign.agent?.goal_value || 'Yes';
    console.log(`Campaign Goal Config: ${goalKey} = "${goalValue}"`);

    const sampleContactsData = [
      { name: 'Rahul Sharma', number: '+919876543210', goalAchieved: true },
      { name: 'Priya Patel', number: '+919876543211', goalAchieved: true },
      { name: 'Amit Verma', number: '+919876543212', goalAchieved: false },
      { name: 'Sneha Gupta', number: '+919876543213', goalAchieved: true },
      { name: 'Vikram Singh', number: '+919876543214', goalAchieved: false },
      { name: 'Ananya Roy', number: '+919876543215', goalAchieved: true },
    ];

    for (const cData of sampleContactsData) {
      let contact = await prisma.contact.findFirst({
        where: {
          campaign_id: campaign.id,
          number: cData.number,
          is_deleted: false
        }
      });

      if (!contact) {
        contact = await prisma.contact.create({
          data: {
            org_id: campaign.org_id,
            campaign_id: campaign.id,
            name: cData.name,
            number: cData.number,
            status: 'COMPLETED',
            is_called: true,
            additional_context: {
              city: 'Mumbai',
              dealership_name: 'Alpever Motors'
            }
          }
        });
      }

      let callHistory = await prisma.callHistory.findFirst({
        where: {
          campaign_id: campaign.id,
          contact_id: contact.id
        }
      });

      const targetGoalVal = cData.goalAchieved ? goalValue : 'No';

      if (!callHistory) {
        await prisma.callHistory.create({
          data: {
            org_id: campaign.org_id,
            call_id: `demo_call_${Date.now()}_${Math.random().toString(36).substring(7)}`,
            campaign_id: campaign.id,
            agent_id: campaign.agent_id,
            contact_id: contact.id,
            contact_number: contact.number,
            status: 'CONNECTED',
            duration: Math.floor(Math.random() * 120) + 30,
            meaningful_conversation: true,
            extracted_entities: {
              [goalKey]: targetGoalVal,
              customer_name: contact.name,
              conversation_summary: `Customer expressed ${cData.goalAchieved ? 'positive' : 'negative'} response.`
            }
          }
        });
      } else {
        const currentEnt = typeof callHistory.extracted_entities === 'object' && callHistory.extracted_entities !== null ? callHistory.extracted_entities : {};
        await prisma.callHistory.update({
          where: { id: callHistory.id },
          data: {
            status: 'CONNECTED',
            meaningful_conversation: true,
            extracted_entities: {
              ...currentEnt,
              [goalKey]: targetGoalVal
            }
          }
        });
      }
    }

    const totalCount = await prisma.contact.count({
      where: { campaign_id: campaign.id, is_deleted: false }
    });
    await prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        total_contacts: totalCount,
        calls_made: totalCount,
        calls_connected: totalCount
      }
    });

    console.log(`Campaign "${campaign.name}": Seeded/Updated contacts (${totalCount} total).`);
  }

  console.log('\nAll campaigns seeded with goal test data successfully!');
}

main()
  .catch((e) => {
    console.error('Error during seed execution:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
