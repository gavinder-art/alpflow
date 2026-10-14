require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function showAll() {
  const calls = await prisma.callHistory.findMany({
    orderBy: { created_date: 'desc' }
  });
  console.log('Total calls in DB:', calls.length);
  for (let c of calls) {
    console.log(`ID: ${c.id} | created: ${c.created_date.toISOString()} | number: ${c.contact_number} | status: ${c.status} | dur: ${c.duration} | provider_call_id: ${c.provider_call_id} | call_id: ${c.call_id}`);
    if (c.transcript) {
      console.log('  -> Transcript snippet:', c.transcript.substring(0, 80));
    }
  }
}

showAll()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
