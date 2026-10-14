const router = require('express').Router();
const agentController = require('../controllers/agent.controller');

router.get('/', agentController.getAgents);
router.get('/:id', agentController.getAgentById);
router.post('/:agentId/test-call', agentController.testCall);
router.post('/', agentController.createAgent);
router.put('/:id', agentController.updateAgent);
router.delete('/:id', agentController.deleteAgent);

module.exports = router;
