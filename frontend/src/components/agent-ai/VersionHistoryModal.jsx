import { useEffect, useState } from 'react';
import { History, RotateCcw } from 'lucide-react';
import { aiRequest } from './api';

export default function VersionHistoryModal({ isOpen, onClose, agentId, contentRev, onRestored }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!isOpen || !agentId) return;
    setLoading(true);
    setErr('');
    aiRequest(`/api/agent/${agentId}/versions`)
      .then(d => setVersions(Array.isArray(d.versions) ? d.versions : []))
      .catch(e => setErr(e.message || 'Could not load version history.'))
      .finally(() => setLoading(false));
  }, [isOpen, agentId]);

  const handleRestore = async (versionId) => {
    if (restoringId) return;
    setRestoringId(versionId);
    setErr('');
    try {
      const data = await aiRequest(`/api/agent/${agentId}/versions/${versionId}/restore`, {
        method: 'POST',
        body: { expectedRev: contentRev }
      });
      if (data.agent) onRestored(data.agent);
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not restore this version.');
    } finally {
      setRestoringId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(3px)', zIndex: 1055 }} onClick={() => !restoringId && onClose()}>
      <div className="modal-dialog modal-dialog-centered modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
          <div className="modal-header border-bottom px-4 py-3">
            <h5 className="modal-title fw-bold d-flex align-items-center gap-2" style={{ fontSize: '1rem' }}>
              <History size={18} color="#EE5C06" /> Agent Version History
            </h5>
            <button type="button" className="btn-close" disabled={Boolean(restoringId)} onClick={onClose} />
          </div>
          <div className="modal-body p-4" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            {err && <div className="alert alert-danger py-2 px-3 small mb-3">{err}</div>}
            {loading ? (
              <div className="text-center py-4"><div className="spinner-border text-primary" /></div>
            ) : versions.length === 0 ? (
              <p className="text-secondary small text-center my-4">No version snapshots recorded yet.</p>
            ) : (
              <div className="list-group list-group-flush">
                {versions.map((v, idx) => (
                  <div key={v.id} className="list-group-item px-0 py-3 d-flex justify-content-between align-items-center gap-3">
                    <div>
                      <div className="d-flex align-items-center gap-2 mb-1">
                        <span className={`badge ${v.source === 'ai_helper' ? 'bg-warning-subtle text-warning-emphasis' : v.source === 'ai_build' ? 'bg-success-subtle text-success-emphasis' : v.source === 'undo' ? 'bg-info-subtle text-info-emphasis' : 'bg-secondary-subtle text-secondary-emphasis'}`} style={{ fontSize: '0.7rem' }}>
                          {v.source}
                        </span>
                        <span className="small text-muted">
                          {new Date(v.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="small fw-semibold text-dark">{v.summary || 'Agent update'}</div>
                    </div>
                    {v.source !== 'ai_build' ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1 flex-shrink-0"
                        style={{ borderRadius: '8px', fontSize: '0.78rem' }}
                        disabled={Boolean(restoringId)}
                        onClick={() => handleRestore(v.id)}
                      >
                        <RotateCcw size={13} />
                        {restoringId === v.id ? 'Restoring…' : 'Restore before this change'}
                      </button>
                    ) : (
                      <span className="badge bg-light text-muted border" style={{ fontSize: '0.7rem' }}>
                        Initial build
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="modal-footer border-top px-4 py-2">
            <button type="button" className="btn btn-sm btn-light" onClick={onClose} disabled={Boolean(restoringId)}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}
