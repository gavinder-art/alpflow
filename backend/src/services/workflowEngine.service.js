const prisma = require('../config/prisma');
const { callQueue } = require('../queues/_queue');
const { CAMPAIGN_STATUS, CALL_STATUS } = require('../config/constants');
const { checkAndUpdateCampaignStatus } = require('../utils/campaignHelper');
const { parseISTDate, setISTTime } = require('../utils/dateHelper');
const { isWithinCallingWindow, adjustToCallingWindow, getNextCallingWindowStart } = require('../utils/callingWindow');

function getIntervalInSeconds(value, type = 'MINUTES') {
  const numValue = Number(value) || 0;
  switch (String(type).toUpperCase()) {
    case 'SEC':
    case 'SECOND':
    case 'SECONDS':
      return numValue;
    case 'MIN':
    case 'MINUTE':
    case 'MINUTES':
      return numValue * 60;
    case 'HOUR':
    case 'HOURS':
      return numValue * 3600;
    case 'DAY':
    case 'DAYS':
    default:
      return numValue * 86400;
  }
}

/**
 * Format date values safely for call payloads
 */
function formatDueDate(dateVal) {
  if (!dateVal) return '';
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    return d.toISOString().split('T')[0];
  } catch (e) {
    return String(dateVal);
  }
}

/**
 * Extract callback date/time from contact context or call history entities.
 * Supports standard and custom column variations.
 */
function extractCallbackDateTime(contact, callHistory) {
  const sources = [
    contact?.additional_context,
    callHistory?.extracted_entities,
    contact
  ];

  const preferredKeys = [
    'callback_date',
    'callback_date_&_time',
    'callback_date_time',
    'callback_datetime',
    'callback_time',
    'callback date time',
    'Callback Date Time',
    'callback date',
    'Callback Date',
    'callback'
  ];

  const isValidValue = (v) => {
    if (v === undefined || v === null || v === '') return false;
    if (typeof v === 'string') {
      const lower = v.trim().toLowerCase();
      if (['not specified', 'time_not_specified', 'day_not_specified', 'none', 'null', 'n/a', 'undefined'].includes(lower)) {
        return false;
      }
    }
    return true;
  };

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const key of preferredKeys) {
      if (isValidValue(src[key])) {
        return src[key];
      }
    }
  }

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      if (/callback/i.test(k) && isValidValue(v)) {
        return v;
      }
    }
  }

  return null;
}

/**
 * Calculate dynamic target date for scheduled wait / delay nodes
 */
function calculateDynamicTargetDate(data, contactContext = {}) {
  const delayMode = data?.delayMode || 'FIXED';

  if (delayMode === 'DYNAMIC_DATE') {
    const varKey = data?.dateVariableKey || 'appointment_date';
    const rawVal = contactContext?.[varKey];

    if (rawVal) {
      try {
        let dateObj = parseISTDate(rawVal);

        if (dateObj && !isNaN(dateObj.getTime())) {
          const offsetDays = Number(data.offsetDays) || 0;
          if (offsetDays !== 0) {
            dateObj = new Date(dateObj.getTime() + offsetDays * 86400 * 1000);
          }

          if (data.executionTime && typeof data.executionTime === 'string') {
            const timeParts = data.executionTime.split(':');
            if (timeParts.length >= 2) {
              const hours = parseInt(timeParts[0], 10);
              const mins = parseInt(timeParts[1], 10);
              if (!isNaN(hours) && !isNaN(mins)) {
                dateObj = setISTTime(dateObj, hours, mins);
              }
            }
          }

          const adjustedDate = adjustToCallingWindow(dateObj);
          console.log(`[WorkflowEngine] Dynamic IST date calculated for key "${varKey}": parsed "${rawVal}" -> target date ${dateObj.toISOString()} -> calling window adjusted ${adjustedDate.toISOString()} (offset: ${offsetDays}d)`);
          return adjustedDate;
        }
      } catch (e) {
        console.warn(`[WorkflowEngine] Failed to parse dynamic date variable "${rawVal}":`, e.message);
      }
    }

    console.log(`[WorkflowEngine] Dynamic date variable key "${varKey}" missing or unparseable. Falling back to default fallback delay.`);
    const fallbackVal = data?.fallbackDelay?.value || 1;
    const fallbackType = data?.fallbackDelay?.type || 'HOURS';
    const rawFallbackDate = new Date(Date.now() + getIntervalInSeconds(fallbackVal, fallbackType) * 1000);
    return adjustToCallingWindow(rawFallbackDate);
  }

  const fixedVal = data?.fixedDelay?.value || 1;
  const fixedType = data?.fixedDelay?.type || 'DAYS';
  const rawFixedDate = new Date(Date.now() + getIntervalInSeconds(fixedVal, fixedType) * 1000);
  return adjustToCallingWindow(rawFixedDate);
}

/**
 * Build dynamic call payload for an agent step in a workflow
 */
function buildWorkflowCallPayload(contact, agent, customPayload = {}) {
  let cleaned = String(contact.number).replace(/[\s-()]/g, '');
  if (cleaned.length === 11 && cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }
  let formattedMobile = cleaned;
  if (!cleaned.startsWith('+')) {
    if (cleaned.length === 10) {
      formattedMobile = `+91${cleaned}`;
    } else {
      formattedMobile = `+${cleaned}`;
    }
  }

  const workflowId = agent?.id || undefined;
  const payload = {
    workflow_id: workflowId,
    ...customPayload
  };

  const ctx = contact.additional_context || {};
  const agentParams = agent?.parameters || [];

  if (Array.isArray(agentParams) && agentParams.length > 0) {
    agentParams.forEach(p => {
      if (p.db_field === 'name') {
        payload[p.key] = contact.name;
      } else if (p.db_field === 'number') {
        payload[p.key] = formattedMobile;
      } else {
        let val = ctx[p.key] !== undefined ? ctx[p.key] : (p.db_field ? ctx[p.db_field] : undefined);
        if (p.key && p.key.includes('date') && val) {
          val = formatDueDate(val);
        }
        payload[p.key] = val !== undefined && val !== null ? val : '';
      }
    });
  } else {
    payload.customer_name = contact.name;
    payload.mobile_number = formattedMobile;
    if (ctx && typeof ctx === 'object') {
      Object.keys(ctx).forEach(key => {
        let val = ctx[key];
        if (val !== undefined && val !== null && val !== '') {
          if (key.includes('date')) {
            val = formatDueDate(val);
          }
          payload[key] = val;
        }
      });
    }
  }

  return payload;
}

