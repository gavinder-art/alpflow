const router = require('express').Router();
const workflowController = require('../controllers/workflow.controller');

router.post('/validate', workflowController.validateWorkflow);
router.post('/', workflowController.createWorkflow);
router.get('/', workflowController.getWorkflows);
router.get('/:id', workflowController.getWorkflowById);
router.put('/:id', workflowController.updateWorkflow);
router.post('/:id/duplicate', workflowController.duplicateWorkflow);
router.delete('/:id', workflowController.deleteWorkflow);
router.patch('/:id/status', workflowController.updateWorkflowStatus);
router.patch('/:id/assign', workflowController.assignWorkflow);

module.exports = router;
