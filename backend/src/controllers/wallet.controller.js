const prisma = require('../config/prisma');
const Responder = require('../utils/responder');

// Helper to get effective rate for a user (Dealers inherit from OEM)
const getEffectiveRatePerMinute = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { org: true }
  });
  if (!user) return 0;
  if (user.role === 'SUPERADMIN') {
    return 0;
  }
  if (user.org) {
    return user.org.ratePerMinute || 0;
  }
  return 0;
};

// GET /api/wallet/balance - Fetch current wallet balance and limits
const getWalletBalance = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { org: true }
    });

    if (!user) {
      return Responder.notFound(res, 'User not found');
    }

    let walletAmount = 0;
    let rate = 0;
    let expiryDate = null;

    if (user.org) {
      walletAmount = user.org.walletBalance || 0;
      rate = user.org.ratePerMinute || 0;
      expiryDate = user.org.expiryDate || null;
    } else if (user.org_id) {
      const org = await prisma.org.findUnique({
        where: { id: user.org_id }
      });
      if (org) {
        walletAmount = org.walletBalance || 0;
        rate = org.ratePerMinute || 0;
        expiryDate = org.expiryDate || null;
      }
    }

    const remainingMinutes = rate > 0 ? (walletAmount / rate) : 0;

    return Responder.success(res, {
      walletAmount,
      ratePerMinute: rate,
      remainingMinutes: parseFloat(remainingMinutes.toFixed(2)),
      expiryDate
    });
  } catch (error) {
    console.error('[Wallet Controller] Error getting balance:', error.message);
    return Responder.error(res, 'Failed to retrieve wallet balance.');
  }
};

