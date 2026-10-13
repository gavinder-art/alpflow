/**
 * Read-Only Audit Script for Stuck Contacts
 * Identifies contacts remaining in INITIATED + is_called=false + next_attempt_at=null > 15 minutes.
 * Usage: node src/scripts/audit-stuck-contacts.js
 */

const prisma = require('../config/prisma');

async function auditStuckContacts() {
  console.log('=== READ-ONLY AUDIT: STUCK CONTACTS ===\n');

  try {
    const now = new Date();
    const STUCK_THRESHOLD_MS = 15 * 60 * 1000; // 15 minutes
    const stuckCutoff = new Date(now.getTime() - STUCK_THRESHOLD_MS);

    const stuckContacts = await prisma.contact.findMany({
      where: {
        is_deleted: false,
        status: 'INITIATED',
        is_called: false,
        next_attempt_at: null,
        updated_date: { lt: stuckCutoff }
      },
      include: {
        campaign: {
          select: {
            id: true,
            name: true,
            status: true
          }
        }
      },
      orderBy: {
        updated_date: 'asc'
      }
    });

    if (stuckContacts.length === 0) {
      console.log('No stuck contacts found (> 15 minutes in INITIATED state with next_attempt_at=null).');
      process.exit(0);
    }

    console.log(`Found ${stuckContacts.length} stuck contact(s):\n`);

    stuckContacts.forEach((contact, index) => {
      const ageInMinutes = Math.floor((now.getTime() - new Date(contact.updated_date).getTime()) / (1000 * 60));
      console.log(`--- [Stuck Contact #${index + 1}] ---`);
      console.log(`Campaign ID:     ${contact.campaign_id}`);
      console.log(`Campaign Name:   ${contact.campaign?.name || 'N/A'}`);
      console.log(`Campaign Status: ${contact.campaign?.status || 'N/A'}`);
      console.log(`Contact ID:      ${contact.id}`);
      console.log(`Contact Number:  ${contact.number}`);
      console.log(`Contact Status:  ${contact.status}`);
      console.log(`Attempts:        ${contact.attempts}`);
      console.log(`Is Called:       ${contact.is_called}`);
      console.log(`Next Attempt At: ${contact.next_attempt_at}`);
      console.log(`Updated Date:    ${contact.updated_date.toISOString()}`);
      console.log(`Age in Minutes:  ${ageInMinutes} mins\n`);
    });

    console.log('=== END OF AUDIT ===');
  } catch (error) {
    console.error('Audit script failed:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

auditStuckContacts();
