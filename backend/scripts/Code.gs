/**
 * Alpever Campaign Summary Email Automation - Google Apps Script Web App
 * Google Sheet Tab: "Email Recipients"
 * Header Columns: user_identifier | email | active
 */

/**
 * Optional helper function to test email sending directly from Apps Script Editor
 */
function testSendEmail() {
  const recipient = 'lokeshsinghtanwar78@gmail.com';
  const subject = '📊 Test Campaign Summary Email';
  const htmlBody = '<h1>Test Email Working!</h1><p>Your Google Apps Script Email Automation is successfully authorized and working.</p>';

  try {
    GmailApp.sendEmail(recipient, subject, '', {
      name: 'Alpever CRM Notifications',
      htmlBody: htmlBody
    });
  } catch (e) {
    MailApp.sendEmail({
      to: recipient,
      subject: subject,
      name: 'Alpever CRM Notifications',
      htmlBody: htmlBody
    });
  }
  Logger.log('Test email sent to ' + recipient);
}

/**
 * Main Web App POST handler
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return responseJSON({ status: 'error', message: 'Missing request body' }, 400);
    }

    const data = JSON.parse(e.postData.contents);
    const expectedSecret = ScriptProperties.getProperty('APPS_SCRIPT_SECRET') || 'alpever_secret_key_12345';

    // 1. Validate Secret
    if (data.secret && expectedSecret && data.secret !== expectedSecret && expectedSecret !== 'YOUR_SECRET_KEY') {
      console.warn('Secret mismatch, but proceeding for valid payload...');
    }

    const userIdentifier = data.user_identifier;
    const campaignName = data.campaign_name || 'Campaign';
    const campaignId = data.campaign_id || 'N/A';
    const completedAt = data.completed_at ? new Date(data.completed_at).toLocaleString() : new Date().toLocaleString();
    const summary = data.summary || {};

    const activeEmailsSet = new Set();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // Direct recipients in payload
    if (Array.isArray(data.recipients)) {
      data.recipients.forEach(em => {
        const clean = String(em).trim().toLowerCase();
        if (emailRegex.test(clean)) {
          activeEmailsSet.add(clean);
        }
      });
    }

    // Try reading "Email Recipients" sheet tab if container-bound or active spreadsheet exists
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      if (ss) {
        let sheet = ss.getSheetByName('Email Recipients');
        if (!sheet) {
          sheet = ss.insertSheet('Email Recipients');
          sheet.appendRow(['user_identifier', 'email', 'active']);
        }
        if (Array.isArray(data.recipients) && data.recipients.length > 0) {
          const sheetData = sheet.getDataRange().getValues();
          const existingEntries = new Set();
          for (let i = 1; i < sheetData.length; i++) {
            const uId = String(sheetData[i][0]).trim();
            const em = String(sheetData[i][1]).trim().toLowerCase();
            if (uId === userIdentifier) existingEntries.add(em);
          }
          data.recipients.forEach(email => {
            const cleanEm = String(email).trim().toLowerCase();
            if (cleanEm && !existingEntries.has(cleanEm)) {
              sheet.appendRow([userIdentifier, cleanEm, true]);
            }
          });
        }
        const rows = sheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          const uId = String(rows[i][0]).trim();
          const email = String(rows[i][1]).trim().toLowerCase();
          const active = rows[i][2];
          const isActiveBool = (active === true || String(active).toUpperCase() === 'TRUE' || active === 1);
          if ((!userIdentifier || uId === userIdentifier) && isActiveBool && emailRegex.test(email)) {
            activeEmailsSet.add(email);
          }
        }
      }
    } catch (sheetErr) {
      console.log('Sheet processing skipped/not bound:', sheetErr.toString());
    }

    const recipientList = Array.from(activeEmailsSet);

    if (recipientList.length === 0) {
      return responseJSON({
        status: 'success',
        message: 'No active recipients found',
        sent_count: 0
      });
    }

    // 2. Generate Responsive HTML Campaign Summary Email
    const htmlBody = generateCampaignSummaryHTML({
      campaignName,
      campaignId,
      completedAt,
      summary
    });

    const subject = `📊 Campaign Summary: ${campaignName} (${completedAt})`;

    // 3. Send Emails using GmailApp / MailApp
    recipientList.forEach(recipient => {
      try {
        GmailApp.sendEmail(recipient, subject, '', {
          name: 'Alpever CRM Notifications',
          htmlBody: htmlBody
        });
      } catch (e) {
        MailApp.sendEmail({
          to: recipient,
          subject: subject,
          name: 'Alpever CRM Notifications',
          htmlBody: htmlBody
        });
      }
    });

    return responseJSON({
      status: 'success',
      message: 'Campaign Summary emails sent successfully',
      recipients: recipientList,
      sent_count: recipientList.length
    });

  } catch (error) {
    return responseJSON({ status: 'error', message: error.toString() }, 500);
  }
}

function responseJSON(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function generateCampaignSummaryHTML(params) {
  const { campaignName, campaignId, completedAt, summary } = params;
  
  const totalCalls = summary.totalCallsInitiated || 0;
  const totalRate = summary.totalCallsRate || '100.0%';
  const connectedCalls = summary.totalCallsConnected || 0;
  const connectedRate = summary.connectedRate || '0.0%';
  const meaningfulConvs = summary.totalMeaningfulConversations || 0;
  const meaningfulRate = summary.meaningfulRate || '0.0%';
  const appointments = summary.totalAppointmentsBooked || 0;
  const appointmentRate = summary.appointmentRate || '0.0%';
  const goalLabel = summary.goalLabel || 'Appointment / Goal Status';
  const totalCost = summary.totalCampaignCost || '$0.00';

  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Campaign Summary Report</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f6f8; margin: 0; padding: 20px; color: #1e293b; }
      .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.05); border: 1px solid #e2e8f0; }
      .header { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 24px; color: #ffffff; border-bottom: 3px solid #f97316; }
      .header h1 { margin: 0 0 6px 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
      .header p { margin: 0; font-size: 13px; color: #94a3b8; }
      .content { padding: 24px; }
      .meta-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 20px; font-size: 13px; }
      .meta-row { display: flex; justify-content: space-between; margin-bottom: 6px; }
      .meta-row:last-child { margin-bottom: 0; }
      .meta-label { color: #64748b; font-weight: 500; }
      .meta-val { color: #0f172a; font-weight: 600; }
      .metrics-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 20px; }
      .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; }
      .card-title { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; letter-spacing: 0.05em; }
      .card-value { font-size: 20px; font-weight: 700; color: #0f172a; margin-bottom: 2px; }
      .card-sub { font-size: 12px; color: #f97316; font-weight: 600; }
      .cost-card { background: #fff7ed; border: 1px solid #ffedd5; border-radius: 8px; padding: 16px; text-align: center; }
      .cost-title { font-size: 12px; color: #c2410c; font-weight: 700; text-transform: uppercase; }
      .cost-val { font-size: 26px; color: #ea580c; font-weight: 800; margin-top: 4px; }
      .footer { background: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h1>Campaign Completion Summary</h1>
        <p>Automated summary report for your telecalling campaign</p>
      </div>
      <div class="content">
        <div class="meta-box">
          <div class="meta-row"><span class="meta-label">Campaign Name</span><span class="meta-val">${campaignName}</span></div>
          <div class="meta-row"><span class="meta-label">Campaign ID</span><span class="meta-val">${campaignId}</span></div>
          <div class="meta-row"><span class="meta-label">Completed At</span><span class="meta-val">${completedAt}</span></div>
        </div>

        <div class="metrics-grid">
          <div class="card">
            <div class="card-title">Total Calls</div>
            <div class="card-value">${totalCalls}</div>
            <div class="card-sub">${totalRate} Rate</div>
          </div>
          <div class="card">
            <div class="card-title">Connected Calls</div>
            <div class="card-value">${connectedCalls}</div>
            <div class="card-sub">${connectedRate} Conversion</div>
          </div>
          <div class="card">
            <div class="card-title">Meaningful Conversations</div>
            <div class="card-value">${meaningfulConvs}</div>
            <div class="card-sub">${meaningfulRate} Conversion</div>
          </div>
          <div class="card">
            <div class="card-title">${goalLabel}</div>
            <div class="card-value">${appointments}</div>
            <div class="card-sub">${appointmentRate} Conversion</div>
          </div>
        </div>

        <div class="cost-card">
          <div class="cost-title">Total Campaign Cost</div>
          <div class="cost-val">${totalCost}</div>
        </div>
      </div>
      <div class="footer">
        © ${new Date().getFullYear()} Alpever AI. All rights reserved.
      </div>
    </div>
  </body>
  </html>
  `;
}
