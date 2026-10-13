const router = require('express').Router();
const developerController = require('../controllers/developer.controller');
const apikeyMiddleware = require('../middleware/apikey.middleware');
const { authMiddleware, csrfMiddleware } = require('../middleware/auth.middleware');

// Public API endpoint for M2M call initiation (X-API-Key auth, bypasses session/CSRF cookies)
router.post('/v1/initiate', apikeyMiddleware, developerController.initiateCallApi);

// Protected routes (require session authentication & CSRF validation)
router.get('/profile', authMiddleware, csrfMiddleware, developerController.getProfile);
router.put('/webhook', authMiddleware, csrfMiddleware, developerController.updateWebhook);
router.post('/webhook/test', authMiddleware, csrfMiddleware, developerController.testWebhook);
router.post('/api-key/regenerate', authMiddleware, csrfMiddleware, developerController.regenerateApiKey);

module.exports = router;
