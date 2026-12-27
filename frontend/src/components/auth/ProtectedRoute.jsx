import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

export default function ProtectedRoute({ children, requireTenant = true }) {
  const { loading, token, memberships } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading workspace"
        style={{
          minHeight: '60vh',
          display: 'grid',
          placeItems: 'center',
          padding: '2rem'
        }}
      >
        <div
          className="glass-card"
          style={{
            width: '100%',
            maxWidth: '28rem',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.875rem'
          }}
        >
          <div className="skeleton" style={{ height: '1.5rem', width: '55%' }} />
          <div className="skeleton" style={{ height: '1rem', width: '90%' }} />
          <div className="skeleton" style={{ height: '1rem', width: '75%' }} />
          <span className="sr-only">Loading your CampusDrive session...</span>
        </div>
      </div>
    );
  }

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (requireTenant && memberships.length === 0) {
    return <Navigate to="/workspaces/new" replace state={{ from: location }} />;
  }

  return children;
}
