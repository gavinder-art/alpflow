const router = require('express').Router();
const organizationController = require('../controllers/organization.controller');
const { adminMiddleware } = require('../middleware/auth.middleware');

// All organization management routes require admin privileges
router.use(adminMiddleware);

router.get('/', organizationController.getOrganizations);
router.post('/', organizationController.createOrganization);
router.put('/:id', organizationController.updateOrganization);

module.exports = router;

