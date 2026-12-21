import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AgentFormPage from './AgentFormPage';
import ScriptAgentStudio from '../components/agent-ai/studio/ScriptAgentStudio';

export default function AgentCreateEntry() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();

  if (user && user.role !== 'SUPERADMIN') {
    return <Navigate to="/admin/agents" replace />;
  }

  const isManual = params.get('manual') === '1' || Boolean(location.state?.duplicateFrom);
  return isManual ? <AgentFormPage /> : <ScriptAgentStudio />;
}
