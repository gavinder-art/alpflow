const router = require('express').Router();
const agentController = require('../controllers/agent.controller');
const aiAgentController = require('../controllers/aiAgent.controller');
const { superAdminMiddleware } = require('../middleware/auth.middleware');

router.get('/', agentController.getAgents);
router.get('/:id', agentController.getAgentById);
router.post('/:agentId/test-call', agentController.testCall);
router.post('/', agentController.createAgent);
router.put('/:id', agentController.updateAgent);
router.delete('/:id', agentController.deleteAgent);

// AI Edit Helper, Health & Prompt Version History (SUPERADMIN only)
router.post('/:id/ai-helper', superAdminMiddleware, aiAgentController.postHelper);
router.get('/:id/ai-helper/:requestId', superAdminMiddleware, aiAgentController.getHelperJob);
router.post('/:id/ai-helper/:requestId/confirm', superAdminMiddleware, aiAgentController.confirmHelperJob);
router.get('/:id/health', superAdminMiddleware, aiAgentController.getHealth);
router.get('/:id/versions', superAdminMiddleware, aiAgentController.getVersions);
router.post('/:id/versions/:versionId/restore', superAdminMiddleware, aiAgentController.postRestoreVersion);
router.post('/:id/simulate-turn', superAdminMiddleware, aiAgentController.postSimulateTurn);
router.post('/:id/simulate-suite', superAdminMiddleware, aiAgentController.postSimulateSuite);
router.post('/:id/simulate-faq', superAdminMiddleware, aiAgentController.postSimulateFaq);
router.post('/:id/train-turn', superAdminMiddleware, aiAgentController.postTrainTurn);

module.exports = router;
