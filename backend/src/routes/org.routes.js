const router = require('express').Router();
const orgController = require('../controllers/org.controller');
const { adminMiddleware } = require('../middleware/auth.middleware');

// All organization management routes require admin privileges
router.use(adminMiddleware);

router.get('/', orgController.getOrgs);
router.post('/', orgController.createOrg);
router.put('/:id', orgController.updateOrg);

module.exports = router;

