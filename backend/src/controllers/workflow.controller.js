const prisma = require('../config/prisma');
const Responder = require('../utils/responder');
const { validateWorkflowStructure, sanitizeWorkflowEdges } = require('../services/workflowEngine.service');

// POST /api/workflow - Create Workflow (SUPERADMIN only)
const createWorkflow = async (req, res) => {
  try {
    if (req.user?.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only Superadmin is authorized to create workflows.');
    }

    const { name, description, nodes, edges, definition, status } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return Responder.badRequest(res, 'Workflow name is required.');
    }

    let resolvedName = name.trim();
    const nameWhere = {
      is_deleted: false
    };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      nameWhere.org_id = req.user.org_id;
    }

    const existingName = await prisma.workflow.findFirst({
      where: {
        ...nameWhere,
        name: { equals: resolvedName, mode: 'insensitive' }
      }
    });

    if (existingName) {
      if (resolvedName.toLowerCase().includes('workflow') || resolvedName.toLowerCase().includes('telephony') || resolvedName.toLowerCase().includes('new')) {
        let count = 1;
        let candidate = `${resolvedName} (${count})`;
        while (await prisma.workflow.findFirst({ where: { ...nameWhere, name: { equals: candidate, mode: 'insensitive' } } })) {
          count++;
          candidate = `${resolvedName} (${count})`;
        }
        resolvedName = candidate;
      } else {
        return Responder.badRequest(res, 'A workflow with this name already exists.');
      }
    }

    const initialNodes = Array.isArray(nodes) ? nodes : [];
    const initialEdges = sanitizeWorkflowEdges(initialNodes, Array.isArray(edges) ? edges : []);

    let workflowStatus = status || 'DRAFT';
    if (workflowStatus === 'ACTIVE') {
      const validation = validateWorkflowStructure(initialNodes, initialEdges);
      if (!validation.isValid) {
        return Responder.badRequest(res, `Workflow validation failed: ${validation.errors.join(' ')}`);
      }
    }

    const workflow = await prisma.workflow.create({
      data: {
        org_id: req.user.org_id,
        user_id: req.user.id,
        name: resolvedName,
        description: description ? description.trim() : null,
        status: workflowStatus,
        nodes: initialNodes,
        edges: initialEdges,
        definition: definition || null
      }
    });

    return Responder.created(res, workflow);
  } catch (error) {
    console.error('[Workflow Controller] Error creating workflow:', error);
    return Responder.error(res, error.message || 'Failed to create workflow.');
  }
};

