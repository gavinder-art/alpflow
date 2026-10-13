const prisma = require('../config/prisma');
const Responder = require('../utils/responder');

// GET /api/organizations - Get all organizations/OEMs (Superadmin only)
const getOrganizations = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only SUPERADMIN can view organizations.');
    }

    const oems = await prisma.oem.findMany({
      where: { is_deleted: false },
      orderBy: { created_date: 'desc' }
    });

    return Responder.success(res, oems);
  } catch (error) {
    console.error('Error fetching OEMs:', error.message);
    return Responder.error(res, 'Failed to retrieve organizations.');
  }
};

// POST /api/organizations - Create organization/OEM (Superadmin only)
const createOrganization = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only SUPERADMIN can create organizations.');
    }

    const { name } = req.body;
    if (!name || typeof name !== 'string' || name.trim() === '') {
      return Responder.badRequest(res, 'Organization name is required.');
    }

    const trimmedName = name.trim();

    // Check if duplicate name exists
    const existing = await prisma.oem.findFirst({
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

    const oem = await prisma.oem.create({
      data: {
        name: trimmedName
      }
    });

    return Responder.created(res, oem);
  } catch (error) {
    console.error('Error creating OEM:', error.message);
    return Responder.error(res, 'Failed to create organization.');
  }
};

// PUT /api/organizations/:id - Update organization/OEM name (Superadmin only)
const updateOrganization = async (req, res) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only SUPERADMIN can update organizations.');
    }

    const { id } = req.params;
    const { name } = req.body;

    if (!name || typeof name !== 'string' || name.trim() === '') {
      return Responder.badRequest(res, 'Organization name is required.');
    }

    const trimmedName = name.trim();

    // Check if duplicate name exists for another OEM
    const existing = await prisma.oem.findFirst({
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

    const updatedOem = await prisma.oem.update({
      where: { id },
      data: { name: trimmedName }
    });

    return Responder.success(res, updatedOem);
  } catch (error) {
    console.error('Error updating OEM:', error.message);
    return Responder.error(res, 'Failed to update organization.');
  }
};

module.exports = {
  getOrganizations,
  createOrganization,
  updateOrganization
};
