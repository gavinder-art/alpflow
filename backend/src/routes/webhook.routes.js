const router = require('express').Router();
const webhookController = require('../controllers/webhook.controller');

router.post('/call/status', webhookController.handleCallWebhook);
router.post('/vistara', webhookController.handleCallWebhook);

module.exports = router;
