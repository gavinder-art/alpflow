const router = require('express').Router();
const reportController = require('../controllers/report.controller');

router.get('/calls', reportController.getCallLogs);
router.get('/analytics', reportController.getCallAnalytics);
router.get('/calls/export', reportController.exportCallLogsCsv);
router.get('/export-excel', reportController.exportReportExcel);
router.get('/denial-reasons', reportController.getDenialReasons);
router.get('/call-end-reasons', reportController.getCallEndReasons);
router.get('/calls/:id', reportController.getCallById);
router.post('/calls/:id/sync', reportController.syncCallWithProvider);
router.get('/calls/:id/sync', reportController.syncCallWithProvider);

module.exports = router;
