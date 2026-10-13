const router = require('express').Router();
const campaignController = require('../controllers/campaign.controller');

router.post('/', campaignController.createCampaign);
router.get('/', campaignController.getCampaigns);
router.get('/:id', campaignController.getCampaignById);
router.get('/:id/analytics', campaignController.getCampaignAnalytics);
router.get('/:id/workflow-results', campaignController.getCampaignWorkflowResults);
router.get('/:id/export-workflow-csv', campaignController.exportWorkflowCampaignCSV);
router.get('/:id/export-workflow-excel', campaignController.exportWorkflowCampaignExcel);
router.put('/:id', campaignController.updateCampaign);
router.patch('/:id/status', campaignController.updateCampaignStatus);
router.delete('/:id', campaignController.deleteCampaign);

module.exports = router;
