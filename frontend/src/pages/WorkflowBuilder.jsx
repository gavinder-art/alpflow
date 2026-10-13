import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  useReactFlow,
  MarkerType
} from '@xyflow/react';

import { nodeTypes } from '../components/workflow/CustomNodes';
import { edgeTypes } from '../components/workflow/CustomEdge';
import { WorkflowPalette } from '../components/workflow/WorkflowPalette';
import { NodeInspector } from '../components/workflow/NodeInspector';
import { 
  ArrowLeft, 
  Save, 
  Send, 
  CheckCircle2, 
  AlertTriangle,
  Trash2,
  X,
  Edit3,
  Check
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import './WorkflowBuilder.css';

const getValidSourceHandlesForNode = (node) => {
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
};

const sanitizeWorkflowEdges = (nds, eds) => {
  if (!Array.isArray(eds) || !Array.isArray(nds)) return [];
  const nodeMap = new Map(nds.map(n => [n.id, n]));

  return eds.filter(edge => {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) return false;

    const validHandles = getValidSourceHandlesForNode(sourceNode);
    const handle = edge.sourceHandle || 'out';
    return validHandles.has(handle);
  });
};

function WorkflowBuilderContent() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const isNew = !id || id === 'new';

  const [workflow, setWorkflow] = useState({
    name: 'New Telephony Workflow',
    description: '',
    status: 'DRAFT'
  });

  const handleDeleteEdge = useCallback((edgeId) => {
    setEdges((eds) => eds.filter((e) => e.id !== edgeId));
    setSelectedEdgeId((prevId) => (prevId === edgeId ? null : prevId));
  }, []);

  const defaultNodes = [
    {
      id: 'node_start',
      type: 'start',
      position: { x: 120, y: 180 },
      data: { label: 'Start Entry Point', triggerType: 'CAMPAIGN' }
    }
  ];

  const defaultEdges = [];

  const [nodes, setNodes, onNodesChange] = useNodesState(defaultNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(defaultEdges);

  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [validationErrors, setValidationErrors] = useState([]);
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [toast, setToast] = useState({ show: false, type: 'success', message: '' });
  const [isEditingName, setIsEditingName] = useState(false);

  const reactFlowWrapper = useRef(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  // Fetch available Call Agents
  useEffect(() => {
    const fetchAgents = async () => {
      try {
        const res = await axios.get('/api/agent', { withCredentials: true });
        let agentList = [];
        if (res.data?.data && Array.isArray(res.data.data)) {
          agentList = res.data.data;
        } else if (Array.isArray(res.data)) {
          agentList = res.data;
        }
        setAgents(agentList);

        if (agentList.length > 0) {
          setNodes(prevNodes =>
            prevNodes.map(n => {
              const nodeType = String(n.type).toLowerCase();
              if ((nodeType === 'agent') && !n.data?.agent_id) {
                return {
                  ...n,
                  data: {
                    ...n.data,
                    agent_id: agentList[0].id,
                    agentName: agentList[0].agent_name
                  }
                };
              }
              return n;
            })
          );
        }
      } catch (err) {
        console.error('Error fetching agents:', err);
      }
    };
    fetchAgents();
  }, [setNodes]);

  // Fetch Workflow details if editing existing workflow
  useEffect(() => {
    if (!isNew && id) {
      const fetchWorkflow = async () => {
        try {
          setLoading(true);
          const res = await axios.get(`/api/workflow/${id}`, { withCredentials: true });
          const data = res.data?.data || res.data;

          if (data && data.id) {
            setWorkflow({
              id: data.id,
              name: data.name || 'Telephony Workflow',
              description: data.description || '',
              status: data.status || 'DRAFT'
            });

            let loadedNodes = [];
            if (Array.isArray(data.nodes) && data.nodes.length > 0) {
              loadedNodes = data.nodes.map((n, idx) => ({
                id: n.id || `node_${idx}_${Date.now()}`,
                type: (n.type || 'agent').toLowerCase(),
                position: n.position || { x: 100 + idx * 260, y: 180 },
                data: n.data || { label: 'Workflow Step' }
              }));
              setNodes(loadedNodes);
            }

            if (Array.isArray(data.edges)) {
              const normalizedEdges = data.edges.map((e, idx) => {
                const sourceNode = loadedNodes.find(n => n.id === e.source);
                let strokeColor = '#EE5C06';
                let edgeLabel = e.label || 'Next';

                if (sourceNode?.data?.branchingEnabled && Array.isArray(sourceNode?.data?.conditions)) {
                  const cond = sourceNode.data.conditions.find(c => c.id === e.sourceHandle);
                  if (cond) {
                    edgeLabel = cond.name || cond.label || (cond.isDefault ? 'Default Branch' : edgeLabel);
                    strokeColor = cond.color || cond.handleBg || '#10b981';
                  }
                } else if (e.sourceHandle === 'out_interest') strokeColor = '#10b981';
                else if (e.sourceHandle === 'out_followup') strokeColor = '#6366f1';
                else if (e.sourceHandle === 'out_default') strokeColor = '#64748b';
                else if (e.sourceHandle === 'out_yes') strokeColor = '#10b981';
                else if (e.sourceHandle === 'out_no') strokeColor = '#ef4444';

                return {
                  id: e.id || `edge_${idx}`,
                  source: e.source,
                  target: e.target,
                  sourceHandle: e.sourceHandle || 'out',
                  targetHandle: e.targetHandle || 'in',
                  label: edgeLabel,
                  type: 'smoothstep',
                  animated: false,
                  style: { stroke: strokeColor, strokeWidth: 2.5 },
                  data: { onDeleteEdge: handleDeleteEdge },
                  markerEnd: {
                    type: MarkerType.ArrowClosed,
                    color: strokeColor
                  }
                };
              });
              const cleanEdges = sanitizeWorkflowEdges(loadedNodes, normalizedEdges);
              setEdges(cleanEdges);
            }
          }
        } catch (err) {
          console.error('Error loading workflow:', err);
          showToast('danger', err.response?.data?.message || 'Failed to load workflow.');
        } finally {
          setLoading(false);
        }
      };
      fetchWorkflow();
    }
  }, [id, isNew, setNodes, setEdges, handleDeleteEdge]);

  const showToast = (type, message) => {
    setToast({ show: true, type, message });
    setTimeout(() => setToast({ show: false, type: 'info', message: '' }), 4000);
  };

  const onConnect = useCallback(
    (params) => {
      // 1. Cannot connect node to itself
      if (params.source === params.target) {
        showToast('warning', 'A step cannot connect to itself.');
        return;
      }

      const sourceNode = nodes.find(n => n.id === params.source);
      const targetNode = nodes.find(n => n.id === params.target);

      // 2. Cannot connect into Start step
      if (targetNode?.type?.toLowerCase() === 'start') {
        showToast('warning', 'The Start step cannot have incoming connections.');
        return;
      }

      // 3. Cannot connect from End step
      if (sourceNode?.type?.toLowerCase() === 'end') {
        showToast('warning', 'The End step cannot have outgoing connections.');
        return;
      }

      // 4. Real-time cycle / infinite loop prevention
      // If targetNode can already reach sourceNode, adding sourceNode -> targetNode creates a loop!
      const wouldCreateCycle = (src, tgt, edgeList) => {
        const queue = [tgt];
        const visited = new Set();
        while (queue.length > 0) {
          const curr = queue.shift();
          if (curr === src) return true;
          visited.add(curr);
          for (const e of edgeList) {
            if (e.source === curr && !visited.has(e.target)) {
              queue.push(e.target);
            }
          }
        }
        return false;
      };

      if (wouldCreateCycle(params.source, params.target, edges)) {
        const srcName = sourceNode?.data?.label || sourceNode?.id || 'Source Step';
        const tgtName = targetNode?.data?.label || targetNode?.id || 'Target Step';
        showToast('danger', `Circular loop blocked: Connecting "${srcName}" to "${tgtName}" creates an infinite calling loop. Workflows must progress forward without loops.`);
        return;
      }

      let edgeLabel = 'Next';
      let strokeColor = '#EE5C06';
      const isBranching = Boolean(sourceNode?.data?.branchingEnabled);

      if (isBranching && Array.isArray(sourceNode?.data?.conditions)) {
        const cond = sourceNode.data.conditions.find(c => c.id === params.sourceHandle);
        if (cond) {
          edgeLabel = cond.name || cond.label || (cond.isDefault ? 'Default Branch' : 'Branch');
          strokeColor = cond.color || cond.handleBg || '#10b981';
        }
      } else if (params.sourceHandle === 'out_interest') {
        edgeLabel = sourceNode?.data?.yesBranchLabel || 'If Interest Confirmed';
        strokeColor = '#10b981';
      } else if (params.sourceHandle === 'out_followup') {
        edgeLabel = 'If Wants Follow-up';
        strokeColor = '#6366f1';
      } else if (params.sourceHandle === 'out_default') {
        edgeLabel = sourceNode?.data?.noBranchLabel || 'Default Branch';
        strokeColor = '#64748b';
      } else if (params.sourceHandle === 'out_yes') {
        edgeLabel = sourceNode?.data?.yesBranchLabel || 'Yes / Match';
        strokeColor = '#10b981';
      } else if (params.sourceHandle === 'out_no') {
        edgeLabel = sourceNode?.data?.noBranchLabel || 'No / Else';
        strokeColor = '#ef4444';
      } else if (sourceNode?.type === 'decision') {
        edgeLabel = 'Branch';
      }

      const newEdge = {
        ...params,
        id: `edge_${params.source}_${params.target}_${Date.now()}`,
        label: edgeLabel,
        type: 'smoothstep',
        animated: false,
        style: { stroke: strokeColor, strokeWidth: 2.5 },
        data: { onDeleteEdge: handleDeleteEdge },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor
        }
      };

      // 5. Clean edge replacement:
      // If non-branching (or Start / Delay), replace any existing outgoing edge from this step.
      // If branching, replace any existing edge on the same sourceHandle.
      setEdges((eds) => {
        let filtered = eds;
        if (!isBranching && sourceNode?.type?.toLowerCase() !== 'decision') {
          filtered = eds.filter(e => e.source !== params.source);
        } else {
          const handleId = params.sourceHandle || 'out';
          filtered = eds.filter(e => !(e.source === params.source && (e.sourceHandle || 'out') === handleId));
        }
        return addEdge(newEdge, filtered);
      });
    },
    [nodes, edges, setEdges, handleDeleteEdge]
  );

  const onDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();

      const type = event.dataTransfer.getData('application/reactflow/type');
      const itemDataRaw = event.dataTransfer.getData('application/reactflow/data');

      if (!type) return;

      const itemData = itemDataRaw ? JSON.parse(itemDataRaw) : {};
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY
      });

      const newNode = {
        id: `node_${type}_${Date.now()}`,
        type,
        position,
        data: {
          ...itemData,
          label: itemData.label || `${type.toUpperCase()} Node`,
          description: itemData.description || ''
        }
      };

      setNodes((nds) => nds.concat(newNode));
    },
    [screenToFlowPosition, setNodes]
  );

  const handleAddNodeDirectly = (type, itemData = {}) => {
    const newNode = {
      id: `node_${type}_${Date.now()}`,
      type,
      position: {
        x: 250 + Math.random() * 100,
        y: 150 + Math.random() * 100
      },
      data: {
        ...itemData,
        label: itemData.label || `${type.toUpperCase()} Node`,
        description: itemData.description || ''
      }
    };
    setNodes((nds) => nds.concat(newNode));
  };

  const handleUpdateNodeData = (nodeId, updatedData) => {
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === nodeId) {
          return {
            ...node,
            data: { ...node.data, ...updatedData }
          };
        }
        return node;
      })
    );

    // If branching was toggled OFF, immediately purge any non-'out' edges leaving this node
    if (updatedData.branchingEnabled === false) {
      setEdges((eds) => eds.filter(e => !(e.source === nodeId && (e.sourceHandle || 'out') !== 'out')));
    }

    // If conditions are updated on a node, keep connected outgoing edges synced with branch names & colors!
    if (updatedData.conditions && Array.isArray(updatedData.conditions)) {
      const activeHandleIds = new Set(updatedData.conditions.map(c => c.id));
      setEdges((eds) =>
        eds.filter((edge) => {
          // If edge originated from this node and its handle was deleted/inactive, remove it
          if (edge.source === nodeId && edge.sourceHandle && edge.sourceHandle !== 'out') {
            return activeHandleIds.has(edge.sourceHandle);
          }
          return true;
        }).map((edge) => {
          if (edge.source === nodeId && edge.sourceHandle) {
            const cond = updatedData.conditions.find((c) => c.id === edge.sourceHandle);
            if (cond) {
              const newLabel = cond.name || cond.label || (cond.isDefault ? 'Default Branch' : edge.label);
              const newColor = cond.color || cond.handleBg || edge.style?.stroke || '#EE5C06';
              return {
                ...edge,
                label: newLabel,
                style: {
                  ...edge.style,
                  stroke: newColor
                },
                markerEnd: {
                  ...edge.markerEnd,
                  color: newColor
                }
              };
            }
          }
          return edge;
        })
      );
    }
  };

  const handleDeleteNode = (nodeId) => {
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  };

  const handleDuplicateNode = (nodeId) => {
    const targetNode = nodes.find((n) => n.id === nodeId);
    if (!targetNode) return;

    const dupNode = {
      ...targetNode,
      id: `node_${targetNode.type}_${Date.now()}`,
      position: {
        x: targetNode.position.x + 40,
        y: targetNode.position.y + 40
      },
      data: { ...targetNode.data, label: `${targetNode.data.label} (Copy)` }
    };
    setNodes((nds) => nds.concat(dupNode));
    setSelectedNodeId(dupNode.id);
  };

  const handleUpdateEdgeLabel = (edgeId, newLabel) => {
    setEdges((eds) =>
      eds.map((e) => (e.id === edgeId ? { ...e, label: newLabel } : e))
    );
  };

  const runValidation = (customEdges = null) => {
    const targetEdges = customEdges || edges;
    const errors = [];
    if (nodes.length === 0) {
      errors.push('Workflow must contain at least one node.');
    }

    const startNodes = nodes.filter(n => (n.type || '').toLowerCase() === 'start');
    if (startNodes.length === 0) {
      errors.push('Workflow missing a Start entry node.');
    } else if (startNodes.length > 1) {
      errors.push('Multiple Start entry nodes are not permitted.');
    }

    // Start node must have an outgoing connection
    startNodes.forEach(n => {
      const outgoing = targetEdges.filter(e => e.source === n.id);
      if (outgoing.length === 0) {
        errors.push(`Start step "${n.data?.label || 'Start'}" has no outgoing connection.`);
      }
    });

    const endNodes = nodes.filter(n => (n.type || '').toLowerCase() === 'end');
    if (endNodes.length === 0) {
      errors.push('Workflow missing an End outcome node.');
    }

    // Decision nodes must have outgoing branch connections
    nodes.filter(n => (n.type || '').toLowerCase() === 'decision').forEach(n => {
      const outgoing = targetEdges.filter(e => e.source === n.id);
      if (outgoing.length === 0) {
        errors.push(`Decision step "${n.data?.label || n.id}" has no outgoing branch connections.`);
      }
    });

    // Agent nodes must have at least one outgoing connection
    nodes.filter(n => (n.type || '').toLowerCase() === 'agent').forEach(n => {
      const outgoing = targetEdges.filter(e => e.source === n.id);
      if (outgoing.length === 0) {
        errors.push(`Agent step "${n.data?.label || n.id}" has no outgoing connection. Please connect it to the next step or an End step.`);
      }
    });

    // All steps except Start must have incoming connections
    const targetSet = new Set(targetEdges.map(e => e.target));
    nodes.forEach(n => {
      const t = (n.type || '').toLowerCase();
      if (t !== 'start' && !targetSet.has(n.id)) {
        errors.push(`Step "${n.data?.label || n.id}" is disconnected (no incoming connection).`);
      }
    });

    // 1. Detect infinite loops (directed cycles)
    const adj = new Map();
    nodes.forEach(n => adj.set(n.id, []));
    targetEdges.forEach(e => {
      if (adj.has(e.source)) {
        adj.get(e.source).push(e.target);
      }
    });

    const visited = new Set();
    const recStack = new Set();
    const cycles = [];

    const dfsCycle = (nodeId, path) => {
      visited.add(nodeId);
      recStack.add(nodeId);
      path.push(nodeId);

      const neighbors = adj.get(nodeId) || [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          dfsCycle(neighbor, path);
        } else if (recStack.has(neighbor)) {
          const cycleStartIndex = path.indexOf(neighbor);
          const cyclePath = path.slice(cycleStartIndex).concat(neighbor);
          cycles.push(cyclePath);
        }
      }

      recStack.delete(nodeId);
      path.pop();
    };

    for (const node of nodes) {
      if (!visited.has(node.id)) {
        dfsCycle(node.id, []);
      }
    }

    if (cycles.length > 0) {
      const nodeMap = new Map(nodes.map(n => [n.id, n.data?.label || n.id]));
      cycles.forEach(c => {
        const cycleNames = c.map(id => `"${nodeMap.get(id) || id}"`).join(' -> ');
        errors.push(`Infinite loop detected: ${cycleNames}. Circular connections cause continuous repeated calls and are not permitted.`);
      });
    }

    // 2. Check for non-branching agent nodes having multiple outgoing connections
    nodes.forEach(n => {
      const t = (n.type || '').toLowerCase();
      const isBranching = Boolean(n.data?.branchingEnabled);
      if (t === 'agent' && !isBranching) {
        const outgoing = targetEdges.filter(e => e.source === n.id);
        if (outgoing.length > 1) {
          errors.push(`Step "${n.data?.label || n.id}" has ${outgoing.length} outgoing connections, but Decision Branching is OFF. Please enable Decision Branching or connect to only one next step.`);
        }
      }
    });

    // 3. Check for obsolete or invalid handles on edges
    targetEdges.forEach(e => {
      const src = nodes.find(n => n.id === e.source);
      if (src) {
        const validHandles = getValidSourceHandlesForNode(src);
        const handle = e.sourceHandle || 'out';
        if (!validHandles.has(handle)) {
          errors.push(`Step "${src.data?.label || src.id}" has an edge using invalid or inactive handle "${handle}".`);
        }
      }
    });

    // 4. Check that every non-end step leads to an End node
    const endNodeIds = new Set(endNodes.map(n => n.id));
    if (endNodeIds.size > 0) {
      nodes.forEach(n => {
        const t = (n.type || '').toLowerCase();
        if (t !== 'end') {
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
            for (const e of targetEdges) {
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

    setValidationErrors(errors);
    if (errors.length > 0) {
      setShowValidationModal(true);
    }
    return errors.length === 0;
  };

  const handleSave = async (targetStatus = null) => {
    // Sanitize edges before validation and save
    const cleanEdges = sanitizeWorkflowEdges(nodes, edges);
    if (cleanEdges.length !== edges.length) {
      setEdges(cleanEdges);
    }

    const finalStatus = targetStatus || workflow.status;

    if (finalStatus === 'ACTIVE') {
      const isValid = runValidation(cleanEdges);
      if (!isValid) {
        showToast('danger', 'Cannot publish workflow with validation errors. Please review the issues in the validation dialog.');
        return;
      }
    }

    try {
      setSaving(true);
      const payload = {
        name: workflow.name,
        description: workflow.description,
        nodes: nodes.map(n => ({
          id: n.id,
          type: (n.type || 'agent').toLowerCase(),
          position: n.position,
          data: n.data
        })),
        edges: cleanEdges.map(e => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle || 'out',
          targetHandle: e.targetHandle || 'in',
          label: e.label || 'Next',
          type: 'smoothstep'
        })),
        status: finalStatus
      };

      let res;
      if (isNew) {
        res = await axios.post('/api/workflow', payload, { withCredentials: true });
      } else {
        res = await axios.put(`/api/workflow/${id}`, payload, { withCredentials: true });
      }

      const savedObj = res.data?.data || res.data;
      if (res.status === 200 || res.status === 201 || savedObj?.id) {
        showToast('success', `Workflow successfully ${finalStatus === 'ACTIVE' ? 'published' : 'saved'}!`);
        if (isNew && savedObj?.id) {
          navigate(`/workflows/builder/${savedObj.id}`, { replace: true });
        } else {
          setWorkflow(prev => ({
            ...prev,
            id: savedObj?.id || prev.id,
            name: savedObj?.name || prev.name,
            status: finalStatus
          }));
        }
      }
    } catch (err) {
      console.error('Error saving workflow:', err);
      const errMsg = err.response?.data?.message || err.response?.data?.error || 'Failed to save workflow.';
      showToast('danger', errMsg);
    } finally {
      setSaving(false);
    }
  };

  const selectedNode = nodes.find(n => n.id === selectedNodeId);
  const selectedEdge = edges.find(e => e.id === selectedEdgeId);

  if (loading) {
    return (
      <div className="dashboard-page-container d-flex justify-content-center align-items-center vh-100">
        <div className="spinner-border text-primary me-2" role="status"></div>
        <span className="fw-semibold text-secondary">Loading workflow builder...</span>
      </div>
    );
  }

  return (
    <div className="dashboard-page-container animate-fade-in wf-dashboard-wrapper">
      {/* Alpever Sub-header Header */}
      <div className="d-flex justify-content-between align-items-center mb-2 px-0.5 wf-builder-topbar">
        <div className="d-flex align-items-center gap-2">
          <button
            onClick={() => navigate('/workflows')}
            className="btn-secondary-nav btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
            style={{ height: '28px', fontSize: '0.75rem' }}
          >
            <ArrowLeft size={13} />
            <span>Back to Workflows</span>
          </button>

          <div className="vr opacity-20" style={{ height: '20px' }}></div>

          <div className="d-flex align-items-center gap-2">
            {!isEditingName ? (
              <div 
                className="d-flex align-items-center gap-1.5 cursor-pointer px-1 py-0.5 rounded-2"
                onClick={() => isSuperAdmin && setIsEditingName(true)}
                title={isSuperAdmin ? "Click to edit workflow name" : ""}
              >
                <h5 className="fw-bold text-dark mb-0" style={{ fontSize: '0.95rem', color: '#0f172a', letterSpacing: '-0.2px' }}>
                  {workflow.name || 'Untitled Workflow'}
                </h5>
                {isSuperAdmin && (
                  <Edit3 size={12} className="text-muted opacity-50" />
                )}
              </div>
            ) : (
              <input
                type="text"
                className="form-control form-control-sm border-0 border-bottom rounded-0 fw-bold px-1 py-0"
                value={workflow.name}
                autoFocus
                onChange={(e) => setWorkflow({ ...workflow, name: e.target.value })}
                onBlur={() => setIsEditingName(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setIsEditingName(false);
                }}
                placeholder="Workflow Name"
                style={{
                  height: '28px',
                  fontSize: '0.95rem',
                  width: '210px',
                  borderBottom: '2px solid #EE5C06',
                  borderRadius: 0,
                  boxShadow: 'none',
                  background: 'transparent',
                  color: '#0f172a'
                }}
              />
            )}

            <span 
              className="badge ms-1"
              style={{
                borderRadius: '6px',
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '4px 10px',
                textTransform: 'uppercase',
                background: workflow.status === 'ACTIVE' ? 'rgba(236, 253, 245, 0.9)' : 'rgba(255, 251, 230, 0.9)',
                color: workflow.status === 'ACTIVE' ? '#10b981' : '#d97706',
                border: workflow.status === 'ACTIVE' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(245, 158, 11, 0.3)'
              }}
            >
              {workflow.status}
            </span>
          </div>
        </div>

        {/* Toolbar Action Buttons (Matching Alpever Theme) */}
        <div className="d-flex align-items-center gap-2">
          {isSuperAdmin ? (
            <>
              <button
                onClick={() => handleSave('DRAFT')}
                disabled={saving}
                className="btn-secondary btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
                style={{ height: '28px', fontSize: '0.75rem' }}
              >
                <Save size={13} />
                <span>Save Draft</span>
              </button>

              <button
                onClick={() => handleSave('ACTIVE')}
                disabled={saving}
                className="btn-primary btn-sm d-inline-flex align-items-center justify-content-center gap-1.5"
                style={{ height: '28px', fontSize: '0.75rem', minWidth: '130px' }}
              >
                <Send size={13} />
                <span>{saving ? 'Publishing...' : 'Publish / Activate'}</span>
              </button>
            </>
          ) : (
            <span className="badge bg-light text-secondary border px-3 py-1.5" style={{ fontSize: '0.75rem' }}>
              Read-Only View
            </span>
          )}
        </div>
      </div>

      {/* Main Card Shell Viewport */}
      <div className="wf-card-shell">
        {/* Left Palette Sidebar */}
        {isSuperAdmin && <WorkflowPalette onAddNode={handleAddNodeDirectly} />}

        {/* Canvas Workspace */}
        <div className="wf-canvas-container" ref={reactFlowWrapper}>
          <ReactFlow
            nodes={nodes}
            edges={edges.map(e => ({
              ...e,
              selected: selectedEdgeId === e.id,
              data: { 
                ...e.data, 
                onDeleteEdge: handleDeleteEdge,
                onUpdateLabel: handleUpdateEdgeLabel,
                isNodeSelected: selectedNodeId ? (selectedNodeId === e.source || selectedNodeId === e.target) : false
              }
            }))}
            deleteKeyCode={['Backspace', 'Delete']}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={(connection) => {
              if (connection.source === connection.target) return false;
              const targetNode = nodes.find(n => n.id === connection.target);
              if (targetNode?.type?.toLowerCase() === 'start') return false;
              const sourceNode = nodes.find(n => n.id === connection.source);
              if (sourceNode?.type?.toLowerCase() === 'end') return false;
              return true;
            }}
            onDragOver={onDragOver}
            onDrop={onDrop}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodeClick={(_, node) => {
              setSelectedNodeId(node.id);
              setSelectedEdgeId(null);
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdgeId(edge.id);
              setSelectedNodeId(null);
            }}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            minZoom={0.2}
            maxZoom={1.5}
            preventScrolling={true}
            defaultEdgeOptions={{
              type: 'smoothstep',
              animated: false,
              style: { stroke: '#EE5C06', strokeWidth: 2.5 }
            }}
          >
            <Background variant="dots" gap={20} size={1} color="#cbd5e1" />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap 
              position="bottom-right" 
              nodeColor={(node) => {
                const t = (node.type || '').toLowerCase();
                if (t === 'start') return '#10b981';
                if (t === 'agent') return '#EE5C06';
                if (t === 'decision') return '#f59e0b';
                if (t === 'end') return '#ef4444';
                return '#94a3b8';
              }} 
            />
          </ReactFlow>

          {/* Floating Selected Edge Toolbar */}
          {selectedEdge && (
            <div 
              className="position-absolute bottom-0 start-50 translate-middle-x mb-4 bg-white border rounded-3 p-2.5 shadow-lg d-flex align-items-center gap-3"
              style={{ zIndex: 1000, minWidth: '320px', border: '1px solid #EE5C06' }}
            >
              <div className="d-flex align-items-center gap-2 flex-grow-1">
                <Edit3 size={14} className="text-secondary" />
                <span className="fw-bold small text-secondary">Branch Label:</span>
                <input
                  type="text"
                  className="form-control form-control-sm rounded-2"
                  value={selectedEdge.label || ''}
                  onChange={(e) => handleUpdateEdgeLabel(selectedEdge.id, e.target.value)}
                  placeholder="e.g. Next / Branch"
                  style={{ width: '120px' }}
                />
              </div>

              <button
                onClick={() => handleDeleteEdge(selectedEdge.id)}
                className="btn btn-outline-danger btn-sm rounded-2 d-flex align-items-center gap-1"
                title="Delete Connection Edge"
              >
                <Trash2 size={13} />
                <span>Delete Branch</span>
              </button>

              <button
                onClick={() => setSelectedEdgeId(null)}
                className="btn-close ms-1"
                style={{ fontSize: '0.75rem' }}
              ></button>
            </div>
          )}
        </div>

        {/* Right Inspector Drawer */}
        {selectedNode && (
          <NodeInspector
            selectedNode={selectedNode}
            agents={agents}
            onUpdateNodeData={handleUpdateNodeData}
            onDeleteNode={handleDeleteNode}
            onDuplicateNode={handleDuplicateNode}
            onClose={() => setSelectedNodeId(null)}
          />
        )}
      </div>

      {/* Validation Diagnostics Modal */}
      {showValidationModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content rounded-4 border-0 shadow-lg p-3">
              <div className="modal-header border-0 pb-0">
                <div className="d-flex align-items-center gap-2">
                  {validationErrors.length === 0 ? (
                    <div className="badge bg-success-subtle text-success p-2 rounded-circle">
                      <CheckCircle2 size={20} />
                    </div>
                  ) : (
                    <div className="badge bg-warning-subtle text-warning-emphasis p-2 rounded-circle">
                      <AlertTriangle size={20} />
                    </div>
                  )}
                  <h5 className="modal-title fw-bold">
                    {validationErrors.length === 0 ? 'Graph Structure Valid' : 'Validation Issues Found'}
                  </h5>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowValidationModal(false)}></button>
              </div>

              <div className="modal-body py-3">
                {validationErrors.length === 0 ? (
                  <p className="text-secondary small mb-0">
                    All node connections and call agent assignments are valid. The workflow graph is ready for activation.
                  </p>
                ) : (
                  <div className="d-flex flex-column gap-2" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    {validationErrors.map((err, idx) => (
                      <div key={idx} className="p-2.5 bg-warning-subtle border border-warning rounded-3 small text-warning-emphasis d-flex align-items-start gap-2">
                        <AlertTriangle size={14} className="mt-1 flex-shrink-0" />
                        <span>{err}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="modal-footer border-0 pt-0">
                <button
                  type="button"
                  className="btn-primary btn-sm px-4"
                  onClick={() => setShowValidationModal(false)}
                >
                  Got It
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Notification Toast */}
      {toast.show && (
        <div 
          className={`position-fixed bottom-0 end-0 m-4 p-3 alert alert-${toast.type} rounded-3 shadow-lg border-0 d-flex align-items-center gap-2`}
          style={{ zIndex: 1100, minWidth: '280px' }}
        >
          {toast.type === 'danger' && <AlertTriangle size={16} />}
          {toast.type === 'success' && <CheckCircle2 size={16} />}
          {toast.type === 'warning' && <AlertTriangle size={16} />}
          <span className="fw-semibold small">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default function WorkflowBuilderWrapper() {
  return (
    <ReactFlowProvider>
      <WorkflowBuilderContent />
    </ReactFlowProvider>
  );
}
