const XLSX = require('xlsx');
const fs = require('fs');
const prisma = require('../config/prisma');
const { contactQueue } = require('../queues/_queue');
const { CAMPAIGN_STATUS } = require('../config/constants');
const Responder = require('../utils/responder');

function parseDueDate(dateVal) {
  if (!dateVal) return null;
  if (dateVal instanceof Date) {
    if (isNaN(dateVal.getTime())) return null;
    let year = dateVal.getUTCHours() === 0 ? dateVal.getUTCFullYear() : dateVal.getFullYear();
    let month = dateVal.getUTCHours() === 0 ? dateVal.getUTCMonth() : dateVal.getMonth();
    let day = dateVal.getUTCHours() === 0 ? dateVal.getUTCDate() : dateVal.getDate();
    return new Date(Date.UTC(year, month, day));
  }
  const num = Number(dateVal);
  if (!isNaN(num) && num >= 30000 && num <= 60000) {
    const date = new Date((num - 25569) * 86400 * 1000);
    if (!isNaN(date.getTime())) {
      return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    }
  }
  const trimmed = String(dateVal).trim();
  if (!trimmed) return null;
  const ymdMatch = trimmed.match(/^(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})$/);
  if (ymdMatch) return new Date(Date.UTC(parseInt(ymdMatch[1], 10), parseInt(ymdMatch[2], 10) - 1, parseInt(ymdMatch[3], 10)));
  const dmyMatch = trimmed.match(/^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{4})$/);
  if (dmyMatch) return new Date(Date.UTC(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10)));
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
  }
  return null;
}

// POST /api/contact/upload - Handle Excel/CSV file contact upload
const upload = async (req, res) => {
  const filePath = req.file?.path;

  try {
    const { campaign_id } = req.body;

    if (!campaign_id || typeof campaign_id !== 'string') {
      if (filePath) await fs.promises.unlink(filePath).catch(() => { });
      return Responder.badRequest(res, 'Valid campaign ID is required.');
    }

    if (!req.file) {
      return Responder.badRequest(res, 'File is required.');
    }

    // Verify campaign exists, is active, and belongs to the tenant
    const campaignWhere = { id: campaign_id };
    if (req.user.role !== 'SUPERADMIN') {
      campaignWhere.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      campaignWhere.user_id = req.user.id;
    }
    const campaign = await prisma.campaign.findFirst({
      where: campaignWhere
    });

    if (!campaign || campaign.is_deleted) {
      if (filePath) await fs.promises.unlink(filePath).catch(() => { });
      return Responder.badRequest(res, 'The specified campaign does not exist or has been deleted.');
    }

    if (campaign.status === CAMPAIGN_STATUS.PAUSED || campaign.status === CAMPAIGN_STATUS.STOPPED) {
      if (filePath) await fs.promises.unlink(filePath).catch(() => { });
      return Responder.badRequest(res, `Campaign is ${campaign.status.toLowerCase()}. Contact uploads are blocked.`);
    }

    // Parse the spreadsheet
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rawData = XLSX.utils.sheet_to_json(sheet);

    if (!rawData || rawData.length === 0) {
      await fs.promises.unlink(filePath).catch(() => { });
      return Responder.badRequest(res, 'The uploaded file is empty or has invalid structure.');
    }

    const errors = [];
    const validatedContacts = [];
    const seenNumbers = new Set();

    // Validate rows
    rawData.forEach((row, index) => {
      const rowNum = index + 2; // 1-indexed spreadsheet number + header row

      // Case-insensitive key matching for Name and Number/Phone
      const nameKey = Object.keys(row).find(key => /name/i.test(key));
      const numberKey = Object.keys(row).find(key => /number|phone/i.test(key));

      const nameVal = nameKey ? String(row[nameKey] || '').trim() : '';
      const numberVal = numberKey ? String(row[numberKey] || '').trim() : '';

      if (!nameVal) {
        errors.push(`Row ${rowNum}: Name is mandatory.`);
      }
      if (!numberVal) {
        errors.push(`Row ${rowNum}: Number is mandatory.`);
      }

      if (nameVal && numberVal) {
        // Clean number formatting (strip optional spaces/dashes, leave digits)
        const cleanedNumber = numberVal.replace(/[\s-()]/g, '');
        if (seenNumbers.has(cleanedNumber)) {
          // Skip internal duplicates within same sheet
          return;
        }
        seenNumbers.add(cleanedNumber);
        validatedContacts.push({
          name: nameVal,
          number: cleanedNumber
        });
      }
    });

    // If there are row-level validation errors, reject and return them
    if (errors.length > 0) {
      await fs.promises.unlink(filePath).catch(() => { });
      return Responder.badRequest(res, 'Spreadsheet validation failed.', errors.slice(0, 50));
    }

    if (validatedContacts.length === 0) {
      await fs.promises.unlink(filePath).catch(() => { });
      return Responder.badRequest(res, 'No valid contacts found in the file.');
    }

    // Queue bulk job
    await contactQueue.add(
      'bulk-upload',
      {
        campaign_id,
        contacts: validatedContacts,
        org_id: campaign.org_id
      }
    );

    // Clean up temporary file immediately after successful queuing
    await fs.promises.unlink(filePath).catch(() => { });

    return Responder.success(res, {
      message: `Successfully validated and queued ${validatedContacts.length} contacts for upload.`
    });

  } catch (error) {
    console.error('Error during contact upload:', error.message);
    if (filePath) {
      await fs.promises.unlink(filePath).catch(() => { });
    }
    return Responder.error(res, 'An internal error occurred while processing the contact upload.');
  }
};

