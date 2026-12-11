const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');

// Helper to parse cookies from headers
const parseCookies = (cookieHeader) => {
  if (!cookieHeader) return {};
  return cookieHeader.split(';').reduce((acc, cookie) => {
    const parts = cookie.trim().split('=');
    if (parts.length >= 2) {
      const key = parts[0];
      const value = parts.slice(1).join('=');
      acc[key] = decodeURIComponent(value);
    }
    return acc;
  }, {});
};

// Middleware to authenticate user session via secure HttpOnly cookie
const authMiddleware = async (req, res, next) => {
  try {
    const cookieHeader = req.headers.cookie;
    const cookies = parseCookies(cookieHeader);
    const token = cookies['__Secure-session'];

    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: No session token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      include: { org: true }
    });

    if (!user || user.is_deleted) {
      return res.status(401).json({ message: 'Unauthorized: Active user not found' });
    }

    if (user.org && user.org.expiryDate && new Date() >= new Date(user.org.expiryDate)) {
      return res.status(401).json({ message: 'Unauthorized: Organization has expired' });
    }

    // Attach verified user to request
    req.user = user;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error.message);
    return res.status(401).json({ message: 'Unauthorized: Invalid or expired session' });
  }
};

// Middleware to protect state-changing requests against CSRF attacks
const csrfMiddleware = (req, res, next) => {
  // Allow safe read-only methods
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  try {
    const cookieHeader = req.headers.cookie;
    const cookies = parseCookies(cookieHeader);
    const csrfCookie = cookies['__Secure-csrf'];
    const csrfHeader = req.headers['x-csrf-token'];

    if (!csrfCookie) {
      return res.status(403).json({ message: 'Forbidden: CSRF cookie is missing' });
    }

    if (!csrfHeader) {
      return res.status(403).json({ message: 'Forbidden: CSRF request header is missing' });
    }

    if (csrfCookie !== csrfHeader) {
      return res.status(403).json({ message: 'Forbidden: CSRF token mismatch' });
    }

    next();
  } catch (error) {
    console.error('CSRF verification failed:', error.message);
    return res.status(403).json({ message: 'Forbidden: CSRF verification failed' });
  }
};

// Middleware to protect admin-only routes
const adminMiddleware = (req, res, next) => {
  if (!req.user || (req.user.role !== 'ADMIN' && req.user.role !== 'SUPERADMIN')) {
    return res.status(403).json({ message: 'Forbidden: Admin privileges required' });
  }
  next();
};

// Middleware to protect SuperAdmin-only routes
const superAdminMiddleware = (req, res, next) => {
  if (!req.user || req.user.role !== 'SUPERADMIN') {
    return res.status(403).json({ message: 'Forbidden: SuperAdmin privileges required' });
  }
  next();
};

module.exports = {
  authMiddleware,
  csrfMiddleware,
  adminMiddleware,
  superAdminMiddleware,
  parseCookies
};