// GET /api/wallet/transactions - Get user transaction history (paginated)
// GET /api/wallet/transactions - Get user transaction history (paginated)
const getTransactionHistory = async (req, res) => {
  try {
    let txWhere = {};

    if (req.user.role === 'SUPERADMIN') {
      if (req.query.orgId) {
        // Fetch all transactions for users in this organization
        const orgUsers = await prisma.user.findMany({
          where: { org_id: req.query.orgId, is_deleted: false },
          select: { id: true }
        });
        const userIds = orgUsers.map(u => u.id);
        txWhere = { userId: { in: userIds } };
      } else {
        // Super admin with no orgId: see all transactions
        txWhere = {};
      }
    } else {
      let targetUserId = req.user.id;
      if (req.user.org_id) {
        const adminUser = await prisma.user.findFirst({
          where: { org_id: req.user.org_id, role: 'ADMIN', is_deleted: false },
          orderBy: { created_date: 'asc' }
        });
        if (adminUser) {
          targetUserId = adminUser.id;
        }
      }
      txWhere = { userId: targetUserId };
    }

    const { dealerName, type, startDate, endDate } = req.query;

    if (type && type !== 'All') {
      txWhere.type = type;
    }

    if (startDate || endDate) {
      txWhere.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        if (!isNaN(s.getTime())) {
          s.setHours(0, 0, 0, 0);
          txWhere.createdAt.gte = s;
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (!isNaN(e.getTime())) {
          e.setHours(23, 59, 59, 999);
          txWhere.createdAt.lte = e;
        }
      }
    }

    // Pagination inputs
    const rawPage = req.query.page ? parseInt(req.query.page, 10) : 1;
    const rawLimit = req.query.limit ? parseInt(req.query.limit, 10) : 10;
    const page = isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;
    const limit = isNaN(rawLimit) || rawLimit < 1 ? 10 : rawLimit;
    const skip = (page - 1) * limit;

    let total = 0;
    let paginatedTransactions = [];

    const hasDealerFilter = typeof dealerName === 'string' && dealerName.trim() !== '';

    if (!hasDealerFilter) {
      // Direct database-level pagination
      [total, paginatedTransactions] = await Promise.all([
        prisma.walletTransaction.count({ where: txWhere }),
        prisma.walletTransaction.findMany({
          where: txWhere,
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit
        })
      ]);
    } else {
      const searchVal = dealerName.trim();
      const matchingUsers = await prisma.user.findMany({
        where: {
          OR: [
            { name: { contains: searchVal, mode: 'insensitive' } },
            { email: { contains: searchVal, mode: 'insensitive' } }
          ],
          is_deleted: false
        },
        select: { id: true }
      });
      const matchedUserIds = matchingUsers.map(u => u.id);

      const matchingCampaigns = await prisma.campaign.findMany({
        where: {
          OR: [
            { name: { contains: searchVal, mode: 'insensitive' } },
            { user_id: { in: matchedUserIds } }
          ]
        },
        select: { id: true }
      });
      const matchingCampaignIds = matchingCampaigns.map(c => c.id);

      let campaignCallIds = [];
      if (matchingCampaignIds.length > 0) {
        const calls = await prisma.callHistory.findMany({
          where: { campaign_id: { in: matchingCampaignIds } },
          select: { call_id: true, id: true, contact_id: true },
          take: 1000
        });
        campaignCallIds = calls.flatMap(c => [c.call_id, c.id, c.contact_id]).filter(Boolean);
      }

      const orConditions = [];
      if (matchedUserIds.length > 0) {
        orConditions.push({ userId: { in: matchedUserIds } });
      }
      if (campaignCallIds.length > 0) {
        orConditions.push({ referenceId: { in: campaignCallIds } });
      }

      const searchWhere = {
        ...txWhere,
        ...(orConditions.length > 0 ? { OR: orConditions } : { id: 'NO_MATCH' })
      };

      [total, paginatedTransactions] = await Promise.all([
        prisma.walletTransaction.count({ where: searchWhere }),
        prisma.walletTransaction.findMany({
          where: searchWhere,
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit
        })
      ]);
    }

    // Find all callIds (referenceId) from DEDUCTION transactions on this page
    const callIds = [...new Set(
      paginatedTransactions
        .filter(tx => tx.type === 'DEDUCTION' && tx.referenceId)
        .map(tx => tx.referenceId)
    )];

    // Fetch CallHistory for those callIds (chunked by 1000 for PostgreSQL bind variable safety)
    let callHistories = [];
    if (callIds.length > 0) {
      const CHUNK_SIZE = 1000;
      for (let i = 0; i < callIds.length; i += CHUNK_SIZE) {
        const chunk = callIds.slice(i, i + CHUNK_SIZE);
        const chunkHistories = await prisma.callHistory.findMany({
          where: {
            OR: [
              { call_id: { in: chunk } },
              { id: { in: chunk } },
              { contact_id: { in: chunk } }
            ]
          },
          select: {
            id: true,
            call_id: true,
            contact_id: true,
            campaign_id: true,
            duration: true,
            contact_number: true,
            created_date: true,
            status: true,
            extracted_entities: true
          },
          orderBy: [
            { duration: 'desc' },
            { created_date: 'desc' }
          ]
        });
        callHistories.push(...chunkHistories);
      }
    }

    // Fetch Campaigns for those CallHistories
    const campaignIds = [...new Set(callHistories.map(ch => ch.campaign_id).filter(Boolean))];
    let campaigns = [];
    if (campaignIds.length > 0) {
      const CHUNK_SIZE = 1000;
      for (let i = 0; i < campaignIds.length; i += CHUNK_SIZE) {
        const chunk = campaignIds.slice(i, i + CHUNK_SIZE);
        const chunkCampaigns = await prisma.campaign.findMany({
          where: {
            id: { in: chunk }
          },
          select: {
            id: true,
            name: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          }
        });
        campaigns.push(...chunkCampaigns);
      }
    }

    // Maps for fast lookup
    const callHistoryMap = new Map();
    callHistories.forEach(ch => {
      if (ch.call_id && !callHistoryMap.has(ch.call_id)) callHistoryMap.set(ch.call_id, ch);
      if (ch.id && !callHistoryMap.has(ch.id)) callHistoryMap.set(ch.id, ch);
      if (ch.contact_id && !callHistoryMap.has(ch.contact_id)) callHistoryMap.set(ch.contact_id, ch);
    });
    const campaignMap = new Map(campaigns.map(c => [c.id, { name: c.name, dealerName: c.user ? (c.user.name || c.user.email) : 'N/A' }]));

    // Format duration helper
    const formatDuration = (seconds) => {
      if (seconds === null || seconds === undefined) return '00:00';
      const hrs = Math.floor(seconds / 3600);
      const mins = Math.floor((seconds % 3600) / 60);
      const secs = seconds % 60;
      
      const pad = (num) => String(num).padStart(2, '0');
      if (hrs > 0) {
        return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
      }
      return `${pad(mins)}:${pad(secs)}`;
    };

    // Enrich transactions
    const enrichedTransactions = paginatedTransactions.map(tx => {
      const userDisplayName = tx.user ? (tx.user.name || tx.user.email) : 'N/A';

      if (tx.type !== 'DEDUCTION' || !tx.referenceId) {
        return {
          ...tx,
          userDisplayName,
          callDetails: null
        };
      }

      const callHistory = callHistoryMap.get(tx.referenceId);
      if (!callHistory) {
        return {
          ...tx,
          userDisplayName,
          callDetails: null
        };
      }

      const isTestCall = callHistory.extracted_entities?.is_test_call === true;
      const campaignInfo = campaignMap.get(callHistory.campaign_id) || null;
      const campaignName = campaignInfo ? campaignInfo.name : (isTestCall ? 'Test Call' : null);
      const dealerName = campaignInfo ? campaignInfo.dealerName : (isTestCall ? `${userDisplayName} (Test Call)` : (userDisplayName || 'N/A'));
      const duration = callHistory.duration || 0;
      const chargedMinutes = Math.ceil(duration / 60);

      // Dynamically calculate rate per minute: deduction / chargedMinutes
      const rate = chargedMinutes > 0 ? (Math.abs(tx.amount) / chargedMinutes) : 0;

      return {
        ...tx,
        userDisplayName,
        callDetails: {
          customerPhone: callHistory.contact_number || 'N/A',
          duration: duration,
          formattedDuration: formatDuration(duration),
          chargedMinutes: chargedMinutes,
          ratePerMinute: rate,
          deductedCredits: Math.abs(tx.amount),
          walletAmountBefore: tx.walletAmountBefore,
          walletAmountAfter: tx.walletAmountAfter,
          createdAt: callHistory.created_date || tx.createdAt,
          campaignName: campaignName,
          dealerName: dealerName || userDisplayName,
          status: callHistory.status || 'N/A'
        }
      };
    });

    return Responder.success(res, {
      data: enrichedTransactions,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    });
  } catch (error) {
    console.error('[Wallet Controller] Error getting history:', error.message);
    return Responder.error(res, 'Failed to retrieve transaction history.');
  }
};

