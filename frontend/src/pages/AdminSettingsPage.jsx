import { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

function AdminSettingsPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [defaultCallingNumber, setDefaultCallingNumber] = useState('');
  const [callingNumbers, setCallingNumbers] = useState([]);

  // Add Number Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newNumber, setNewNumber] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [modalError, setModalError] = useState('');

  // Confirmation Modal state (for Set Default / Unset Default)
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'set_default' | 'unset_default' | 'delete', number: string, label?: string }

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        setLoading(true);
        const res = await axios.get('/api/admin/settings');
        const data = res.data?.data || res.data || {};
        setDefaultCallingNumber(data.default_calling_number || '');
        setCallingNumbers(Array.isArray(data.calling_numbers) ? data.calling_numbers : []);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load admin settings.');
      } finally {
        setLoading(false);
      }
    };
    if (user?.role === 'SUPERADMIN') {
      fetchSettings();
    } else {
      setLoading(false);
    }
  }, [user]);

  const handleAddNumber = async (e) => {
    e.preventDefault();
    const digits = newNumber.replace(/\D/g, '');
    if (!/^\d{10}$/.test(digits)) {
      setModalError('Please enter a valid 10-digit phone number.');
      return;
    }

    const fullNumber = `+91${digits}`;
    if (callingNumbers.some((item) => item.number === fullNumber)) {
      setModalError(`${fullNumber} is already in the list.`);
      return;
    }

    setError('');
    setModalError('');
    setSuccess('');
    setSaving(true);
    try {
      const updatedList = [...callingNumbers, { number: fullNumber, label: newLabel.trim() }];
      const res = await axios.put('/api/admin/settings', {
        calling_numbers: updatedList
      });
      const data = res.data?.data || res.data || {};
      setCallingNumbers(Array.isArray(data.calling_numbers) ? data.calling_numbers : []);
      setDefaultCallingNumber(data.default_calling_number || '');
      setNewNumber('');
      setNewLabel('');
      setShowAddModal(false);
      setSuccess(`Added ${fullNumber} to calling numbers.`);
    } catch (err) {
      setModalError(err.response?.data?.message || 'Failed to add calling number.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const { type, number } = confirmAction;
    setError('');
    setSuccess('');
    setSaving(true);

    try {
      if (type === 'set_default') {
        const res = await axios.put('/api/admin/settings', {
          default_calling_number: number
        });
        const data = res.data?.data || res.data || {};
        setDefaultCallingNumber(data.default_calling_number || '');
        setSuccess(`${number} is now set as the Global Default Calling Number.`);
      } else if (type === 'unset_default') {
        const res = await axios.put('/api/admin/settings', {
          default_calling_number: ''
        });
        const data = res.data?.data || res.data || {};
        setDefaultCallingNumber(data.default_calling_number || '');
        setSuccess('Global Default Calling Number removed. General Caller ID will be used.');
      } else if (type === 'delete') {
        const updatedList = callingNumbers.filter((item) => item.number !== number);
        const res = await axios.put('/api/admin/settings', {
          calling_numbers: updatedList
        });
        const data = res.data?.data || res.data || {};
        setCallingNumbers(Array.isArray(data.calling_numbers) ? data.calling_numbers : []);
        setDefaultCallingNumber(data.default_calling_number || '');
        setSuccess(`Deleted ${number}.`);
      }
      setConfirmAction(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed.');
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  };

  if (user?.role !== 'SUPERADMIN') {
    return (
      <div className="container-fluid py-4">
        <div className="alert alert-warning" style={{ borderRadius: '12px' }}>
          SuperAdmin privileges are required to access Admin Settings.
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid py-3 px-4">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h5 className="mb-1 text-dark" style={{ fontWeight: 700 }}>
            Admin Settings
          </h5>
          <p className="text-muted small mb-0">
            Manage calling numbers and set the global default caller ID.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm text-white px-3"
          onClick={() => {
            setError('');
            setModalError('');
            setNewNumber('');
            setNewLabel('');
            setShowAddModal(true);
          }}
          style={{
            backgroundColor: '#EE5C06',
            borderColor: '#EE5C06',
            borderRadius: '8px',
            fontWeight: 600,
            minHeight: '36px'
          }}
        >
          + Add Number
        </button>
      </div>

      {error && (
        <div className="alert alert-danger d-flex align-items-center mb-3" style={{ borderRadius: '10px', fontSize: '0.88rem' }}>
          {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success d-flex align-items-center mb-3" style={{ borderRadius: '10px', fontSize: '0.88rem' }}>
          {success}
        </div>
      )}

      <div className="card border-0 shadow-sm overflow-hidden" style={{ borderRadius: '14px' }}>
        <div className="card-header bg-white border-bottom px-4 py-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <span className="text-dark" style={{ fontWeight: 700, fontSize: '0.95rem' }}>
              Calling Numbers
            </span>
            <span
              className="badge bg-light text-dark border"
              style={{ borderRadius: '999px', fontWeight: 600, fontSize: '0.75rem' }}
            >
              {callingNumbers.length}
            </span>
          </div>
          <span className="text-muted" style={{ fontSize: '0.78rem' }}>
            <strong>Priority:</strong> Agent Dedicated Number (if ON) &rarr; Global Default Number
          </span>
        </div>

        <div className="card-body p-0">
          {loading ? (
            <div className="text-center py-5 text-muted small">Loading calling numbers...</div>
          ) : (
            <div className="table-responsive">
              <table className="table premium-table align-middle mb-0">
                <thead>
                  <tr>
                    <th className="ps-4" style={{ width: '60px' }}>#</th>
                    <th>Phone Number</th>
                    <th>Label</th>
                    <th>Status</th>
                    <th className="text-end pe-4" style={{ width: '210px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {callingNumbers.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="text-center text-muted py-5">
                        No calling numbers added yet. Click <strong>+ Add Number</strong> to add one.
                      </td>
                    </tr>
                  ) : (
                    callingNumbers.map((item, idx) => {
                      const isDefault = defaultCallingNumber === item.number;
                      return (
                        <tr key={item.number}>
                          <td className="ps-4 text-muted">{idx + 1}</td>
                          <td className="fw-semibold text-dark">{item.number}</td>
                          <td className="text-muted">{item.label || '—'}</td>
                          <td>
                            {isDefault ? (
                              <span
                                className="badge bg-success-subtle text-success"
                                style={{ borderRadius: '999px', padding: '0.4em 0.8em', fontWeight: 600 }}
                              >
                                Default
                              </span>
                            ) : (
                              <span
                                className="badge bg-light text-secondary border"
                                style={{ borderRadius: '999px', padding: '0.4em 0.8em', fontWeight: 500 }}
                              >
                                Saved
                              </span>
                            )}
                          </td>
                          <td className="text-end pe-4">
                            <div className="d-inline-flex align-items-center gap-2">
                              {!isDefault && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-sm text-white px-3 py-1"
                                    disabled={saving}
                                    onClick={() =>
                                      setConfirmAction({
                                        type: 'set_default',
                                        number: item.number,
                                        label: item.label
                                      })
                                    }
                                    style={{
                                      backgroundColor: '#EE5C06',
                                      borderColor: '#EE5C06',
                                      borderRadius: '8px',
                                      fontSize: '0.78rem',
                                      fontWeight: 600
                                    }}
                                  >
                                    Set Default
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-outline-danger btn-sm px-2 py-1"
                                    disabled={saving}
                                    onClick={() =>
                                      setConfirmAction({
                                        type: 'delete',
                                        number: item.number,
                                        label: item.label
                                      })
                                    }
                                    style={{ borderRadius: '8px', fontSize: '0.78rem', fontWeight: 600 }}
                                  >
                                    Delete
                                  </button>
                                </>
                              )}
                              {isDefault && (
                                <span className="text-muted small" style={{ fontSize: '0.76rem' }}>
                                  Active Default
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add Number Modal */}
      {showAddModal && (
        <div
          className="modal d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 1050 }}
          onClick={() => !saving && setShowAddModal(false)}
        >
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom-0 pb-1">
                <h6 className="modal-title fw-bold">Add Calling Number</h6>
                <button
                  type="button"
                  className="btn-close"
                  disabled={saving}
                  onClick={() => setShowAddModal(false)}
                />
              </div>
              <form onSubmit={handleAddNumber}>
                <div className="modal-body pt-2">
                  {modalError && (
                    <div className="alert alert-danger py-2 px-3 mb-3 small" style={{ borderRadius: '8px' }}>
                      {modalError}
                    </div>
                  )}
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-dark">
                      Phone Number (10 digits) <span className="text-danger">*</span>
                    </label>
                    <div className="input-group">
                      <span
                        className="input-group-text bg-light fw-semibold text-dark"
                        style={{ borderRadius: '10px 0 0 10px', fontSize: '0.9rem' }}
                      >
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        className="form-control"
                        placeholder="e.g. 8031769417"
                        value={newNumber}
                        onChange={(e) => {
                          setModalError('');
                          setNewNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                        }}
                        required
                        autoFocus
                        style={{ borderRadius: '0 10px 10px 0', fontSize: '0.9rem' }}
                      />
                    </div>
                  </div>
                  <div className="mb-2">
                    <label className="form-label small fw-bold text-dark">
                      Label (Optional)
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Old Primary Number"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      style={{ borderRadius: '10px', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
                <div className="modal-footer border-top-0 pt-0">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-3"
                    disabled={saving}
                    onClick={() => setShowAddModal(false)}
                    style={{ borderRadius: '8px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm text-white px-3"
                    disabled={saving || newNumber.length !== 10}
                    style={{
                      backgroundColor: '#EE5C06',
                      borderColor: '#EE5C06',
                      borderRadius: '8px',
                      fontWeight: 600
                    }}
                  >
                    {saving ? 'Adding...' : 'Add Number'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div
          className="modal d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 1055 }}
          onClick={() => !saving && setConfirmAction(null)}
        >
          <div className="modal-dialog modal-dialog-centered modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom-0 pb-1">
                <h6 className="modal-title fw-bold">
                  {confirmAction.type === 'set_default'
                    ? 'Confirm Global Default'
                    : confirmAction.type === 'unset_default'
                      ? 'Remove Global Default'
                      : 'Delete Number'}
                </h6>
                <button
                  type="button"
                  className="btn-close"
                  disabled={saving}
                  onClick={() => setConfirmAction(null)}
                />
              </div>
              <div className="modal-body pt-1 small text-muted">
                {confirmAction.type === 'set_default' && (
                  <>
                    Are you sure you want to set <strong className="text-dark">{confirmAction.number}</strong> as the Global Default Calling Number?
                    <br />
                    <span className="d-block mt-1">
                      All agents without a dedicated number will call from this number.
                    </span>
                  </>
                )}
                {confirmAction.type === 'unset_default' && (
                  <>
                    Remove <strong className="text-dark">{confirmAction.number}</strong> as Global Default? Calls without an agent dedicated number will use General Caller ID.
                  </>
                )}
                {confirmAction.type === 'delete' && (
                  <>
                    Are you sure you want to delete <strong className="text-dark">{confirmAction.number}</strong>?
                  </>
                )}
              </div>
              <div className="modal-footer border-top-0 pt-0">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary px-3"
                  disabled={saving}
                  onClick={() => setConfirmAction(null)}
                  style={{ borderRadius: '8px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`btn btn-sm px-3 ${confirmAction.type === 'delete' ? 'btn-danger' : 'text-white'}`}
                  disabled={saving}
                  onClick={handleConfirmAction}
                  style={{
                    borderRadius: '8px',
                    fontWeight: 600,
                    ...(confirmAction.type !== 'delete'
                      ? { backgroundColor: '#EE5C06', borderColor: '#EE5C06' }
                      : {})
                  }}
                >
                  {saving
                    ? 'Processing...'
                    : confirmAction.type === 'set_default'
                      ? 'Yes, Set Default'
                      : confirmAction.type === 'unset_default'
                        ? 'Yes, Remove'
                        : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminSettingsPage;
