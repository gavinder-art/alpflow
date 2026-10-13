import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');

    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    try {
      setLoading(true);
      const loggedInUser = await login(email, password);
      if (loggedInUser && (loggedInUser.role === 'ADMIN' || loggedInUser.role === 'SUPERADMIN')) {
        window.location.href = '/admin';
      } else {
        window.location.href = '/dashboard';
      }
    } catch (err) {
      console.error('Login error details:', err);
      const msg = err.response?.data?.message || 'Invalid email or password. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      {/* Left Panel: Light-themed AI Visual & Animation */}
      <div className="login-page__left">
        {/* Subtle grid background */}
        <div className="login-page__grid-bg" />

        <div className="login-page__brand">
          {/* Pulsing AI Phone Visual */}
          <div className="ai-visual">
            <div className="ring" />
            <div className="ring" />
            <div className="ring" />
            <div className="ring" />
            <div className="ai-core">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
            </div>
          </div>

          {/* Animated Soundwave */}
          <div className="soundwave">
            {[...Array(12)].map((_, i) => (
              <div className="bar" key={i} />
            ))}
          </div>

          <h1 className="login-page__brand-title">
            AI-Powered<br />
            <span style={{ color: 'hsl(var(--brand))' }}>Voice Calling CRM</span>
          </h1>
          <p className="login-page__brand-desc mb-4">
            The AI coworker that calls, qualifies, and converts leads across your campaigns in real-time.
          </p>

          {/* Feature Badges */}
          <div className="feature-badges d-flex flex-column gap-2.5 mx-auto" style={{ maxWidth: '340px' }}>
            <div className="badge-item d-flex align-items-center gap-3 p-2.5 bg-white border rounded-3 text-start shadow-sm" style={{ border: '1px solid hsl(var(--border))' }}>
              <div className="badge-icon orange d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(255, 144, 19, 0.08)', color: 'hsl(var(--brand))' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </div>
              <span className="badge-text" style={{ fontSize: '0.775rem', fontWeight: 600, color: 'hsl(var(--text))' }}>AI-driven outbound campaigns</span>
            </div>
            <div className="badge-item d-flex align-items-center gap-3 p-2.5 bg-white border rounded-3 text-start shadow-sm" style={{ border: '1px solid hsl(var(--border))' }}>
              <div className="badge-icon cyan d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(6, 182, 212, 0.08)', color: '#06B6D4' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </div>
              <span className="badge-text" style={{ fontSize: '0.775rem', fontWeight: 600, color: 'hsl(var(--text))' }}>Auto-schedule appointments</span>
            </div>
            <div className="badge-item d-flex align-items-center gap-3 p-2.5 bg-white border rounded-3 text-start shadow-sm" style={{ border: '1px solid hsl(var(--border))' }}>
              <div className="badge-icon violet d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(139, 92, 246, 0.08)', color: '#8B5CF6' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="20" x2="18" y2="10" />
                  <line x1="12" y1="20" x2="12" y2="4" />
                  <line x1="6" y1="20" x2="6" y2="14" />
                </svg>
              </div>
              <span className="badge-text" style={{ fontSize: '0.775rem', fontWeight: 600, color: 'hsl(var(--text))' }}>Real-time dashboard analytics</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Panel: Sign In Form */}
      <div className="login-page__right">
        <div className="login-card">
          <div className="d-flex flex-column align-items-center mb-4">
            <img src="/logo.png" alt="Alpever Logo" style={{ width: '42px', height: '42px', objectFit: 'cover', borderRadius: '8px', border: '1px solid hsl(var(--border))', marginBottom: '8px' }} />
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>Alpever <span style={{ color: 'hsl(var(--brand))' }}>CRM</span></h3>
            <p className="text-secondary small mt-1 mb-0">Sign in to your account.</p>
          </div>

          {error && (
            <div className="alert alert-danger d-flex align-items-center gap-2 mb-3 py-2 px-3" style={{ fontSize: '0.8rem', borderRadius: '6px' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="login-form">
            <div className="form-group mb-3">
              <label className="form-label" htmlFor="email-input">Email Address</label>
              <input
                type="email"
                id="email-input"
                className="form-control"
                placeholder="lokesh@alpever.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                required
              />
            </div>

            <div className="form-group mb-3">
              <label className="form-label" htmlFor="password-input">Password</label>
              <div className="position-relative d-flex align-items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password-input"
                  className="form-control w-100"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="position-absolute end-0 border-0 bg-transparent text-secondary p-0 me-3 d-flex align-items-center"
                  style={{ cursor: 'pointer' }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                      <line x1="1" y1="1" x2="23" y2="23"></line>
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div className="d-flex justify-content-between align-items-center mb-4">
              <div className="form-check">
                <input type="checkbox" className="form-check-input" id="rememberMe" style={{ cursor: 'pointer' }} />
                <label className="form-check-label text-secondary small" htmlFor="rememberMe" style={{ cursor: 'pointer', userSelect: 'none' }}>
                  Remember me
                </label>
              </div>
              <a href="#forgot" className="small fw-bold text-decoration-none" style={{ color: '#EE5C06' }} onClick={(e) => { e.preventDefault(); alert('Please contact system administrator to reset password.'); }}>
                Forgot password?
              </a>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="glass-btn-primary w-100 d-flex align-items-center justify-content-center gap-2"
              style={{ height: '38px', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 600 }}
            >
              {loading ? (
                <>
                  <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Access Console</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default Login;
