import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Database,
  FileCheck2,
  GitBranch,
  Layers,
  Lock,
  Shield,
  Sparkles,
  Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getHealth } from '../services/vaultApi.js';
import { DEFAULT_SYSTEM_CONFIG } from '../components/common/formatters.js';

export default function LandingPage() {
  const { token, memberships, systemConfig } = useAuth();
  const [health, setHealth] = useState(null);

  const cfg = systemConfig || DEFAULT_SYSTEM_CONFIG;
  const extensionsLabel = (cfg.allowedExtensions || DEFAULT_SYSTEM_CONFIG.allowedExtensions)
    .filter((ext) => ext !== 'jpeg')
    .map((ext) => ext.toUpperCase())
    .join(' · ');

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((res) => {
        if (!cancelled) setHealth(res);
      })
      .catch(() => {
        // Non-blocking health badge
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dashboardTarget = memberships.length > 0 ? '/dashboard' : '/workspaces/new';

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header
        style={{
          position: 'sticky',
          insetBlockStart: 0,
          zIndex: 20,
          background: 'rgba(6, 9, 19, 0.72)',
          backdropFilter: 'blur(18px)',
          borderBottom: '1px solid var(--border-hairline)'
        }}
      >
        <div
          style={{
            maxWidth: '1220px',
            marginInline: 'auto',
            padding: '0.85rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap'
          }}
        >
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '11px',
                display: 'grid',
                placeItems: 'center',
                background: 'var(--gradient-iridescent)',
                color: '#fff'
              }}
            >
              <Shield size={19} aria-hidden="true" />
            </div>
            <div>
              <span style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '-0.02em' }}>
                CampusDrive
              </span>
              <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                ABES Engineering College · Problem {cfg.problemNumber ?? 3}
              </span>
            </div>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {health?.problem && (
              <span className="badge badge-emerald">
                API Online · Problem #{health.problem}
              </span>
            )}
            {token ? (
              <Link to={dashboardTarget} className="btn btn-primary btn-sm">
                Go to Dashboard
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Sign In
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main
        style={{
          flex: 1,
          width: '100%',
          maxWidth: '1220px',
          marginInline: 'auto',
          padding: '3.25rem 1.5rem 4rem'
        }}
      >
        <section style={{ textAlign: 'center', maxWidth: '820px', marginInline: 'auto', minWidth: 0 }}>
          <div style={{ display: 'inline-flex', maxWidth: '100%', marginBottom: '1.25rem' }}>
            <span
              className="badge badge-cyan badge-wrap"
              style={{ padding: '0.35rem 0.9rem', fontSize: '0.8rem' }}
            >
              <Sparkles size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>Cloud Hackathon 2026 · Multi-Tenant Campus Cloud Vault</span>
            </span>
          </div>

          <h1
            style={{
              fontSize: 'clamp(2.1rem, 4.8vw, 3.6rem)',
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: '-0.03em'
            }}
          >
            Isolated Cloud Storage for{' '}
            <span className="text-iridescent">ABES Clubs &amp; Departments</span>
          </h1>

          <p
            style={{
              marginTop: '1.25rem',
              fontSize: 'clamp(1rem, 1.5vw, 1.15rem)',
              color: 'var(--text-secondary)',
              maxWidth: '62ch',
              marginInline: 'auto'
            }}
          >
            Store official documents, designs, and reports inside tenant-isolated vaults with
            SHA-256 content deduplication, automatic 3-version retention, and 10-minute expiring
            share links.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: '0.85rem',
              marginTop: '2rem'
            }}
          >
            {token ? (
              <Link to={dashboardTarget} className="btn btn-primary btn-lg">
                Go to Dashboard
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link to="/register" className="btn btn-primary btn-lg">
                  Create Account
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link to="/login" className="btn btn-secondary btn-lg">
                  Sign In to Vault
                </Link>
              </>
            )}
          </div>
        </section>

        {/* Live System Parameters Strip */}
        <section
          aria-label="Centralized system parameters"
          style={{
            marginTop: '3rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '1rem'
          }}
        >
          <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: 'var(--accent-cyan)', fontSize: '0.82rem', fontWeight: 600 }}>
              <Database size={16} aria-hidden="true" />
              Tenant Quota
            </div>
            <div className="tabular" style={{ fontSize: '1.65rem', fontWeight: 800, marginTop: '0.35rem' }}>
              {cfg.quotaMb} MB
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Enforced strictly per club or department
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: 'var(--accent-violet)', fontSize: '0.82rem', fontWeight: 600 }}>
              <Clock size={16} aria-hidden="true" />
              Share-Link Expiry
            </div>
            <div className="tabular" style={{ fontSize: '1.65rem', fontWeight: 800, marginTop: '0.35rem' }}>
              {cfg.shareExpiryMinutes} min
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Auto-expires to HTTP 410 GONE
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: 'var(--accent-emerald)', fontSize: '0.82rem', fontWeight: 600 }}>
              <GitBranch size={16} aria-hidden="true" />
              Versions Retained
            </div>
            <div className="tabular" style={{ fontSize: '1.65rem', fontWeight: 800, marginTop: '0.35rem' }}>
              {cfg.maxVersionsKept} versions
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Older versions pruned from DB &amp; Storage
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: 'var(--accent-amber)', fontSize: '0.82rem', fontWeight: 600 }}>
              <FileCheck2 size={16} aria-hidden="true" />
              Allowed File Types
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.5rem' }}>
              {extensionsLabel}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Extension + MIME + magic-byte verified
            </div>
          </div>
        </section>

        {/* Architecture Highlights */}
        <section aria-label="Architecture highlights" style={{ marginTop: '3rem' }}>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, marginBottom: '1rem', textAlign: 'center' }}>
            Engineered for Multi-Tenant Security &amp; Zero-Waste Storage
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              gap: '1rem'
            }}
          >
            <article className="glass-card glass-card-interactive" style={{ padding: '1.4rem' }}>
              <Lock size={22} style={{ color: 'var(--accent-cyan)', marginBottom: '0.75rem' }} aria-hidden="true" />
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Strict Tenant Boundary
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                Every request requires a verified Supabase JWT and an <code>X-Tenant-Id</code>{' '}
                membership check. Cross-tenant access always fails with <code>403 TENANT_ACCESS_DENIED</code>.
              </p>
            </article>

            <article className="glass-card glass-card-interactive" style={{ padding: '1.4rem' }}>
              <Layers size={22} style={{ color: 'var(--accent-violet)', marginBottom: '0.75rem' }} aria-hidden="true" />
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                SHA-256 Deduplication
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                Identical file contents uploaded within a workspace share a single physical object
                in private Supabase Storage using reference-counted blobs.
              </p>
            </article>

            <article className="glass-card glass-card-interactive" style={{ padding: '1.4rem' }}>
              <Users size={22} style={{ color: 'var(--accent-emerald)', marginBottom: '0.75rem' }} aria-hidden="true" />
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Owner &amp; Member Governance
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                Club presidents and department leads issue invite codes, rotate access keys, and
                inspect full upload, download, share, restore, and delete audit trails.
              </p>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}