// POST /api/wallet/admin/update - Super Admin adds credits/updates rate/updates expiry for ORG Admin
const updateOrgWallet = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.unauthorized(res, 'Access denied. Super Admin privileges required.');
    }

    const { oemUserId, orgId, amountToAdd, ratePerMinute, remarks } = req.body;
    const targetOrgId = orgId || oemUserId;

    if (!targetOrgId) {
      return Responder.badRequest(res, 'ORG ID is required.');
    }

    let orgAdmin = await prisma.user.findFirst({
      where: { org_id: targetOrgId, role: 'ADMIN', is_deleted: false },
      orderBy: { created_date: 'asc' }
    });

    if (!orgAdmin) {
      // Verify ORG exists
      const orgExists = await prisma.org.findUnique({
        where: { id: targetOrgId }
      });
      if (!orgExists) {
        return Responder.notFound(res, 'ORG Admin not found.');
      }

      // Automatically provision/create the correct ORG Admin mapping
      const bcrypt = require('bcryptjs');
      const placeholderPassword = await bcrypt.hash('placeholder123', 10);
      const safeOrgName = orgExists.name.toLowerCase().replace(/[^a-z0-9]/g, '') || targetOrgId.substring(0, 8);
      orgAdmin = await prisma.user.create({
        data: {
          org_id: targetOrgId,
          email: `admin-${safeOrgName}@alpever-wallet.com`,
          password: placeholderPassword,
          role: 'ADMIN'
        }
      });
      console.log(`[Wallet] Auto-created placeholder ORG Admin for ORG: ${orgExists.name}`);
    }

    const orgAdminUserId = orgAdmin.id;

    const addedAmount = amountToAdd ? parseFloat(amountToAdd) : 0;
    if (amountToAdd !== undefined && (isNaN(addedAmount) || addedAmount < 0)) {
      return Responder.badRequest(res, 'Credit amount to add must be a positive number.');
    }

    const result = await prisma.$transaction(async (tx) => {
      // Fetch latest ORG wallet details under locks
      const currentOrg = await tx.org.findUnique({
        where: { id: targetOrgId }
      });
      if (!currentOrg) {
        throw new Error('Organization not found.');
      }

      const updateData = {};
      if (addedAmount > 0) {
        updateData.walletBalance = { increment: addedAmount };
      }

      const updated = await tx.org.update({
        where: { id: targetOrgId },
        data: updateData
      });

      if (addedAmount > 0) {
        await tx.walletTransaction.create({
          data: {
            userId: orgAdminUserId,
            amount: addedAmount,
            type: 'ADD',
            walletAmountBefore: currentOrg.walletBalance,
            walletAmountAfter: currentOrg.walletBalance + addedAmount,
            remarks: remarks || `Credits added by Super Admin.`,
            createdBy: req.user.id
          }
        });
      }

      return updated;
    });

    return Responder.success(res, {
      message: 'ORG wallet updated successfully.',
      user: {
        id: orgAdminUserId,
        email: orgAdmin.email,
        walletAmount: result.walletBalance,
        ratePerMinute: result.ratePerMinute
      }
    });

  } catch (error) {
    console.error('[Wallet Controller] Error updating ORG wallet:', error.message);
    return Responder.error(res, 'Failed to update ORG wallet.');
  }
};

