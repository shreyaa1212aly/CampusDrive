import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  FolderOpen,
  HardDrive,
  History,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  Shield,
  Upload,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import UploadDropzone from '../vault/UploadDropzone.jsx';

const PRIMARY_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/files', label: 'My Files', icon: FolderOpen },
  { to: '/versions', label: 'Version History', icon: History },
  { to: '/shares', label: 'Shared Links', icon: Link2 },
  { to: '/activity', label: 'Activity Logs', icon: Activity },
  { to: '/members', label: 'Workspace Members', icon: Users },
  { to: '/usage', label: 'Storage Usage', icon: HardDrive },
  { to: '/settings', label: 'Settings', icon: Settings }
];

const WORKSPACE_LINKS = [
  { to: '/workspaces/new', label: 'Create Workspace', icon: PlusCircle },
  { to: '/workspaces/join', label: 'Join Workspace', icon: UserPlus }
];

function SidebarContent({ onNavigate }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '1.25rem' }}>
      <Link
        to="/dashboard"
        onClick={onNavigate}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.7rem',
          padding: '0.35rem 0.5rem'
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '11px',
            display: 'grid',
            placeItems: 'center',
            background: 'var(--gradient-iridescent)',
            boxShadow: '0 8px 20px -6px rgba(56, 189, 248, 0.55)',
            color: '#fff',
            flexShrink: 0
          }}
        >
          <Shield size={19} aria-hidden="true" />
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '-0.02em' }}>
            CampusDrive
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            ABES Cloud File Vault
          </div>
        </div>
      </Link>

      <nav aria-label="Primary" style={{ flex: 1 }}>
        <ul className="sidebar-nav-list">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={onNavigate}
                  className={({ isActive }) => `sidebar-nav-link ${isActive ? 'active' : ''}`}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>

        <div
          style={{
            marginTop: '1.25rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-hairline)'
          }}
        >
          <div
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--text-subtle)',
              paddingInline: '0.85rem',
              marginBottom: '0.45rem'
            }}
          >
            Workspaces
          </div>
          <ul className="sidebar-nav-list">
            {WORKSPACE_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) => `sidebar-nav-link ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      <div
        className="glass-panel"
        style={{
          padding: '0.75rem 0.85rem',
          fontSize: '0.76rem',
          color: 'var(--text-muted)'
        }}
      >
        <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.15rem' }}>
          Tenant Isolation Active
        </div>
        <div>15 MB quota · 3 versions · 10m shares</div>
      </div>
    </div>
  );
}

export default function AppShell({ children, onFileUploaded }) {
  const { user, memberships, activeTenantId, activeTenant, switchTenant, signOut } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const drawerRef = useRef(null);
  const uploadDialogRef = useRef(null);
  const drawerId = useId();
  const switcherId = useId();
  const uploadTitleId = useId();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    if (drawerOpen && !drawer.open) {
      drawer.showModal();
    } else if (!drawerOpen && drawer.open) {
      drawer.close();
    }
  }, [drawerOpen]);

  useEffect(() => {
    const dialog = uploadDialogRef.current;
    if (!dialog) return;
    if (uploadOpen && !dialog.open) {
      dialog.showModal();
    } else if (!uploadOpen && dialog.open) {
      dialog.close();
    }
  }, [uploadOpen]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      addToast({ type: 'info', title: 'Signed out', message: 'You have been signed out of CampusDrive.' });
      navigate('/login', { replace: true });
    } catch (err) {
      addToast({ type: 'error', title: 'Sign out failed', message: err?.message || 'Unable to sign out.' });
    } finally {
      setSigningOut(false);
    }
  }

  function handleUploaded(result) {
    window.dispatchEvent(new CustomEvent('campusdrive:file-uploaded', { detail: result }));
    onFileUploaded?.(result);
    setUploadOpen(false);
  }

  const roleBadgeClass = activeTenant?.role === 'owner' ? 'badge-violet' : 'badge-cyan';
  const typeBadgeClass = activeTenant?.type === 'department' ? 'badge-emerald' : 'badge-cyan';

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <aside className="app-sidebar" aria-label="Workspace navigation">
        <SidebarContent />
      </aside>

      <div className="app-main-wrap">
        <header className="app-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls={drawerId}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={18} aria-hidden="true" />
            </button>

            {activeTenant ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: '0.975rem', overflowWrap: 'anywhere' }}>
                  {activeTenant.name}
                </span>
                <span className={`badge ${typeBadgeClass}`} style={{ textTransform: 'capitalize' }}>
                  {activeTenant.type}
                </span>
              </div>
            ) : (
              <span style={{ fontWeight: 700 }}>CampusDrive</span>
            )}

            {memberships.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <label htmlFor={switcherId} className="visually-hidden">
                  Switch active workspace
                </label>
                <select
                  id={switcherId}
                  className="input topbar-workspace-select"
                  value={activeTenantId || ''}
                  onChange={(e) => switchTenant(e.target.value)}
                >
                  {memberships.map((m) => (
                    <option key={m.tenantId} value={m.tenantId}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {activeTenant && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setUploadOpen(true)}
              >
                <Upload size={15} aria-hidden="true" />
                <span>Quick Upload</span>
              </button>
            )}

            {user?.email && (
              <div className="glass-panel topbar-user-pill">
                <span style={{ color: 'var(--text-secondary)', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.email}
                </span>
                {activeTenant?.role && (
                  <span className={`badge ${roleBadgeClass}`} style={{ textTransform: 'capitalize' }}>
                    {activeTenant.role}
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleSignOut}
              disabled={signingOut}
              aria-label="Sign out"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>{signingOut ? 'Signing out…' : 'Sign Out'}</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="app-content">
          {children}
        </main>
      </div>

      <dialog
        ref={drawerRef}
        id={drawerId}
        className="nav-drawer-dialog"
        aria-label="Mobile navigation drawer"
        onCancel={(e) => {
          e.preventDefault();
          setDrawerOpen(false);
        }}
        onClick={(e) => {
          if (e.target === drawerRef.current) {
            setDrawerOpen(false);
          }
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            autoFocus
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <SidebarContent onNavigate={() => setDrawerOpen(false)} />
        {user?.email && (
          <div
            className="glass-panel"
            style={{
              marginTop: '0.85rem',
              padding: '0.65rem 0.85rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              fontSize: '0.78rem'
            }}
          >
            <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.email}
            </span>
            {activeTenant?.role && (
              <span className={`badge ${roleBadgeClass}`} style={{ textTransform: 'capitalize', flexShrink: 0 }}>
                {activeTenant.role}
              </span>
            )}
          </div>
        )}
      </dialog>

      <dialog
        ref={uploadDialogRef}
        className="glass-dialog"
        aria-labelledby={uploadTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setUploadOpen(false);
        }}
        onClose={() => {
          if (uploadDialogRef.current) uploadDialogRef.current.returnValue = '';
        }}
      >
        <div className="glass-dialog-header">
          <div>
            <h1 id={uploadTitleId} style={{ fontSize: '1.125rem', fontWeight: 700 }}>
              Quick Upload to {activeTenant?.name || 'Workspace'}
            </h1>
            <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Uploads are SHA-256 deduplicated and count toward your 15 MB tenant quota.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            autoFocus
            onClick={() => setUploadOpen(false)}
            aria-label="Close upload modal"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="glass-dialog-body">
          <UploadDropzone onUploaded={handleUploaded} compact />
        </div>
      </dialog>
    </div>
  );
}
