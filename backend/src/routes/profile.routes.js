const router = require('express').Router();
const profileController = require('../controllers/profile.controller');

// Profile Routes
router.get('/', profileController.getProfile);
router.put('/', profileController.updateProfile);

// Email Recipients Routes
router.get('/recipients', profileController.getRecipients);
router.post('/recipients', profileController.addRecipient);
router.delete('/recipients/:id', profileController.deleteRecipient);

// WhatsApp Recipients Routes
router.get('/whatsapp-recipients', profileController.getWhatsappRecipients);
router.post('/whatsapp-recipients', profileController.addWhatsappRecipient);
router.delete('/whatsapp-recipients/:id', profileController.deleteWhatsappRecipient);

// Unified Notification Recipients Routes
router.get('/notification-recipients', profileController.getNotificationRecipients);
router.post('/notification-recipients', profileController.addNotificationRecipient);
router.put('/notification-recipients/:id', profileController.updateNotificationRecipient);
router.delete('/notification-recipients/:id', profileController.deleteNotificationRecipient);

module.exports = router;
