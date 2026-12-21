const router = require('express').Router();
const aiAgentController = require('../controllers/aiAgent.controller');
const { superAdminMiddleware } = require('../middleware/auth.middleware');

router.use(superAdminMiddleware);

router.get('/config', aiAgentController.getConfig);
router.post('/follow-ups', aiAgentController.postFollowUps);
router.post('/split-preview', aiAgentController.postSplitPreview);
router.post('/compile-script', aiAgentController.postCompileScript);
router.post('/parse-price-table', aiAgentController.postParsePriceTable);
router.post('/chat-refine-script', aiAgentController.postChatRefineScript);
router.post('/apply-gap-chip', aiAgentController.postApplyGapChip);
router.post('/simulate-compiled-turn', aiAgentController.postSimulateCompiledTurn);
router.post('/simulate-compiled-suite', aiAgentController.postSimulateCompiledSuite);
router.post('/test-rag-preview', aiAgentController.postTestRagPreview);
router.post('/test-rag-coverage', aiAgentController.postTestRagCoverage);
router.post('/builds', aiAgentController.postBuild);
router.get('/builds/active', aiAgentController.getActiveBuildJob);
router.get('/builds/:jobId', aiAgentController.getBuildJob);
router.post('/builds/:jobId/answers', aiAgentController.postBuildAnswers);
router.post('/sessions/:sessionId/end', aiAgentController.postEndSession);
router.get('/agents/:agentId/builder-draft', aiAgentController.getBuilderDraft);
router.get('/admin/sessions', aiAgentController.getAdminSessions);

module.exports = router;