// POST /api/contact/upload-mapped - Handle JSON mapped contact upload with duplicate handling
const uploadMapped = async (req, res) => {
  try {
    const { campaign_id, contacts } = req.body;

    if (!campaign_id || typeof campaign_id !== 'string') {
      return Responder.badRequest(res, 'Valid campaign ID is required.');
    }

    if (!contacts || !Array.isArray(contacts) || contacts.length === 0) {
      return Responder.badRequest(res, 'A non-empty list of contacts is required.');
    }

    // Verify campaign exists, is active, and belongs to the tenant
    const campaignWhere = { id: campaign_id };
    if (req.user.role !== 'SUPERADMIN') {
      campaignWhere.org_id = req.user.org_id;
    }
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN') {
      campaignWhere.user_id = req.user.id;
    }
    const campaign = await prisma.campaign.findFirst({
      where: campaignWhere
    });

    if (!campaign || campaign.is_deleted) {
      return Responder.badRequest(res, 'The specified campaign does not exist or has been deleted.');
    }

    if (campaign.status === CAMPAIGN_STATUS.PAUSED || campaign.status === CAMPAIGN_STATUS.STOPPED) {
      return Responder.badRequest(res, `Campaign is ${campaign.status.toLowerCase()}. Contact uploads are blocked.`);
    }

    const errors = [];
    const validatedContacts = [];
    const seenNumbers = new Set();
    const fileDuplicates = new Set();

    contacts.forEach((c, index) => {
      const rowNum = index + 1;
      const nameVal = String(c.name || '').trim();
      const rawNumber = String(c.number || '').trim();
      const numberVal = rawNumber.replace(/\D/g, '').slice(-10);

      // Check if row is completely blank (e.g. trailing empty Excel rows)
      const hasAnyData = Boolean(
        nameVal ||
        rawNumber ||
        (c.additional_context && Object.values(c.additional_context).some(v => v !== undefined && v !== null && String(v).trim() !== ''))
      );
      if (!hasAnyData) {
        return; // Skip completely blank rows without generating errors
      }

      if (!nameVal) {
        errors.push(`Row ${rowNum}: Name is mandatory.`);
      }
      if (!numberVal || numberVal.length !== 10) {
        errors.push(`Row ${rowNum}: Valid 10-digit mobile number is mandatory (found: "${rawNumber || 'empty'}").`);
      }

      if (nameVal && numberVal && numberVal.length === 10) {
        const cleanedNumber = numberVal.replace(/[\s-()]/g, '');
        if (seenNumbers.has(cleanedNumber)) {
          fileDuplicates.add(cleanedNumber);
        } else {
          seenNumbers.add(cleanedNumber);

          const additionalContext = {
            ...(c.additional_context || c.additional_data || {})
          };

          // Capture any flat parameters sent on the contact object (excluding name, number, etc.)
          Object.entries(c).forEach(([k, v]) => {
            if (k !== 'name' && k !== 'number' && k !== 'additional_data' && k !== 'additional_context') {
              if (v !== undefined && v !== null && v !== '') {
                additionalContext[k] = v;
              }
            }
          });

          validatedContacts.push({
            name: nameVal,
            number: cleanedNumber,
            additional_context: additionalContext
          });
        }
      }
    });

    if (errors.length > 0) {
      return Responder.badRequest(res, 'Contact validation failed.', errors.slice(0, 50));
    }

    if (validatedContacts.length === 0) {
      return Responder.badRequest(res, 'No valid contacts found in the uploaded file.');
    }

    // Backend validation: query existing campaign contacts stored in the database
    const allCleanedNumbers = Array.from(seenNumbers);
    const databaseDuplicates = new Set();
    if (allCleanedNumbers.length > 0) {
      const duplicateWhere = {
        campaign_id: campaign_id,
        is_deleted: false,
        number: { in: allCleanedNumbers }
      };
      if (req.user.role !== 'SUPERADMIN') {
        duplicateWhere.org_id = req.user.org_id;
      } else {
        duplicateWhere.org_id = campaign.org_id;
      }
      const existing = await prisma.contact.findMany({
        where: duplicateWhere,
        select: {
          number: true
        }
      });
      existing.forEach(item => {
        databaseDuplicates.add(item.number);
      });
    }

    // Store only unique, non-duplicate phone numbers (filtering out db duplicates)
    const finalContactsToStore = [];
    validatedContacts.forEach(c => {
      if (!databaseDuplicates.has(c.number)) {
        finalContactsToStore.push(c);
      }
    });

    const totalProcessed = contacts.length;
    const uniqueStored = finalContactsToStore.length;
    const duplicatesIgnored = totalProcessed - uniqueStored;

    // Perform synchronous database insertion and counter update if unique contacts exist
    if (finalContactsToStore.length > 0) {
      const contactsWithIds = finalContactsToStore.map(c => ({
        id: crypto.randomUUID(),
        campaign_id,
        org_id: campaign.org_id,
        name: c.name,
        number: c.number,
        additional_context: c.additional_context || null
      }));

      await prisma.$transaction(async (tx) => {
        await tx.contact.createMany({
          data: contactsWithIds
        });
        await tx.campaign.update({
          where: { id: campaign_id },
          data: {
            total_contacts: { increment: contactsWithIds.length }
          }
        });
      });

      // Queue background job for initiating call triggers
      await contactQueue.add(
        'trigger-calls-only',
        {
          campaign_id,
          contact_ids: contactsWithIds.map(c => c.id),
          org_id: campaign.org_id
        }
      );
    }

    // Return success response with processed statistics
    return Responder.success(res, {
      success: true,
      totalProcessed,
      uniqueStored,
      duplicatesIgnored,
      message: `Contacts processed successfully. ${uniqueStored} unique contacts saved and queued for calling.`
    });

  } catch (error) {
    console.error('Error during contact json upload:', error.message);
    return Responder.error(res, error.message || 'An internal error occurred while processing the contact upload.');
  }
};

module.exports = {
  upload,
  uploadMapped
};