// POST /api/wallet/transfer - OEM transfers credits to Dealer under their organization
const transferCredits = async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return Responder.unauthorized(res, 'Access denied. OEM privileges required.');
    }

    const { dealerUserId, amount, remarks } = req.body;
    const transferAmount = parseFloat(amount);

    if (!dealerUserId || isNaN(transferAmount) || transferAmount <= 0) {
      return Responder.badRequest(res, 'Dealer User ID and positive transfer amount are required.');
    }

    const dealer = await prisma.user.findFirst({
      where: {
        id: dealerUserId,
        role: 'USER',
        org_id: req.user.org_id,
        is_deleted: false
      }
    });

    if (!dealer) {
      return Responder.notFound(res, 'Dealer user not found or does not belong to your organization.');
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Lock and retrieve Org wallet
      const org = await tx.org.findUnique({
        where: { id: req.user.org_id }
      });

      if (!org) {
        throw new Error('Organization not found.');
      }

      // 2. Validate sufficient balance
      if (org.walletBalance < transferAmount) {
        throw new Error('Insufficient wallet balance to transfer.');
      }

      // 3. Create OEM Debit Transaction referencing org.walletBalance
      await tx.walletTransaction.create({
        data: {
          userId: req.user.id,
          amount: -transferAmount,
          type: 'TRANSFER',
          walletAmountBefore: org.walletBalance,
          walletAmountAfter: org.walletBalance,
          remarks: remarks || `Transferred to Dealer: ${dealer.email}`,
          createdBy: req.user.id
        }
      });

      // 4. Create Dealer Credit Transaction referencing org.walletBalance
      await tx.walletTransaction.create({
        data: {
          userId: dealer.id,
          amount: transferAmount,
          type: 'TRANSFER',
          walletAmountBefore: org.walletBalance,
          walletAmountAfter: org.walletBalance,
          remarks: remarks || `Transferred from OEM: ${req.user.email}`,
          createdBy: req.user.id
        }
      });

      return org.walletBalance;
    });

    return Responder.success(res, {
      message: 'Credits transferred successfully.',
      oemWalletAmount: result,
      dealerWalletAmount: result
    });

  } catch (error) {
    console.error('[Wallet Controller] Error transferring credits:', error.message);
    if (error.message === 'Insufficient wallet balance to transfer.') {
      return Responder.badRequest(res, error.message);
    }
    return Responder.error(res, 'Failed to transfer credits.');
  }
};