const POSITIVE_VALS = new Set(['true', 'yes', 'y', '1', 'booked', 'confirmed', 'interested']);
const NEGATIVE_VALS = new Set(['false', 'no', 'n', '0', 'not_booked', 'cancelled', 'uninterested', 'not_interested']);

function isTruthyVal(val) {
  if (val === true) return true;
  if (val === false || val === null || val === undefined) return false;
  const s = String(val).toLowerCase().trim();
  return POSITIVE_VALS.has(s);
}

function isFalsyVal(val) {
  if (val === false) return true;
  if (val === true || val === null || val === undefined) return false;
  const s = String(val).toLowerCase().trim();
  return NEGATIVE_VALS.has(s);
}

/**
 * Evaluates a single condition rule against call history & contact data
 */
function evaluateSingleCondition(rule, callHistory, contactContext) {
  if (!rule) return false;

  // Resolve actual field key (if field === 'custom', use rule.customField)
  let targetField = rule.field;
  if ((targetField === 'custom' || !targetField) && rule.customField) {
    targetField = String(rule.customField).trim();
  }
  if (!targetField) return false;

  const { operator, value } = rule;

  // Resolve target value from callHistory or contactContext
  let targetVal = undefined;

  // Standard fields
  if (targetField === 'meaningful_conversation') {
    targetVal = callHistory?.meaningful_conversation;
  } else if (targetField === 'status' || targetField === 'call_status') {
    targetVal = callHistory?.status;
  } else if (targetField === 'duration') {
    targetVal = callHistory?.duration;
  } else if (targetField === 'appointment_booked') {
    targetVal = contactContext?.appointment_booked ?? callHistory?.extracted_entities?.appointment_booked;
    if (targetVal === undefined && callHistory?.extracted_entities) {
      const ent = callHistory.extracted_entities;
      if (ent.appointment_booked !== undefined) targetVal = ent.appointment_booked;
      else if (ent.appointment_status !== undefined) targetVal = ent.appointment_status;
      else if (ent.is_appointment_booked !== undefined) targetVal = ent.is_appointment_booked;
      else if (ent.appointment !== undefined) targetVal = ent.appointment;
    }
  } else if (targetField === 'interested') {
    targetVal = callHistory?.extracted_entities?.interested ?? contactContext?.interested;
    if (targetVal === undefined && callHistory?.extracted_entities) {
      const ent = callHistory.extracted_entities;
      if (ent.interested !== undefined) targetVal = ent.interested;
      else if (ent.is_interested !== undefined) targetVal = ent.is_interested;
    }
  } else {
    // Look up in extracted_entities or contact additional_context
    targetVal = callHistory?.extracted_entities?.[targetField] !== undefined
      ? callHistory.extracted_entities[targetField]
      : contactContext?.[targetField];

    // Case-insensitive key fallback if direct lookup returned undefined
    if (targetVal === undefined && callHistory?.extracted_entities) {
      const ent = callHistory.extracted_entities;
      const lowerKey = targetField.toLowerCase().trim();
      for (const k of Object.keys(ent)) {
        if (k.toLowerCase().trim() === lowerKey) {
          targetVal = ent[k];
          break;
        }
      }
    }
    if (targetVal === undefined && contactContext) {
      const lowerKey = targetField.toLowerCase().trim();
      for (const k of Object.keys(contactContext)) {
        if (k.toLowerCase().trim() === lowerKey) {
          targetVal = contactContext[k];
          break;
        }
      }
    }
  }

  if (targetVal === undefined || targetVal === null) {
    if (operator === 'is_empty' || operator === 'is_null' || operator === 'is_false') return true;
    return false;
  }

  const op = (operator || 'equals').toLowerCase();

  switch (op) {
    case 'equals':
    case 'eq':
    case '==':
    case '===': {
      const targetStr = String(targetVal).toLowerCase().trim();
      const valStr = String(value).toLowerCase().trim();
      if (targetStr === valStr) return true;
      if (isTruthyVal(targetVal) && isTruthyVal(value)) return true;
      if (isFalsyVal(targetVal) && isFalsyVal(value)) return true;
      return false;
    }
    case 'not_equals':
    case 'neq':
    case '!=':
    case '!==': {
      const targetStr = String(targetVal).toLowerCase().trim();
      const valStr = String(value).toLowerCase().trim();
      if (targetStr === valStr) return false;
      if (isTruthyVal(targetVal) && isTruthyVal(value)) return false;
      if (isFalsyVal(targetVal) && isFalsyVal(value)) return false;
      return true;
    }
    case 'contains':
    case 'includes':
      return String(targetVal).toLowerCase().includes(String(value).toLowerCase());
    case 'is_true':
    case 'true':
      return isTruthyVal(targetVal);
    case 'is_false':
    case 'false':
      return isFalsyVal(targetVal);
    case 'greater_than':
    case 'gt':
    case '>':
      return Number(targetVal) > Number(value);
    case 'less_than':
    case 'lt':
    case '<':
      return Number(targetVal) < Number(value);
    case 'is_empty':
    case 'is_null':
      return targetVal === null || targetVal === undefined || targetVal === '';
    case 'is_not_empty':
      return targetVal !== null && targetVal !== undefined && targetVal !== '';
    default:
      return String(targetVal).toLowerCase() === String(value).toLowerCase();
  }
}

/**
 * Detect directed cycles (infinite loops) in workflow graphs
 */
function findGraphCycles(nodes, edges) {
  const adj = new Map();
  nodes.forEach(n => adj.set(n.id, []));
  edges.forEach(e => {
    if (adj.has(e.source)) {
      adj.get(e.source).push(e.target);
    }
  });

  const visited = new Set();
  const recStack = new Set();
  const cycles = [];

  function dfs(nodeId, path) {
    visited.add(nodeId);
    recStack.add(nodeId);
    path.push(nodeId);

    const neighbors = adj.get(nodeId) || [];
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        dfs(neighbor, path);
      } else if (recStack.has(neighbor)) {
        const cycleStartIndex = path.indexOf(neighbor);
        const cyclePath = path.slice(cycleStartIndex).concat(neighbor);
        cycles.push(cyclePath);
      }
    }

    recStack.delete(nodeId);
    path.pop();
  }

  for (const node of nodes) {
    if (!visited.has(node.id)) {
      dfs(node.id, []);
    }
  }

  return cycles;
}

