const prisma = require('../config/prisma');

/**
 * Middleware to authenticate public API calls using the user's proxy API key.
 * Resolves the user and attaches it to req.user for downstream handlers.
 */
const apikeyMiddleware = async (req, res, next) => {
  try {
    const apiKey = req.headers['x-api-key'] || req.headers['X-API-Key'];

    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Missing or invalid API key. Please provide X-API-Key header.'
      });
    }

    const user = await prisma.user.findFirst({
      where: {
        proxy_api_key: apiKey.trim(),
        is_deleted: false
      },
      include: { org: true }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Invalid API key.'
      });
    }

    if (user.org && user.org.expiryDate && new Date() >= new Date(user.org.expiryDate)) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Organization has expired.'
      });
    }

    // Attach user to request
    req.user = user;
    next();
  } catch (error) {
    console.error('[API Key Middleware] Authentication failed:', error.message);
    return res.status(500).json({
      success: false,
      error: 'Internal server authentication error.'
    });
  }
};

module.exports = apikeyMiddleware;
