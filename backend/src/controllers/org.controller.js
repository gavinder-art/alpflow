const prisma = require('../config/prisma');
const Responder = require('../utils/responder');

// GET /api/orgs - Get all organizations/OEMs (Superadmin only)
const getOrgs = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only SUPERADMIN can view organizations.');
    }

    const { organizationId } = req.query;
    const where = { is_deleted: false };
    if (organizationId) {
      where.organization_id = organizationId;
    }

    const orgs = await prisma.org.findMany({
      where,
      orderBy: { created_date: 'desc' }
    });

    const enrichedOrgs = orgs.map(org => {
      const walletAmount = org.walletBalance || 0;
      const ratePerMinute = org.ratePerMinute || 0;
      const remainingMinutes = ratePerMinute > 0 ? (walletAmount / ratePerMinute) : 0;
      return {
        ...org,
        walletAmount,
        ratePerMinute,
        remainingMinutes: parseFloat(remainingMinutes.toFixed(2))
      };
    });

    return Responder.success(res, enrichedOrgs);
  } catch (error) {
    console.error('Error fetching orgs:', error.message);
    return Responder.error(res, 'Failed to retrieve organizations.');
  }
};

// POST /api/orgs - Create organization/OEM (Superadmin only)
const createOrg = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only SUPERADMIN can create organizations.');
    }

    const { name, organization_id, ratePerMinute, expiryDate, priority } = req.body;
    if (!name || typeof name !== 'string' || name.trim() === '') {
      return Responder.badRequest(res, 'Organization name is required.');
    }

    const trimmedName = name.trim();

    if (ratePerMinute === undefined || ratePerMinute === null || isNaN(parseFloat(ratePerMinute)) || parseFloat(ratePerMinute) < 0) {
      return Responder.badRequest(res, 'Rate per minute is required and must be a non-negative number.');
    }
    const parsedRate = parseFloat(ratePerMinute);

    if (!expiryDate) {
      return Responder.badRequest(res, 'Expiry date is required.');
    }
    const parsedExpiryDate = new Date(expiryDate);
    if (isNaN(parsedExpiryDate.getTime())) {
      return Responder.badRequest(res, 'Invalid expiry date format.');
    }
    parsedExpiryDate.setUTCHours(23, 59, 59, 999);

    // Check if duplicate name exists
    const existing = await prisma.org.findFirst({
      where: {
        name: {
          equals: trimmedName,
          mode: 'insensitive'
        },
        is_deleted: false
      }
    });

    if (existing) {
      return Responder.badRequest(res, `OEM '${trimmedName}' already exists.`);
    }

    const org = await prisma.org.create({
      data: {
        name: trimmedName,
        organization_id: organization_id || null,
        ratePerMinute: parsedRate,
        expiryDate: parsedExpiryDate,
        walletBalance: 0.0,
        priority: (priority && String(priority).toUpperCase() === 'HIGH') ? 'HIGH' : 'LOW'
      }
    });

    return Responder.created(res, org);
  } catch (error) {
    console.error('Error creating org:', error.message);
    return Responder.error(res, 'Failed to create organization.');
  }
};

// PUT /api/orgs/:id - Update organization (Superadmin only)
const updateOrg = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only SUPERADMIN can update organizations.');
    }

    const { id } = req.params;
    const { name, ratePerMinute, expiryDate, priority } = req.body;

    if (!name || typeof name !== 'string' || name.trim() === '') {
      return Responder.badRequest(res, 'Organization name is required.');
    }

    const trimmedName = name.trim();

    if (ratePerMinute === undefined || ratePerMinute === null || isNaN(parseFloat(ratePerMinute)) || parseFloat(ratePerMinute) < 0) {
      return Responder.badRequest(res, 'Rate per minute is required and must be a non-negative number.');
    }
    const parsedRate = parseFloat(ratePerMinute);

    if (!expiryDate) {
      return Responder.badRequest(res, 'Expiry date is required.');
    }
    const parsedExpiryDate = new Date(expiryDate);
    if (isNaN(parsedExpiryDate.getTime())) {
      return Responder.badRequest(res, 'Invalid expiry date format.');
    }
    parsedExpiryDate.setUTCHours(23, 59, 59, 999);

    // Check if duplicate name exists for another org
    const existing = await prisma.org.findFirst({
      where: {
        name: {
          equals: trimmedName,
          mode: 'insensitive'
        },
        id: {
          not: id
        },
        is_deleted: false
      }
    });

    if (existing) {
      return Responder.badRequest(res, `OEM '${trimmedName}' already exists.`);
    }

    const updatedOrg = await prisma.org.update({
      where: { id },
      data: {
        name: trimmedName,
        ratePerMinute: parsedRate,
        expiryDate: parsedExpiryDate,
        ...(priority ? { priority: String(priority).toUpperCase() === 'HIGH' ? 'HIGH' : 'LOW' } : {})
      }
    });

    return Responder.success(res, updatedOrg);
  } catch (error) {
    console.error('Error updating org:', error.message);
    return Responder.error(res, 'Failed to update organization.');
  }
};

module.exports = {
  getOrgs,
  createOrg,
  updateOrg
};