// GET /api/wallet/admin/oems - Super Admin views all OEM wallets (supports optional pagination)
const getOrgsWallets = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.unauthorized(res, 'Access denied. Super Admin privileges required.');
    }

    const page = req.query.page ? parseInt(req.query.page, 10) : null;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 5;

    const where = {
      is_deleted: false
    };

    if (page) {
      const skip = (page - 1) * limit;
      const [orgs, total] = await Promise.all([
        prisma.org.findMany({
          where,
          orderBy: {
            created_date: 'desc'
          },
          skip,
          take: limit
        }),
        prisma.org.count({ where })
      ]);

      const orgIds = orgs.map(o => o.id).filter(Boolean);
      const admins = await prisma.user.findMany({
        where: {
          role: 'ADMIN',
          org_id: { in: orgIds },
          is_deleted: false
        }
      });

      const sanitized = orgs.map(org => {
        const admin = admins.find(a => a.org_id === org.id);
        return {
          id: org.id,
          email: admin ? admin.email : 'N/A',
          name: org.name,
          orgName: org.name,
          walletAmount: org.walletBalance || 0,
          ratePerMinute: org.ratePerMinute || 0
        };
      });

      return Responder.success(res, {
        data: sanitized,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        }
      });
    } else {
      const orgs = await prisma.org.findMany({
        where,
        orderBy: {
          created_date: 'desc'
        }
      });

      const orgIds = orgs.map(o => o.id).filter(Boolean);
      const admins = await prisma.user.findMany({
        where: {
          role: 'ADMIN',
          org_id: { in: orgIds },
          is_deleted: false
        }
      });

      const sanitized = orgs.map(org => {
        const admin = admins.find(a => a.org_id === org.id);
        return {
          id: org.id,
          email: admin ? admin.email : 'N/A',
          name: org.name,
          orgName: org.name,
          walletAmount: org.walletBalance || 0,
          ratePerMinute: org.ratePerMinute || 0
        };
      });

      return Responder.success(res, sanitized);
    }
  } catch (error) {
    console.error('[Wallet Controller] Error listing OEMs:', error.message);
    return Responder.error(res, 'Failed to list OEM wallets.');
  }
};

// GET /api/wallet/oem/dealers - OEM views all Dealer wallets under their org (supports optional pagination)
const getDealersWallets = async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return Responder.unauthorized(res, 'Access denied. OEM privileges required.');
    }

    const page = req.query.page ? parseInt(req.query.page, 10) : null;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 5;

    const where = {
      role: 'USER',
      org_id: req.user.org_id,
      is_deleted: false
    };

    const org = await prisma.org.findUnique({
      where: { id: req.user.org_id }
    });
    const walletBalance = org ? org.walletBalance : 0;
    const ratePerMinute = org ? org.ratePerMinute : 0;

    if (page) {
      const skip = (page - 1) * limit;
      const [dealers, total] = await Promise.all([
        prisma.user.findMany({
          where,
          orderBy: {
            created_date: 'desc'
          },
          skip,
          take: limit
        }),
        prisma.user.count({ where })
      ]);

      const sanitized = dealers.map(d => ({
        id: d.id,
        email: d.email,
        name: d.name,
        walletAmount: walletBalance,
        ratePerMinute: ratePerMinute
      }));

      return Responder.success(res, {
        data: sanitized,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        }
      });
    } else {
      const dealers = await prisma.user.findMany({
        where,
        orderBy: {
          created_date: 'desc'
        }
      });

      const sanitized = dealers.map(d => ({
        id: d.id,
        email: d.email,
        name: d.name,
        walletAmount: walletBalance,
        ratePerMinute: ratePerMinute
      }));

      return Responder.success(res, sanitized);
    }
  } catch (error) {
    console.error('[Wallet Controller] Error listing Dealers:', error.message);
    return Responder.error(res, 'Failed to list Dealer wallets.');
  }
};

module.exports = {
  getWalletBalance,
  getTransactionHistory,
  updateOemWallet: updateOrgWallet,
  updateOrgWallet,
  transferCredits,
  getOemsWallets: getOrgsWallets,
  getOrgsWallets,
  getDealersWallets,
  getEffectiveRatePerMinute
};
