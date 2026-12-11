const router = require('express').Router();
const authRoutes = require('./auth.routes');
const campaignRoutes = require('./campaign.routes');
const agentRoutes = require('./agent.routes');
const knowledgeRoutes = require('./knowledge.routes');
const contactRoutes = require('./contact.routes');
const reportRoutes = require('./report.routes');
const webhookRoutes = require('./webhook.routes');
const healthcheckRoutes = require('./health-check.routes');
const userRoutes = require('./user.routes');
const orgRoutes = require('./org.routes');
const organizationRoutes = require('./organization.routes');
const developerRoutes = require('./developer.routes');
const profileRoutes = require('./profile.routes');
const walletRoutes = require('./wallet.routes');
const workflowRoutes = require('./workflow.routes');
const settingsRoutes = require('./settings.routes');
const aiAgentRoutes = require('./aiAgent.routes');

const { authMiddleware, csrfMiddleware } = require('../middleware/auth.middleware');

// Auth routes (handles login/logout/session checks internally)
router.use('/auth', authRoutes);

// Protected routes (require secure cookie session and CSRF validation)
router.use('/campaign', authMiddleware, csrfMiddleware, campaignRoutes);
router.use('/workflow', authMiddleware, csrfMiddleware, workflowRoutes);
router.use('/agent', authMiddleware, csrfMiddleware, agentRoutes);
router.use('/knowledge-base', authMiddleware, csrfMiddleware, knowledgeRoutes);
router.use('/contact', authMiddleware, csrfMiddleware, contactRoutes);
router.use('/report', authMiddleware, csrfMiddleware, reportRoutes);
router.use('/users', authMiddleware, csrfMiddleware, userRoutes);
router.use('/orgs', authMiddleware, csrfMiddleware, orgRoutes);
router.use('/organizations', authMiddleware, csrfMiddleware, organizationRoutes);
router.use('/profile', authMiddleware, csrfMiddleware, profileRoutes);
router.use('/wallet', authMiddleware, csrfMiddleware, walletRoutes);
router.use('/admin/settings', authMiddleware, csrfMiddleware, settingsRoutes);
router.use('/ai-agent', authMiddleware, csrfMiddleware, aiAgentRoutes);

// Developer portal routes
router.use('/developer', developerRoutes);

// Webhook routes (called by external telephony providers - bypasses cookies)
router.use('/webhook', webhookRoutes);

// healthcheck routes
router.use('/health-check', healthcheckRoutes);


module.exports = router;