// GET /api/workflow - List Workflows (org/user-isolated, excludes deleted)
const getWorkflows = async (req, res) => {
  try {
    const page = req.query.page ? parseInt(req.query.page, 10) : null;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 10;
    const search = req.query.search ? req.query.search.trim() : '';
    const status = req.query.status;

    const where = {
      is_deleted: false
    };

    const andConditions = [];

    // Role-based isolation:
    // 1. SUPERADMIN: sees all workflows across all orgs.
    // 2. ADMIN (Org-Admin): sees all workflows assigned to their org or to users/admins in their org.
    // 3. USER (Dealer Agent): ONLY sees workflows explicitly assigned to their user_id.
    if (req.user.role === 'USER') {
      andConditions.push({ user_id: req.user.id });
    } else if (req.user.role === 'ADMIN') {
      const orgFilter = [];
      if (req.user.org_id) {
        orgFilter.push({ org_id: req.user.org_id });
        orgFilter.push({ user: { org_id: req.user.org_id } });
      }
      orgFilter.push({ user_id: req.user.id });
      andConditions.push({ OR: orgFilter });
    }

    if (status && status !== 'All') {
      andConditions.push({ status: status.toUpperCase() });
    }

    if (search) {
      andConditions.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } }
        ]
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    if (page) {
      const skip = (page - 1) * limit;

      const [workflows, totalCount] = await Promise.all([
        prisma.workflow.findMany({
          where,
          include: {
            user: {
              select: { id: true, email: true, role: true }
            }
          },
          orderBy: { updated_at: 'desc' },
          skip,
          take: limit
        }),
        prisma.workflow.count({ where })
      ]);

      const enriched = workflows.map(w => {
        let nodes = [];
        if (Array.isArray(w.nodes)) {
          nodes = w.nodes;
        } else if (typeof w.nodes === 'string') {
          try { nodes = JSON.parse(w.nodes); } catch (e) { nodes = []; }
        }
        if (!Array.isArray(nodes)) nodes = [];
        const agentCount = nodes.filter(n => n && (n.type === 'agent' || n.type === 'AGENT')).length;
        return {
          ...w,
          steps_count: agentCount,
          agent_count: agentCount
        };
      });

      return Responder.success(res, {
        data: enriched,
        pagination: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit)
        }
      });
    } else {
      const workflows = await prisma.workflow.findMany({
        where,
        include: {
          user: {
            select: { id: true, email: true, role: true }
          }
        },
        orderBy: { updated_at: 'desc' }
      });

      const enriched = workflows.map(w => {
        let nodes = [];
        if (Array.isArray(w.nodes)) {
          nodes = w.nodes;
        } else if (typeof w.nodes === 'string') {
          try { nodes = JSON.parse(w.nodes); } catch (e) { nodes = []; }
        }
        if (!Array.isArray(nodes)) nodes = [];
        const agentCount = nodes.filter(n => n && (n.type === 'agent' || n.type === 'AGENT')).length;
        return {
          ...w,
          steps_count: agentCount,
          agent_count: agentCount
        };
      });

      return Responder.success(res, enriched);
    }
  } catch (error) {
    console.error('[Workflow Controller] Error fetching workflows:', error);
    return Responder.error(res, 'Failed to fetch workflows.');
  }
};

// GET /api/workflow/:id - Get Workflow Details
const getWorkflowById = async (req, res) => {
  try {
    const { id } = req.params;

    const where = { id, is_deleted: false };
    if (req.user.role === 'USER') {
      where.user_id = req.user.id;
    } else if (req.user.role === 'ADMIN') {
      const orgFilter = [];
      if (req.user.org_id) {
        orgFilter.push({ org_id: req.user.org_id });
        orgFilter.push({ user: { org_id: req.user.org_id } });
      }
      orgFilter.push({ user_id: req.user.id });
      where.OR = orgFilter;
    }

    const workflow = await prisma.workflow.findFirst({
      where,
      include: {
        user: { select: { id: true, email: true, role: true } }
      }
    });
    if (!workflow) {
      return Responder.notFound(res, 'Workflow not found or access denied.');
    }

    const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
    const agentCount = nodes.filter(n => n.type === 'agent' || n.type === 'AGENT').length;

    return Responder.success(res, {
      ...workflow,
      steps_count: agentCount,
      agent_count: agentCount
    });
  } catch (error) {
    console.error('[Workflow Controller] Error fetching workflow by ID:', error);
    return Responder.error(res, 'Failed to fetch workflow details.');
  }
};

