const prisma = require('../config/prisma');
const Responder = require('../utils/responder');
const { cleanPhoneNumber } = require('../services/neodove.service');

const getProfile = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: {
        org: true
      }
    });

    if (!user || user.is_deleted) {
      return Responder.notFound(res, 'User not found.');
    }

    return Responder.success(res, {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      phone: user.phone,
      lastLogin: user.lastLogin,
      created_date: user.created_date,
      updated_date: user.updated_date,
      updatedAt: user.updatedAt,
      org: user.org ? {
        id: user.org.id,
        name: user.org.name
      } : null
    });
  } catch (error) {
    console.error('Error fetching profile:', error);
    return Responder.error(res, 'Failed to fetch profile.');
  }
};

const updateProfile = async (req, res) => {
  try {
    const { name, phone } = req.body;

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        name: name !== undefined ? name.trim() : undefined,
        phone: phone !== undefined ? phone.trim() : undefined,
      },
      include: {
        org: true
      }
    });

    return Responder.success(res, {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      name: updated.name,
      phone: updated.phone,
      lastLogin: updated.lastLogin,
      created_date: updated.created_date,
      updated_date: updated.updated_date,
      updatedAt: updated.updatedAt,
      org: updated.org ? {
        id: updated.org.id,
        name: updated.org.name
      } : null
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    return Responder.error(res, 'Failed to update profile.');
  }
};

const getNotificationRecipients = async (req, res) => {
  try {
    const recipients = await prisma.notificationRecipient.findMany({
      where: { user_id: req.user.id },
      orderBy: { created_at: 'asc' }
    });
    return Responder.success(res, recipients);
  } catch (error) {
    console.error('Error fetching notification recipients:', error);
    return Responder.error(res, 'Failed to fetch notification recipients.');
  }
};

const addNotificationRecipient = async (req, res) => {
  try {
    const { name, designation, email, phone } = req.body;
    const cleanName = name ? name.trim() : null;
    const cleanDesignation = designation ? designation.trim() : null;
    const cleanEmail = email ? email.trim().toLowerCase() : null;
    let cleanPhone = null;

    if (phone) {
      cleanPhone = cleanPhoneNumber(phone);
      const digitsOnly = cleanPhone.replace(/\D/g, '');
      if (digitsOnly.length < 10 || digitsOnly.length > 15) {
        return Responder.badRequest(res, 'Invalid phone number format. Must contain 10 to 15 digits.');
      }
    }

    if (cleanEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return Responder.badRequest(res, 'Invalid email format.');
      }
    }

    if (!cleanEmail && !cleanPhone) {
      return Responder.badRequest(res, 'Either an Email address or a WhatsApp phone number is required.');
    }

    const recipient = await prisma.notificationRecipient.create({
      data: {
        user_id: req.user.id,
        name: cleanName,
        designation: cleanDesignation,
        email: cleanEmail,
        phone: cleanPhone
      }
    });

    return Responder.created(res, recipient);
  } catch (error) {
    console.error('Error adding notification recipient:', error);
    return Responder.error(res, 'Failed to add notification recipient.');
  }
};

const deleteNotificationRecipient = async (req, res) => {
  try {
    const { id } = req.params;
    const recipient = await prisma.notificationRecipient.findFirst({
      where: { id, user_id: req.user.id }
    });
    if (!recipient) {
      return Responder.notFound(res, 'Notification recipient not found.');
    }

    await prisma.notificationRecipient.delete({
      where: { id }
    });

    return Responder.success(res, { message: 'Notification recipient deleted successfully.' });
  } catch (error) {
    console.error('Error deleting notification recipient:', error);
    return Responder.error(res, 'Failed to delete notification recipient.');
  }
};



const updateNotificationRecipient = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, designation, email, phone } = req.body;

    const existing = await prisma.notificationRecipient.findFirst({
      where: { id, user_id: req.user.id }
    });

    if (!existing) {
      return Responder.notFound(res, 'Notification recipient not found.');
    }

    const cleanName = name !== undefined ? (name ? name.trim() : null) : undefined;
    const cleanDesignation = designation !== undefined ? (designation ? designation.trim() : null) : undefined;
    const cleanEmail = email !== undefined ? (email ? email.trim().toLowerCase() : null) : undefined;
    let cleanPhone = undefined;

    if (phone !== undefined) {
      if (phone) {
        cleanPhone = cleanPhoneNumber(phone);
        const digitsOnly = cleanPhone.replace(/\D/g, '');
        if (digitsOnly.length < 10 || digitsOnly.length > 15) {
          return Responder.badRequest(res, 'Invalid phone number format. Must contain 10 to 15 digits.');
        }
      } else {
        cleanPhone = null;
      }
    }

    if (cleanEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return Responder.badRequest(res, 'Invalid email format.');
      }
    }

    const updated = await prisma.notificationRecipient.update({
      where: { id },
      data: {
        ...(cleanName !== undefined && { name: cleanName }),
        ...(cleanDesignation !== undefined && { designation: cleanDesignation }),
        ...(cleanEmail !== undefined && { email: cleanEmail }),
        ...(cleanPhone !== undefined && { phone: cleanPhone })
      }
    });

    return Responder.success(res, updated);
  } catch (error) {
    console.error('Error updating notification recipient:', error);
    return Responder.error(res, 'Failed to update notification recipient.');
  }
};

module.exports = {
  getProfile,
  updateProfile,
  getRecipients: getNotificationRecipients,
  addRecipient: addNotificationRecipient,
  deleteRecipient: deleteNotificationRecipient,
  getWhatsappRecipients: getNotificationRecipients,
  addWhatsappRecipient: addNotificationRecipient,
  deleteWhatsappRecipient: deleteNotificationRecipient,
  getNotificationRecipients,
  addNotificationRecipient,
  deleteNotificationRecipient,
  updateNotificationRecipient
};
