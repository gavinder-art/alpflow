import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ScriptAgentStudio from '../components/agent-ai/studio/ScriptAgentStudio';

export default function AgentCreateEntry() {
  const { user } = useAuth();

  if (user && user.role !== 'SUPERADMIN') {
    return <Navigate to="/admin/agents" replace />;
  }

  return <ScriptAgentStudio />;
}
