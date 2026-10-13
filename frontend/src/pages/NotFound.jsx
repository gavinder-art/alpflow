import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

function NotFound() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const handleGoBack = () => {
    if (user) {
      navigate('/dashboard');
    } else {
      navigate('/');
    }
  };

  return (
    <div className="w-100 d-flex flex-column justify-content-center align-items-center min-vh-100" style={{ background: '#ffffff', color: '#161616', fontFamily: 'Outfit, sans-serif' }}>
      <div className="text-center" style={{ maxWidth: '400px', padding: '20px' }}>

        {/* 404 Visual Icon */}
        <div className="login-logo-box mb-4 d-inline-flex align-items-center justify-content-center" >
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>

        <h1 className="mb-2" style={{ fontSize: '4rem', fontWeight: '800', color: '#161616' }}>
          404
        </h1>
        <h3 className="mb-3" style={{ fontSize: '1.5rem', fontWeight: '600', color: '#4b5563' }}>
          Page <span style={{ color: '#EF4444' }}>Not Found</span>
        </h3>
        <p className="mb-4 text-muted" style={{ fontSize: '0.95rem', lineHeight: '1.5' }}>
          The page you are looking for does not exist or has been moved.
        </p>

        <button
          onClick={handleGoBack}
          className="btn btn-dark px-4 py-2"
          style={{ borderRadius: '6px', fontSize: '0.9rem', fontWeight: '500' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          {user ? ' Go to Dashboard' : ' Go to Login'}
        </button>
      </div>
    </div>
  );
}

export default NotFound;
