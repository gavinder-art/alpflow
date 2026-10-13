const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const Responder = require('../utils/responder');
const crypto = require('crypto');

// GET /api/users - List all active users under the current tenant
const getUsers = async (req, res) => {
  try {
    const where = {
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN') {
      where.org_id = req.user.org_id;
    }
    const users = await prisma.user.findMany({
      where,
      include: {
        org: {
          select: {
            id: true,
            name: true
          }
        }
      },
      orderBy: {
        created_date: 'desc'
      }
    });

    // Sanitize user data
    const sanitized = users.map(u => ({
      id: u.id,
      org_id: u.org_id,
      org: u.org,
      email: u.email,
      role: u.role,
      created_date: u.created_date,
      updated_date: u.updated_date
    }));

    return Responder.success(res, sanitized);
  } catch (error) {
    console.error('Error fetching users:', error.message);
    return Responder.error(res, 'Failed to retrieve users.');
  }
};

// POST /api/users - Create a new user under the current tenant
const createUser = async (req, res) => {
  try {
    const { email, password, role, org_id } = req.body;

    // Validate inputs
    if (!email || !password) {
      return Responder.badRequest(res, 'Email and password are required.');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return Responder.badRequest(res, 'Invalid email address format.');
    }

    if (password.length < 8) {
      return Responder.badRequest(res, 'Password must be at least 8 characters long.');
    }

    let targetRole = 'USER';
    if (req.user.role === 'SUPERADMIN') {
      if (role === 'SUPERADMIN' || role === 'ADMIN' || role === 'USER') {
        targetRole = role;
      }
    } else {
      if (role === 'ADMIN' || role === 'USER') {
        targetRole = role;
      }
    }

    let targetOrgId = req.user.org_id;
    if (req.user.role === 'SUPERADMIN') {
      targetOrgId = org_id || null;
    }

    // Check if user already exists
    const existing = await prisma.user.findFirst({
      where: {
        email: email.trim().toLowerCase()
      }
    });

    if (existing) {
      if (existing.is_deleted) {
        // Reactivate soft-deleted user
        const hashedPassword = await bcrypt.hash(password, 10);
        const reactivated = await prisma.user.update({
          where: { id: existing.id },
          data: {
            password: hashedPassword,
            role: targetRole,
            org_id: targetOrgId,
            is_deleted: false
          }
        });

        return Responder.success(res, {
          id: reactivated.id,
          org_id: reactivated.org_id,
          email: reactivated.email,
          role: reactivated.role
        });
      }
      return Responder.badRequest(res, `User with email '${email}' already exists.`);
    }

    // Hash password and create user
    const hashedPassword = await bcrypt.hash(password, 10);
    let user = await prisma.user.create({
      data: {
        org_id: targetOrgId,
        email: email.trim().toLowerCase(),
        password: hashedPassword,
        role: targetRole
      }
    });

    const generatedApiKey = crypto.randomBytes(16).toString('hex');
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        proxy_tenant_id: user.id,
        proxy_api_key: generatedApiKey
      }
    });

    return Responder.created(res, {
      id: user.id,
      org_id: user.org_id,
      email: user.email,
      role: user.role,
      proxy_api_key: user.proxy_api_key
    });
  } catch (error) {
    console.error('Error creating user:', error.message);
    return Responder.error(res, 'Failed to create user.');
  }
};

// PUT /api/users/:id - Update user details under the current tenant
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { email, password, role, org_id } = req.body;    // Verify user exists and belongs to same tenant
    const existingWhere = {
      id,
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN') {
      existingWhere.org_id = req.user.org_id;
    }
    const existing = await prisma.user.findFirst({
      where: existingWhere
    });

    if (!existing) {
      return Responder.notFound(res, 'User not found.');
    }

    const updateData = {};

    if (email && email.trim() !== '') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return Responder.badRequest(res, 'Invalid email address format.');
      }

      // Check conflict
      if (existing.email.toLowerCase() !== email.trim().toLowerCase()) {
        const conflict = await prisma.user.findFirst({
          where: {
            email: email.trim().toLowerCase(),
            is_deleted: false
          }
        });
        if (conflict) {
          return Responder.badRequest(res, `Email '${email}' is already in use.`);
        }
      }
      updateData.email = email.trim().toLowerCase();
    }

    if (password && password.trim() !== '') {
      if (password.length < 8) {
        return Responder.badRequest(res, 'Password must be at least 8 characters long.');
      }
      updateData.password = await bcrypt.hash(password, 10);
    }

    if (role) {
      if (req.user.role === 'SUPERADMIN') {
        if (role === 'SUPERADMIN' || role === 'ADMIN' || role === 'USER') {
          updateData.role = role;
        }
      } else {
        if (role === 'ADMIN' || role === 'USER') {
          updateData.role = role;
        }
      }
    }

    if (req.user.role === 'SUPERADMIN') {
      if (org_id !== undefined) {
        updateData.org_id = org_id || null;
      }
    }
    const updated = await prisma.user.update({
      where: { id },
      data: updateData
    });

    return Responder.success(res, {
      id: updated.id,
      org_id: updated.org_id,
      email: updated.email,
      role: updated.role
    });
  } catch (error) {
    console.error('Error updating user:', error.message);
    return Responder.error(res, 'Failed to update user.');
  }
};

// DELETE /api/users/:id - Soft delete a user under the current tenant
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Prevent self-deletion
    if (req.user.id === id) {
      return Responder.badRequest(res, 'You cannot delete your own admin account.');
    }

    // Verify user exists and belongs to same tenant
    const existingWhere = {
      id,
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN') {
      existingWhere.org_id = req.user.org_id;
    }
    const existing = await prisma.user.findFirst({
      where: existingWhere
    });

    if (!existing) {
      return Responder.notFound(res, 'User not found.');
    }

    await prisma.user.update({
      where: { id },
      data: {
        is_deleted: true
      }
    });

    return Responder.success(res, { message: 'User has been soft-deleted successfully.' });
  } catch (error) {
    console.error('Error deleting user:', error.message);
    return Responder.error(res, 'Failed to remove user.');
  }
};

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser
};
