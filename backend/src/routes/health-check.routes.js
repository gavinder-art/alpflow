const router = require('express').Router();
const healthCheckController = require('../controllers/healthCheck.controller');

// Public Health Check Route (Bypasses authMiddleware and csrfMiddleware)
router.get('', healthCheckController.getHealthStatus);

module.exports = router;