// PUT /api/workflow/:id - Update Workflow (SUPERADMIN only)
const updateWorkflow = async (req, res) => {
  try {
    if (req.user?.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only Superadmin is authorized to modify workflows.');
    }

    const { id } = req.params;
    const { name, description, nodes, edges, definition, status } = req.body;

    const where = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      where.org_id = req.user.org_id;
    }

    const existing = await prisma.workflow.findFirst({ where });
    if (!existing) {
      return Responder.notFound(res, 'Workflow not found or access denied.');
    }

    // Name uniqueness check if changed
    if (name && name.trim().toLowerCase() !== existing.name.toLowerCase()) {
      const nameCheck = await prisma.workflow.findFirst({
        where: {
          name: { equals: name.trim(), mode: 'insensitive' },
          is_deleted: false,
          org_id: existing.org_id,
          NOT: { id: existing.id }
        }
      });
      if (nameCheck) {
        return Responder.badRequest(res, 'Another workflow with this name already exists.');
      }
    }

    const updatedNodes = nodes !== undefined ? (Array.isArray(nodes) ? nodes : []) : (existing.nodes || []);
    const rawEdges = edges !== undefined ? (Array.isArray(edges) ? edges : []) : (existing.edges || []);
    const updatedEdges = sanitizeWorkflowEdges(updatedNodes, rawEdges);
    const targetStatus = status || existing.status;

    if (targetStatus === 'ACTIVE') {
      const validation = validateWorkflowStructure(updatedNodes, updatedEdges);
      if (!validation.isValid) {
        return Responder.badRequest(res, `Workflow validation failed: ${validation.errors.join(' ')}`);
      }
    }

    const workflow = await prisma.workflow.update({
      where: { id },
      data: {
        name: name !== undefined ? name.trim() : existing.name,
        description: description !== undefined ? (description ? description.trim() : null) : existing.description,
        nodes: updatedNodes,
        edges: updatedEdges,
        definition: definition !== undefined ? definition : existing.definition,
        status: targetStatus
      }
    });

    return Responder.success(res, workflow);
  } catch (error) {
    console.error('[Workflow Controller] Error updating workflow:', error);
    return Responder.error(res, 'Failed to update workflow.');
  }
};

// POST /api/workflow/:id/duplicate - Duplicate Workflow (SUPERADMIN only)
const duplicateWorkflow = async (req, res) => {
  try {
    if (req.user?.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only Superadmin is authorized to duplicate workflows.');
    }

    const { id } = req.params;

    const where = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      where.org_id = req.user.org_id;
    }

    const original = await prisma.workflow.findFirst({ where });
    if (!original) {
      return Responder.notFound(res, 'Original workflow not found or access denied.');
    }

    let duplicateName = `${original.name} Copy`;
    let count = 1;
    while (true) {
      const exists = await prisma.workflow.findFirst({
        where: {
          name: { equals: duplicateName, mode: 'insensitive' },
          is_deleted: false,
          org_id: original.org_id
        }
      });
      if (!exists) break;
      count += 1;
      duplicateName = `${original.name} Copy ${count}`;
    }

    const duplicate = await prisma.workflow.create({
      data: {
        org_id: original.org_id,
        user_id: req.user.id,
        name: duplicateName,
        description: original.description ? `Copy of ${original.description}` : `Copy of ${original.name}`,
        status: 'DRAFT',
        nodes: JSON.parse(JSON.stringify(original.nodes || [])),
        edges: JSON.parse(JSON.stringify(original.edges || [])),
        definition: original.definition ? JSON.parse(JSON.stringify(original.definition)) : null
      }
    });

    return Responder.created(res, duplicate);
  } catch (error) {
    console.error('[Workflow Controller] Error duplicating workflow:', error);
    return Responder.error(res, 'Failed to duplicate workflow.');
  }
};

// DELETE /api/workflow/:id - Delete / Archive Workflow safely (SUPERADMIN only)
const deleteWorkflow = async (req, res) => {
  try {
    if (req.user?.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only Superadmin is authorized to delete workflows.');
    }

    const { id } = req.params;

    const where = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      where.org_id = req.user.org_id;
    }

    const workflow = await prisma.workflow.findFirst({ where });
    if (!workflow) {
      return Responder.notFound(res, 'Workflow not found or access denied.');
    }

    // Safety Check: Check if workflow is referenced by active running campaigns
    const activeCampaignsCount = await prisma.campaign.count({
      where: {
        workflow_id: id,
        is_deleted: false,
        status: { in: ['Running', 'PAUSED'] }
      }
    });

    if (activeCampaignsCount > 0) {
      return Responder.badRequest(res, `Cannot delete workflow because it is referenced by ${activeCampaignsCount} active/paused campaign(s). Please archive or remove it from those campaigns first.`);
    }

    // Perform soft-delete
    await prisma.workflow.update({
      where: { id },
      data: { is_deleted: true, status: 'INACTIVE' }
    });

    return Responder.success(res, { message: 'Workflow successfully deleted.' });
  } catch (error) {
    console.error('[Workflow Controller] Error deleting workflow:', error);
    return Responder.error(res, 'Failed to delete workflow.');
  }
};