/**
 * Get valid source handles for a node
 */
function getValidSourceHandlesForNode(node) {
  if (!node) return new Set();
  const type = (node.type || '').toLowerCase();
  const data = node.data || {};

  if (type === 'start') return new Set(['out']);
  if (type === 'end') return new Set();
  if (type === 'delay' || type === 'wait') return new Set(['out']);

  if (type === 'agent') {
    if (!data.branchingEnabled) {
      return new Set(['out']);
    }
    if (Array.isArray(data.conditions) && data.conditions.length > 0) {
      return new Set(data.conditions.map(c => c.id).filter(Boolean));
    }
    return new Set(['cond_default_interest', 'cond_default_followup', 'out_default', 'out_yes', 'out_no', 'out_interest']);
  }

  if (type === 'decision' || type === 'condition') {
    if (Array.isArray(data.conditions) && data.conditions.length > 0) {
      return new Set(data.conditions.map(c => c.id).filter(Boolean));
    }
    return new Set(['out_yes', 'out_no', 'out_default', 'out']);
  }

  return new Set(['out']);
}

/**
 * Filter out orphaned or ghost edges attached to inactive handles
 */
function sanitizeWorkflowEdges(nodes, edges) {
  if (!Array.isArray(edges) || !Array.isArray(nodes)) return [];
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  return edges.filter(edge => {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) return false;

    const validHandles = getValidSourceHandlesForNode(sourceNode);
    const handle = edge.sourceHandle || 'out';
    return validHandles.has(handle);
  });
}

/**
 * Validate visual workflow graph structure
 */
