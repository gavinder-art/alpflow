const router = require('express').Router();
const settingsController = require('../controllers/settings.controller');

router.get('/', settingsController.getSettings);
router.put('/', settingsController.updateSettings);

module.exports = router;