// POST /api/workflow/validate - Validate Workflow structure payload
const validateWorkflow = async (req, res) => {
  try {
    const { nodes, edges } = req.body;
    const initialNodes = nodes || [];
    const cleanEdges = sanitizeWorkflowEdges(initialNodes, edges || []);
    const result = validateWorkflowStructure(initialNodes, cleanEdges);
    return Responder.success(res, result);
  } catch (error) {
    console.error('[Workflow Controller] Error validating workflow:', error);
    return Responder.error(res, 'Validation error.');
  }
};

// PATCH /api/workflow/:id/status - Update Workflow status (DRAFT, ACTIVE, INACTIVE) (SUPERADMIN only)
const updateWorkflowStatus = async (req, res) => {
  try {
    if (req.user?.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only Superadmin is authorized to change workflow status.');
    }

    const { id } = req.params;
    const { status } = req.body;

    if (!['DRAFT', 'ACTIVE', 'INACTIVE'].includes(status)) {
      return Responder.badRequest(res, 'Invalid status. Must be DRAFT, ACTIVE, or INACTIVE.');
    }

    const where = { id, is_deleted: false };
    if (req.user.role !== 'SUPERADMIN' && req.user.org_id) {
      where.org_id = req.user.org_id;
    }

    const workflow = await prisma.workflow.findFirst({ where });
    if (!workflow) {
      return Responder.notFound(res, 'Workflow not found or access denied.');
    }

    if (status === 'ACTIVE') {
      const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
      const edges = sanitizeWorkflowEdges(nodes, Array.isArray(workflow.edges) ? workflow.edges : []);
      const validation = validateWorkflowStructure(nodes, edges);
      if (!validation.isValid) {
        return Responder.badRequest(res, `Cannot activate workflow: ${validation.errors.join(' ')}`);
      }
    }

    const updated = await prisma.workflow.update({
      where: { id },
      data: { status }
    });

    return Responder.success(res, updated);
  } catch (error) {
    console.error('[Workflow Controller] Error updating workflow status:', error);
    return Responder.error(res, 'Failed to update workflow status.');
  }
};

// PATCH /api/workflow/:id/assign - Assign Workflow to an Admin / Org (SUPERADMIN only)
const assignWorkflow = async (req, res) => {
  try {
    if (req.user?.role !== 'SUPERADMIN') {
      return Responder.forbidden(res, 'Only Superadmin is authorized to assign workflows.');
    }

    const { id } = req.params;
    const { user_id, org_id } = req.body;

    const existing = await prisma.workflow.findFirst({
      where: { id, is_deleted: false }
    });

    if (!existing) {
      return Responder.notFound(res, 'Workflow not found.');
    }

    let targetUserId = null;
    let targetOrgId = null;

    if (user_id) {
      const targetUser = await prisma.user.findUnique({
        where: { id: user_id },
        select: { id: true, email: true, org_id: true }
      });
      if (!targetUser) {
        return Responder.badRequest(res, 'Target user/admin not found.');
      }
      targetUserId = targetUser.id;
      targetOrgId = targetUser.org_id || org_id || null;
    } else if (org_id) {
      targetOrgId = org_id;
    }

    const updatedWorkflow = await prisma.workflow.update({
      where: { id },
      data: {
        user_id: targetUserId,
        org_id: targetOrgId
      },
      include: {
        user: { select: { id: true, email: true, role: true } }
      }
    });

    return Responder.success(res, {
      message: targetUserId ? `Workflow assigned to ${updatedWorkflow.user?.email || 'admin'}.` : 'Workflow unassigned / made global.',
      workflow: updatedWorkflow
    });
  } catch (error) {
    console.error('[Workflow Controller] Error assigning workflow:', error);
    return Responder.error(res, 'Failed to assign workflow.');
  }
};

module.exports = {
  createWorkflow,
  getWorkflows,
  getWorkflowById,
  updateWorkflow,
  duplicateWorkflow,
  deleteWorkflow,
  validateWorkflow,
  updateWorkflowStatus,
  assignWorkflow
};