function validateWorkflowStructure(nodes, edges) {
  const errors = [];
  if (!Array.isArray(nodes) || nodes.length === 0) {
    errors.push('Workflow must contain at least one node.');
    return { isValid: false, errors };
  }

  const startNodes = nodes.filter(n => n.type === 'start' || n.type === 'START');
  if (startNodes.length === 0) {
    errors.push('Workflow must contain a Start node.');
  } else if (startNodes.length > 1) {
    errors.push('Workflow cannot contain multiple Start nodes.');
  }

  // Start node must have an outgoing connection
  startNodes.forEach(n => {
    const outgoing = edges.filter(e => e.source === n.id);
    if (outgoing.length === 0) {
      errors.push(`Start step "${n.data?.label || 'Start'}" has no outgoing connection.`);
    }
  });

  const endNodes = nodes.filter(n => n.type === 'end' || n.type === 'END');
  if (endNodes.length === 0) {
    errors.push('Workflow must contain at least one End node.');
  }

  // Check Decision / Condition nodes have conditions and connected outputs
  const decisionNodes = nodes.filter(n => n.type === 'decision' || n.type === 'DECISION' || n.type === 'condition' || n.type === 'CONDITION');
  decisionNodes.forEach(n => {
    const outgoingEdges = edges.filter(e => e.source === n.id);
    if (outgoingEdges.length === 0) {
      errors.push(`Decision node "${n.data?.label || n.id}" has no outgoing connections.`);
    }
  });

  // Agent nodes must have an outgoing connection
  nodes.filter(n => (n.type || '').toLowerCase() === 'agent').forEach(n => {
    const outgoing = edges.filter(e => e.source === n.id);
    if (outgoing.length === 0) {
      errors.push(`Agent step "${n.data?.label || n.id}" has no outgoing connection. Connect it to the next step or an End step.`);
    }
  });

  // Check for orphan non-start nodes
  const targetNodeIds = new Set(edges.map(e => e.target));
  nodes.forEach(n => {
    if (n.type !== 'start' && n.type !== 'START' && !targetNodeIds.has(n.id)) {
      errors.push(`Node "${n.data?.label || n.id}" is unreachable (no incoming connection).`);
    }
  });

  // Check for infinite loops (directed cycles)
  const cycles = findGraphCycles(nodes, edges);
  if (cycles.length > 0) {
    const nodeMap = new Map(nodes.map(n => [n.id, n.data?.label || n.id]));
    cycles.forEach(c => {
      const cycleNames = c.map(id => `"${nodeMap.get(id) || id}"`).join(' -> ');
      errors.push(`Infinite loop detected: ${cycleNames}. Circular connections cause continuous repeated calls and are not allowed.`);
    });
  }

  // Check for non-branching agent nodes having multiple outgoing edges
  nodes.forEach(n => {
    const t = (n.type || '').toLowerCase();
    const isBranching = Boolean(n.data?.branchingEnabled);
    if (t === 'agent' && !isBranching) {
      const outgoing = edges.filter(e => e.source === n.id);
      if (outgoing.length > 1) {
        errors.push(`Step "${n.data?.label || n.id}" has multiple outgoing connections (${outgoing.length}), but Decision Branching is OFF. Please enable Decision Branching or connect to only one next step.`);
      }
    }
  });

  // Check for ghost/invalid source handles on edges
  edges.forEach(e => {
    const sourceNode = nodes.find(n => n.id === e.source);
    if (sourceNode) {
      const validHandles = getValidSourceHandlesForNode(sourceNode);
      const handle = e.sourceHandle || 'out';
      if (!validHandles.has(handle)) {
        errors.push(`Edge from "${sourceNode.data?.label || sourceNode.id}" uses obsolete/inactive handle "${handle}".`);
      }
    }
  });

  // Check that every non-end step leads to an End node
  const endNodeIds = new Set(endNodes.map(n => n.id));
  if (endNodeIds.size > 0) {
    nodes.forEach(n => {
      const t = (n.type || '').toLowerCase();
      if (t !== 'end' && t !== 'END') {
        const queue = [n.id];
        const visitedNodes = new Set();
        let reachesEnd = false;
        while (queue.length > 0) {
          const curr = queue.shift();
          if (endNodeIds.has(curr)) {
            reachesEnd = true;
            break;
          }
          visitedNodes.add(curr);
          for (const e of edges) {
            if (e.source === curr && !visitedNodes.has(e.target)) {
              queue.push(e.target);
            }
          }
        }
        if (!reachesEnd) {
          errors.push(`Step "${n.data?.label || n.id}" does not lead to an End step.`);
        }
      }
    });
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Find entry Agent node from a workflow definition
 */
function findEntryAgentNode(workflow) {
  if (!workflow) return null;
  const nodes = workflow.nodes || [];
  const edges = workflow.edges || [];

  const startNode = nodes.find(n => n.type === 'start' || n.type === 'START');
  if (!startNode) return null;

  // Find edge leaving start node
  const edgeFromStart = edges.find(e => e.source === startNode.id);
  if (!edgeFromStart) return null;

  const nextNode = nodes.find(n => n.id === edgeFromStart.target);
  if (!nextNode) return null;

  if (nextNode.type === 'agent' || nextNode.type === 'AGENT') {
    return nextNode;
  }

  return nextNode;
}

/**
 * Initialize contact workflow state when contact is added to a workflow campaign
 */
async function initializeContactWorkflow(contact, campaign, workflow) {
  try {
    const entryNode = findEntryAgentNode(workflow);
    if (!entryNode) {
      console.error(`[WorkflowEngine] Cannot initialize contact ${contact.id}: No valid entry node in workflow ${workflow.id}`);
      return null;
    }

    const agentId = entryNode.data?.agent_id || campaign.agent_id;

    const initialHistory = [{
      stepId: entryNode.id,
      stepName: entryNode.data?.label || 'Entry Step',
      agentId: agentId,
      status: 'INITIATED',
      timestamp: new Date().toISOString()
    }];

    const state = await prisma.contactWorkflowState.upsert({
      where: { contact_id: contact.id },
      create: {
        org_id: contact.org_id,
        campaign_id: campaign.id,
        contact_id: contact.id,
        workflow_id: workflow.id,
        current_step_id: entryNode.id,
        current_agent_id: agentId,
        status: 'IN_PROGRESS',
        attempt_count: 0,
        step_attempts: 0,
        execution_history: initialHistory
      },
      update: {
        workflow_id: workflow.id,
        current_step_id: entryNode.id,
        current_agent_id: agentId,
        status: 'IN_PROGRESS',
        step_attempts: 0,
        next_attempt_at: null,
        execution_history: initialHistory
      }
    });

    return { state, entryNode, agentId };
  } catch (error) {
    console.error(`[WorkflowEngine] Failed to initialize workflow state for contact ${contact.id}:`, error.message);
    return null;
  }
}

/**
 * Dispatch call trigger job for current workflow step
 */
async function triggerWorkflowStepCall(contact, campaign, agentId, workflowState) {
  try {
    const agent = await prisma.callAgent.findUnique({
      where: { id: agentId },
      include: { user: true }
    });

    if (!agent) {
      console.error(`[WorkflowEngine] Call Agent ${agentId} not found for contact ${contact.id}`);
      if (workflowState?.id) {
        await prisma.contactWorkflowState.update({
          where: { id: workflowState.id },
          data: {
            status: 'FAILED',
            final_outcome: 'Configuration Error: Call Agent not found',
            next_attempt_at: null
          }
        });
      }
      return;
    }

    const apiKey = agent.user?.proxy_api_key || campaign.user?.proxy_api_key || undefined;
    const workflowId = agent.id || undefined;
    const callApi = process.env.AGENT_CALL_API_URL;

    const payload = buildWorkflowCallPayload(contact, agent, {
      workflow_execution_id: workflowState?.id
    });

    // Enforce Calling Window (09:00 AM to 08:00 PM IST)
    if (!isWithinCallingWindow()) {
      const nextWindow = getNextCallingWindowStart();
      console.log(`[WorkflowEngine] Current time is outside calling window. Deferring workflow call for contact ${contact.id} to next window: ${nextWindow.toISOString()}`);

      if (workflowState?.id) {
        await prisma.contactWorkflowState.update({
          where: { id: workflowState.id },
          data: {
            next_attempt_at: nextWindow,
            status: 'IN_PROGRESS'
          }
        });
      }
      await prisma.contact.update({
        where: { id: contact.id },
        data: {
          status: 'SCHEDULED'
        }
      });
      return;
    }

    const jobId = `wf_${workflowState?.id || contact.id}_step_${workflowState?.current_step_id || 'root'}_att_${workflowState?.attempt_count || 0}_stepatt_${workflowState?.step_attempts || 0}`;
    await callQueue.add('trigger-call', {
      contact_id: contact.id,
      call_id: contact.id,
      contact_number: String(contact.number),
      campaign_id: campaign.id,
      org_id: contact.org_id,
      campaign_agent_id: agent.id,
      apiKey,
      callApi,
      payload,
      workflowId
    }, { jobId });

    console.log(`[WorkflowEngine] Queued call for contact ${contact.id} using Agent ${agent.agent_name} (Step: ${workflowState?.current_step_id}, JobId: ${jobId})`);
  } catch (error) {
    console.error(`[WorkflowEngine] Error dispatching call step for contact ${contact.id}:`, error.message);
  }
}

/**
 * Main evaluation entry point called after a call completes via webhook
 */
async function processCallResult(contactId, callHistory) {
  try {
    const contact = await prisma.contact.findUnique({
      where: { id: contactId },
      include: {
        campaign: {
          include: {
            workflow: true,
            user: true
          }
        },
        workflowState: true
      }
    });

    if (!contact || !contact.campaign || !contact.campaign.workflow_enabled || !contact.campaign.workflow) {
      // Non-workflow campaign - bypass gracefully
      return;
    }

    const campaign = contact.campaign;
    const workflow = campaign.workflow;
    const state = contact.workflowState;

    if (!state || state.status === 'COMPLETED' || state.status === 'SUCCESS' || state.status === 'FAILED') {
      return;
    }

    // Verify that the completed call belongs to the active workflow step agent.
    // If a rogue, duplicate, or out-of-order call from a different agent arrives, ignore it
    // so it does not falsely trigger step retries or terminate the workflow with BUSY/FAILED.
    if (callHistory?.agent_id && state.current_agent_id && callHistory.agent_id !== state.current_agent_id) {
      console.warn(`[WorkflowEngine] Ignoring webhook for contact ${contact.id}: call agent ${callHistory.agent_id} does not match active step agent ${state.current_agent_id}.`);
      return;
    }

    // Idempotency guard: prevent duplicate webhook deliveries for the exact same call from double-incrementing attempts
    const callIdentifier = callHistory.id || callHistory.call_id;
    const historyList = Array.isArray(state.execution_history) ? state.execution_history : [];
    if (callIdentifier && historyList.some(h => (h.callHistoryId && h.callHistoryId === callIdentifier) || (h.callId && h.callId === callIdentifier))) {
      console.log(`[WorkflowEngine] Webhook for call ${callIdentifier} has already been processed for contact ${contact.id}. Skipping duplicate.`);
      return;
    }

    // Merge post-call extracted entities into contact.additional_context
    if (callHistory?.extracted_entities && typeof callHistory.extracted_entities === 'object') {
      const existingContext = (contact.additional_context && typeof contact.additional_context === 'object')
        ? contact.additional_context
        : {};
      
      const rawEntities = { ...callHistory.extracted_entities };
      const excludeKeys = [
        'customer_name', 'customer_mobile', 'contact_id', 'app_call_id',
        'campaign_id', 'tenant_id', 'user_turns', 'last_synced_at', 'last_sync_at',
        'org_id', 'workflow_id', 'agent_id', 'userId', 'user_id', 'provider_call_id',
        'is_test_call', 'is_direct_call'
      ];
      excludeKeys.forEach(k => delete rawEntities[k]);

      const updatedContext = { ...existingContext, ...rawEntities };

      await prisma.contact.update({
        where: { id: contact.id },
        data: { additional_context: updatedContext }
      });

      contact.additional_context = updatedContext;
    }

    const currentHistory = Array.isArray(state.execution_history) ? state.execution_history : [];
    const stepVisits = currentHistory.filter(h => h.stepId === state.current_step_id).length;
    if (currentHistory.length > 20 || stepVisits >= 3) {
      console.error(`[WorkflowEngine] Infinite loop guard triggered for contact ${contact.id} (transitions: ${currentHistory.length}, step visits: ${stepVisits}). Terminating.`);
      await prisma.contactWorkflowState.update({
        where: { id: state.id },
        data: {
          status: 'FAILED',
          final_outcome: 'Infinite Loop Guard Triggered',
          next_attempt_at: null
        }
      });
      return;
    }

    const nodes = workflow.nodes || [];
    const edges = workflow.edges || [];
    const currentStepId = state.current_step_id;

    const currentNode = nodes.find(n => n.id === currentStepId);
    if (!currentNode) {
      console.error(`[WorkflowEngine] Current step node ${currentStepId} not found in workflow ${workflow.id}`);
      return;
    }

    const isConnected = callHistory.status === CALL_STATUS.CONNECTED;
    const retryConfig = currentNode.data?.retryConfig || {};
    const retryEnabled = retryConfig.retry_enabled ?? true;
    const maxRetries = Number(retryConfig.retry_max) ?? 0;
    const retryDelay = retryConfig.retry_delay || { value: 30, type: 'MINUTES' };
    const currentRetriesDone = state.step_attempts || 0;

    // Evaluate step retry criteria
    let needsRetry = false;
    let retryReason = null;
    let isMeaningfulNo = false;

    if (!isConnected) {
      needsRetry = true;
      retryReason = callHistory.status;
    } else {
      const retryConditions = retryConfig.retry_conditions || [];
      const isMeaningfulFalse = callHistory.meaningful_conversation === false ||
        callHistory.extracted_entities?.meaningful_conversation === false ||
        callHistory.extracted_entities?.meaningful_conversation === 'false' ||
        contact.additional_context?.meaningful_conversation === false ||
        contact.additional_context?.meaningful_conversation === 'false';

      if (retryConditions.includes('MEANINGFUL_NO') && isMeaningfulFalse) {
        needsRetry = true;
        isMeaningfulNo = true;
        retryReason = 'MEANINGFUL_NO';
      }
      if (retryConditions.includes('OUTCOME_NOT_ACHIEVED')) {
        const goalKey = currentNode.data?.goal_key || 'appointment_booked';
        const goalAchieved = callHistory.extracted_entities?.[goalKey] === true || contact.additional_context?.[goalKey] === true;
        if (!goalAchieved) {
          needsRetry = true;
          retryReason = retryReason || 'OUTCOME_NOT_ACHIEVED';
        }
      }
    }

    let nextNode = null;
    let branchLabel = null;

    if (needsRetry) {
      // maxRetries defines additional retry attempts after the initial main call
      // e.g. retry_max = 1 -> 1 main attempt + 1 retry (2 total calls)
      // e.g. retry_max = 2 -> 1 main attempt + 2 retries (3 total calls)
      if (retryEnabled && currentRetriesDone < maxRetries) {
        let nextAttemptAt;
        let scheduleReason = retryReason || callHistory.status;

        // Check for Scenario A vs Scenario B when isMeaningfulNo is true
        if (isMeaningfulNo) {
          const rawCallback = extractCallbackDateTime(contact, callHistory);
          const parsedCallback = rawCallback ? parseISTDate(rawCallback) : null;

          if (parsedCallback && !isNaN(parsedCallback.getTime())) {
            // Scenario B: when meaningful conversation is false and callback datetime is captured
            // then the callback should be done as per the callback date time column
            const targetDate = parsedCallback.getTime() <= Date.now() ? new Date() : parsedCallback;
            nextAttemptAt = adjustToCallingWindow(targetDate);
            scheduleReason = 'MEANINGFUL_NO_CALLBACK_CAPTURED';
            console.log(`[WorkflowEngine] [Scenario B] MEANINGFUL_NO with callback date captured for contact ${contact.id} (${rawCallback}). Scheduled callback at ${nextAttemptAt.toISOString()}`);
          } else {
            // Scenario A: when meaningful conversation is false and callback datetime is not captured
            // then the callback should be done as per retry_delay
            const delaySeconds = getIntervalInSeconds(retryDelay.value, retryDelay.type);
            nextAttemptAt = adjustToCallingWindow(new Date(Date.now() + delaySeconds * 1000));
            scheduleReason = 'MEANINGFUL_NO';
            console.log(`[WorkflowEngine] [Scenario A] MEANINGFUL_NO without callback date for contact ${contact.id}. Scheduled retry in ${delaySeconds}s at ${nextAttemptAt.toISOString()}`);
          }
        } else {
          // Standard retry (e.g. not connected, outcome not achieved)
          const delaySeconds = getIntervalInSeconds(retryDelay.value, retryDelay.type);
          nextAttemptAt = adjustToCallingWindow(new Date(Date.now() + delaySeconds * 1000));
        }

        const newRetryAttempt = currentRetriesDone + 1;

        console.log(`[WorkflowEngine] Contact ${contact.id} step failed/retry. Scheduling step retry (${newRetryAttempt}/${maxRetries} additional) at ${nextAttemptAt.toISOString()}`);

        const historyEntry = {
          callHistoryId: callHistory.id,
          callId: callHistory.call_id,
          stepId: currentStepId,
          agentId: state.current_agent_id,
          status: 'RETRY_SCHEDULED',
          attempt: (state.attempt_count || 0) + 1,
          stepRetry: newRetryAttempt,
          maxRetries: maxRetries,
          reason: scheduleReason,
          timestamp: new Date().toISOString()
        };

        await prisma.$transaction([
          prisma.contactWorkflowState.update({
            where: { id: state.id },
            data: {
              status: 'IN_PROGRESS',
              step_attempts: newRetryAttempt,
              attempt_count: { increment: 1 },
              next_attempt_at: nextAttemptAt,
              execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
            }
          }),
          prisma.contact.update({
            where: { id: contact.id },
            data: {
              status: 'SCHEDULED',
              is_called: false,
              next_attempt_at: nextAttemptAt
            }
          })
        ]);
        return;
      }

      // Step retries disabled or max retries reached — check for fallback branch edge
      const fallbackEdge = edges.find(e => e.source === currentStepId && (
        e.label === 'Fallback' || e.data?.isFallback ||
        String(e.label || '').toLowerCase().includes('fallback') ||
        String(e.label || '').toLowerCase().includes('unreachable')
      ));

      if (fallbackEdge) {
        nextNode = nodes.find(n => n.id === fallbackEdge.target);
        branchLabel = fallbackEdge.label || 'Fallback Branch';
      }

      // Check if after_max_attempts specifies routing to next step
      if (!nextNode && retryConfig.after_max_attempts === 'NEXT_BRANCH') {
        const outgoingEdges = edges.filter(e => e.source === currentStepId);
        const linearEdge = outgoingEdges.find(e => e.sourceHandle === 'out' || !e.sourceHandle);
        if (linearEdge) {
          nextNode = nodes.find(n => n.id === linearEdge.target);
          branchLabel = linearEdge.label || 'Next (After Max Retries)';
        }
      }

      if (!nextNode) {
        // Stop workflow execution for failed call step when no fallback/next destination exists
        const failedReason = !isConnected
          ? (callHistory.status === 'BUSY' ? 'Customer Busy'
            : callHistory.status === 'NO_ANSWER' ? 'No Answer'
              : callHistory.status === 'FAILED_DND' ? 'DND / Number Blocked'
                : 'Call Unreachable / Not Connected')
          : (isMeaningfulNo ? 'Meaningful Conversation False' : 'Step Failed (Outcome Not Achieved)');

        const historyEntry = {
          stepId: currentStepId,
          agentId: state.current_agent_id,
          status: 'FAILED',
          finalOutcome: failedReason,
          timestamp: new Date().toISOString()
        };

        await prisma.contactWorkflowState.update({
          where: { id: state.id },
          data: {
            status: 'FAILED',
            final_outcome: failedReason,
            next_attempt_at: null,
            execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
          }
        });
        await checkAndUpdateCampaignStatus(campaign.id);
        return;
      }
    }

    if (!nextNode) {
      // Find outgoing edges from current step node
      const outgoingEdges = edges.filter(e => e.source === currentStepId);

      // 1. Direct Agent Node Decision Branching Evaluation
      if (currentNode.data?.branchingEnabled) {
        if (Array.isArray(currentNode.data?.conditions) && currentNode.data.conditions.length > 0) {
          const nonDefault = currentNode.data.conditions.filter(c => !c.isDefault);
          const defaultCond = currentNode.data.conditions.find(c => c.isDefault);
          let matched = null;
          for (const cond of nonDefault) {
            const rules = Array.isArray(cond.rules) && cond.rules.length > 0
              ? cond.rules
              : [{
                  field: cond.entityName || cond.field || cond.entity_name,
                  operator: cond.operator,
                  value: cond.value,
                  customField: cond.customField
                }];
            if (rules.length > 0 && rules.every(r => evaluateSingleCondition(r, callHistory, contact.additional_context))) {
              matched = cond;
              break;
            }
          }
          if (!matched && defaultCond) {
            matched = defaultCond;
          }
          if (matched) {
            const edge = outgoingEdges.find(e => 
              e.sourceHandle === matched.id || 
              (matched.name && e.label === matched.name) || 
              (matched.label && e.label === matched.label) ||
              (matched.isDefault && (e.sourceHandle === 'out_default' || String(e.label || '').toLowerCase().includes('default') || String(e.label || '').toLowerCase().includes('else')))
            ) || outgoingEdges[0];
            if (edge) {
              nextNode = nodes.find(n => n.id === edge.target);
              branchLabel = edge.label || matched.name || matched.label;
            }
          }
        } else {
          // Default condition branches: If Interest Confirmed, If Wants Follow-up, Default Branch
          const interestEdge = outgoingEdges.find(e => e.sourceHandle === 'out_interest' || e.sourceHandle === 'out_yes');
          const followupEdge = outgoingEdges.find(e => e.sourceHandle === 'out_followup');
          const defaultEdge = outgoingEdges.find(e => e.sourceHandle === 'out_default' || e.sourceHandle === 'out_no') || outgoingEdges[outgoingEdges.length - 1];

          const isInterested = evaluateSingleCondition({ field: 'interested', operator: 'equals', value: 'true' }, callHistory, contact.additional_context);
          const wantsFollowup = evaluateSingleCondition({ field: 'appointment_booked', operator: 'equals', value: 'yes' }, callHistory, contact.additional_context);

          if (isInterested && interestEdge) {
            nextNode = nodes.find(n => n.id === interestEdge.target);
            branchLabel = interestEdge.label || 'If Interest Confirmed';
          } else if (wantsFollowup && followupEdge) {
            nextNode = nodes.find(n => n.id === followupEdge.target);
            branchLabel = followupEdge.label || 'If Wants Follow-up';
          } else if (defaultEdge) {
            nextNode = nodes.find(n => n.id === defaultEdge.target);
            branchLabel = defaultEdge.label || 'Default Branch';
          } else if (Array.isArray(currentNode.data?.rules) && currentNode.data.rules.length > 0) {
            const rules = currentNode.data.rules;
            const allRulesMatched = rules.every(r => evaluateSingleCondition(r, callHistory, contact.additional_context));

            if (allRulesMatched) {
              const yesEdge = outgoingEdges.find(e => e.sourceHandle === 'out_yes' || String(e.label || '').toLowerCase().includes('yes') || String(e.label || '').toLowerCase().includes('match')) || outgoingEdges[0];
              if (yesEdge) {
                nextNode = nodes.find(n => n.id === yesEdge.target);
                branchLabel = yesEdge.label || 'Matched Branch (Yes)';
              }
            } else {
              const noEdge = outgoingEdges.find(e => e.sourceHandle === 'out_no' || String(e.label || '').toLowerCase().includes('no') || String(e.label || '').toLowerCase().includes('else')) || (outgoingEdges.length > 1 ? outgoingEdges[1] : outgoingEdges[0]);
              if (noEdge) {
                nextNode = nodes.find(n => n.id === noEdge.target);
                branchLabel = noEdge.label || 'Else Branch (No)';
              }
            }
          }
        }
      } else {
        // 2. Non-branching Step: Strictly follow the linear 'out' handle only!
        // Never evaluate or fall into orphaned/ghost edges with 'out_yes', 'out_no', 'cond_*'
        const linearEdge = outgoingEdges.find(e => e.sourceHandle === 'out' || !e.sourceHandle);
        if (linearEdge) {
          nextNode = nodes.find(n => n.id === linearEdge.target);
          branchLabel = linearEdge.label || 'Next';
        } else {
          console.warn(`[WorkflowEngine] Non-branching node ${currentNode.id} has no valid 'out' edge. Workflow will complete at this step.`);
        }
      }
    }

    // Traverse intermediate decision/condition node if nextNode is a condition node
    while (nextNode && (nextNode.type === 'decision' || nextNode.type === 'DECISION' || nextNode.type === 'condition' || nextNode.type === 'CONDITION')) {
      const decisionNode = nextNode;
      const outgoing = edges.filter(e => e.source === decisionNode.id);
      let matchedBranch = null;

      const rules = decisionNode.data?.rules || [];
      const nodeRulesExist = Array.isArray(rules) && rules.length > 0;
      const nodeRulesMatch = nodeRulesExist ? rules.every(r => evaluateSingleCondition(r, callHistory, contact.additional_context)) : true;

      for (const edge of outgoing) {
        const cond = edge.data?.condition || edge.condition;
        const edgeLabel = String(edge.label || edge.data?.label || '').toLowerCase();

        if (cond) {
          if (evaluateSingleCondition(cond, callHistory, contact.additional_context)) {
            matchedBranch = nodes.find(n => n.id === edge.target);
            branchLabel = edge.label || 'Condition Matched';
            break;
          }
        } else if (nodeRulesExist) {
          if (nodeRulesMatch) {
            if (edgeLabel.includes('yes') || edgeLabel.includes('true') || edgeLabel.includes('match') || outgoing.length === 1) {
              matchedBranch = nodes.find(n => n.id === edge.target);
              branchLabel = edge.label || 'Yes Branch';
              break;
            }
          } else {
            if (edgeLabel.includes('no') || edgeLabel.includes('false') || edgeLabel.includes('else') || edgeLabel.includes('fallback')) {
              matchedBranch = nodes.find(n => n.id === edge.target);
              branchLabel = edge.label || 'No Branch';
              break;
            }
          }
        }
      }

      if (!matchedBranch && outgoing.length > 0) {
        if (nodeRulesExist && !nodeRulesMatch) {
          const noEdge = outgoing.find(e => {
            const l = String(e.label || e.data?.label || '').toLowerCase();
            return l.includes('no') || l.includes('false') || l.includes('else');
          }) || (outgoing.length > 1 ? outgoing[1] : outgoing[0]);
          matchedBranch = nodes.find(n => n.id === noEdge.target);
          branchLabel = noEdge.label || 'No / Fallback Branch';
        } else {
          matchedBranch = nodes.find(n => n.id === outgoing[0].target);
          branchLabel = outgoing[0].label || 'Default Branch';
        }
      }

      nextNode = matchedBranch;
    }

    if (!nextNode || nextNode.type === 'end' || nextNode.type === 'END') {
      // Reached End Node — complete workflow
      const finalStatus = isConnected ? 'SUCCESS' : 'FAILED';
      const outcome = isConnected
        ? (nextNode?.data?.outcome || 'Workflow Completed Successfully')
        : (callHistory.status === 'BUSY' ? 'Customer Busy'
          : callHistory.status === 'NO_ANSWER' ? 'No Answer'
            : 'Call Unreachable / Not Connected');

      const historyEntry = {
        stepId: currentStepId,
        nextStepId: nextNode?.id || 'END',
        agentId: state.current_agent_id,
        status: finalStatus,
        branchLabel: branchLabel || 'End Path',
        finalOutcome: outcome,
        timestamp: new Date().toISOString()
      };

      await prisma.contactWorkflowState.update({
        where: { id: state.id },
        data: {
          status: finalStatus,
          final_outcome: outcome,
          next_attempt_at: null,
          execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
        }
      });

      console.log(`[WorkflowEngine] Contact ${contact.id} completed workflow ${workflow.name} with outcome: "${outcome}"`);
      await checkAndUpdateCampaignStatus(campaign.id);
      return;
    }

    if (nextNode.type === 'delay' || nextNode.type === 'DELAY' || nextNode.type === 'wait' || nextNode.type === 'WAIT') {
      const targetDate = calculateDynamicTargetDate(nextNode.data, contact.additional_context);
      const now = new Date();

      if (targetDate <= now) {
        console.log(`[WorkflowEngine] Delay target date ${targetDate.toISOString()} for contact ${contact.id} is in the past. Advancing immediately.`);

        // Find outgoing target node after the delay node
        const delayOutgoing = edges.find(e => e.source === nextNode.id);
        const targetAfterDelay = delayOutgoing ? nodes.find(n => n.id === delayOutgoing.target) : null;

        if (targetAfterDelay && (targetAfterDelay.type === 'agent' || targetAfterDelay.type === 'AGENT')) {
          const nextAgentId = targetAfterDelay.data?.agent_id;
          const historyEntry = {
            stepId: currentStepId,
            delayStepId: nextNode.id,
            nextStepId: targetAfterDelay.id,
            nextAgentId: nextAgentId,
            status: 'DELAY_ELAPSED_IMMEDIATE',
            timestamp: now.toISOString()
          };

          const updatedState = await prisma.contactWorkflowState.update({
            where: { id: state.id },
            data: {
              current_step_id: targetAfterDelay.id,
              current_agent_id: nextAgentId,
              step_attempts: 0,
              next_attempt_at: null,
              execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
            }
          });

          await triggerWorkflowStepCall(contact, campaign, nextAgentId, updatedState);
          return;
        } else if (!targetAfterDelay || targetAfterDelay.type === 'end' || targetAfterDelay.type === 'END') {
          // Complete workflow
          await prisma.contactWorkflowState.update({
            where: { id: state.id },
            data: {
              status: 'SUCCESS',
              final_outcome: 'Delay Elapsed - Workflow Completed',
              next_attempt_at: null
            }
          });
          return;
        }
      }

      // Schedule delay in the future
      console.log(`[WorkflowEngine] Scheduling delay for contact ${contact.id} at ${targetDate.toISOString()} (Delay Node: ${nextNode.id})`);

      const historyEntry = {
        stepId: currentStepId,
        delayStepId: nextNode.id,
        status: 'DELAY_SCHEDULED',
        scheduledFor: targetDate.toISOString(),
        delayMode: nextNode.data?.delayMode || 'FIXED',
        dateVariableKey: nextNode.data?.dateVariableKey || null,
        timestamp: now.toISOString()
      };

      await prisma.$transaction([
        prisma.contactWorkflowState.update({
          where: { id: state.id },
          data: {
            current_step_id: nextNode.id,
            next_attempt_at: targetDate,
            status: 'IN_PROGRESS',
            execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
          }
        }),
        prisma.contact.update({
          where: { id: contact.id },
          data: {
            status: 'SCHEDULED'
          }
        })
      ]);
      return;
    }

    if (nextNode.type === 'agent' || nextNode.type === 'AGENT') {
      // Transition to Next Agent Step
      const nextAgentId = nextNode.data?.agent_id;
      if (!nextAgentId) {
        console.error(`[WorkflowEngine] Target agent step ${nextNode.id} has no assigned agent_id`);
        await prisma.contactWorkflowState.update({
          where: { id: state.id },
          data: {
            status: 'FAILED',
            final_outcome: 'Configuration Error: Target step has no assigned agent',
            next_attempt_at: null
          }
        });
        return;
      }

      const scheduleTiming = nextNode.data?.scheduleTiming || 'IMMEDIATE';
      let targetScheduledDate = null;

      if (scheduleTiming === 'DYNAMIC_DATE' || scheduleTiming === 'FIXED') {
        const nodeDelayConfig = {
          delayMode: scheduleTiming,
          ...nextNode.data
        };
        targetScheduledDate = calculateDynamicTargetDate(nodeDelayConfig, contact.additional_context);
      }

      const now = new Date();

      if (targetScheduledDate && targetScheduledDate > now) {
        // Scheduled delay before calling this agent
        console.log(`[WorkflowEngine] Agent step ${nextNode.id} configured with ${scheduleTiming} delay. Scheduling call for contact ${contact.id} at ${targetScheduledDate.toISOString()}`);

        const historyEntry = {
          stepId: currentStepId,
          nextStepId: nextNode.id,
          previousAgentId: state.current_agent_id,
          nextAgentId: nextAgentId,
          status: 'AGENT_SCHEDULED_DELAY',
          scheduledFor: targetScheduledDate.toISOString(),
          branchLabel: branchLabel || 'Next Agent',
          timestamp: now.toISOString()
        };

        await prisma.$transaction([
          prisma.contactWorkflowState.update({
            where: { id: state.id },
            data: {
              current_step_id: nextNode.id,
              current_agent_id: nextAgentId,
              step_attempts: 0,
              next_attempt_at: targetScheduledDate,
              status: 'IN_PROGRESS',
              execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
            }
          }),
          prisma.contact.update({
            where: { id: contact.id },
            data: {
              status: 'SCHEDULED'
            }
          })
        ]);
        return;
      }

      const historyEntry = {
        stepId: currentStepId,
        nextStepId: nextNode.id,
        previousAgentId: state.current_agent_id,
        nextAgentId: nextAgentId,
        status: 'TRANSITIONED',
        branchLabel: branchLabel || 'Next Agent',
        timestamp: now.toISOString()
      };

      const updatedState = await prisma.contactWorkflowState.update({
        where: { id: state.id },
        data: {
          current_step_id: nextNode.id,
          current_agent_id: nextAgentId,
          step_attempts: 0,
          next_attempt_at: null,
          execution_history: [...(Array.isArray(state.execution_history) ? state.execution_history : []), historyEntry]
        }
      });

      console.log(`[WorkflowEngine] Transitioned contact ${contact.id} from step ${currentStepId} to step ${nextNode.id} (Agent: ${nextAgentId})`);

      // Immediately queue call for the next agent
      await triggerWorkflowStepCall(contact, campaign, nextAgentId, updatedState);
    }
  } catch (error) {
    console.error(`[WorkflowEngine] Error processing call result for contact ${contactId}:`, error);
  }
}

module.exports = {
  validateWorkflowStructure,
  sanitizeWorkflowEdges,
  getValidSourceHandlesForNode,
  findEntryAgentNode,
  initializeContactWorkflow,
  triggerWorkflowStepCall,
  processCallResult,
  evaluateSingleCondition
};
