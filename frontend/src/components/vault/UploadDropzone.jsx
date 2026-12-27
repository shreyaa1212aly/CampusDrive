import { useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, UploadCloud } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { uploadFile } from '../../services/vaultApi.js';
import {
  DEFAULT_SYSTEM_CONFIG,
  formatBytes,
  formatExactBytes,
  getExtension
} from '../common/formatters.js';

export default function UploadDropzone({ onUploaded, compact = false }) {
  const { token, activeTenantId, systemConfig } = useAuth();
  const { addToast } = useToast();
  const inputRef = useRef(null);
  const inputId = useId();

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [errorState, setErrorState] = useState(null);
  const [lastUploadInfo, setLastUploadInfo] = useState(null);

  const allowedExtensions =
    systemConfig?.allowedExtensions || DEFAULT_SYSTEM_CONFIG.allowedExtensions;
  const acceptString = allowedExtensions.map((ext) => `.${ext}`).join(',');

  function validateFile(file) {
    if (!file) return 'Please select a file to upload.';
    if (file.size <= 0) {
      return 'Empty files (0 bytes) cannot be uploaded.';
    }
    const ext = getExtension(file.name);
    if (!allowedExtensions.includes(ext)) {
      return `Unsupported file extension ".${ext || 'unknown'}". Allowed types: ${allowedExtensions.map((e) => e.toUpperCase()).join(', ')}.`;
    }
    return null;
  }

  async function processUpload(file) {
    if (!file || uploading) return;
    setErrorState(null);
    setLastUploadInfo(null);

    const validationError = validateFile(file);
    if (validationError) {
      setErrorState({ title: 'Invalid file type', message: validationError });
      return;
    }

    if (!token || !activeTenantId) {
      setErrorState({
        title: 'Workspace required',
        message: 'Select an active workspace before uploading files.'
      });
      return;
    }

    setUploading(true);
    setProgress(0);
    setSelectedFileName(file.name);

    try {
      const result = await uploadFile(token, activeTenantId, file, (pct) => {
        setProgress(pct);
      });

      const versionNum = result?.version?.versionNumber ?? result?.file?.currentVersionNumber ?? 1;
      const deduplicated = Boolean(result?.deduplicated);

      setLastUploadInfo({
        fileName: result?.file?.name || file.name,
        versionNumber: versionNum,
        deduplicated
      });

      addToast({
        type: 'success',
        title: deduplicated ? 'Uploaded (Deduplicated)' : 'File uploaded',
        message: `${file.name} saved as v${versionNum}${deduplicated ? ' — reused existing content blob' : ''}.`
      });

      onUploaded?.(result);
    } catch (err) {
      if (err?.status === 413 || err?.code === 'QUOTA_EXCEEDED') {
        const d = err?.details || {};
        setErrorState({
          title: 'Storage quota exceeded (413 QUOTA_EXCEEDED)',
          message: err?.message || 'Uploading this file exceeds your 15 MB workspace quota.',
          quotaDetails: {
            usedBytes: d.usedBytes,
            quotaBytes: d.quotaBytes,
            incomingBytes: d.incomingBytes ?? file.size,
            remainingBytes: d.remainingBytes,
            excessBytes: d.excessBytes
          }
        });
      } else {
        setErrorState({
          title: 'Upload failed',
          message: err?.message || 'Unable to upload file to workspace.'
        });
      }

      addToast({
        type: 'error',
        title: err?.code === 'QUOTA_EXCEEDED' ? 'Quota exceeded' : 'Upload failed',
        message: err?.message || 'Upload failed.'
      });
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (file) {
      processUpload(file);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      processUpload(file);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div
        className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
        style={{ padding: compact ? '1.35rem 1rem' : '2rem 1.25rem' }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={acceptString}
          className="visually-hidden"
          onChange={handleFileChange}
          disabled={uploading}
        />

        <div
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            display: 'grid',
            placeItems: 'center',
            background: 'var(--gradient-iridescent-soft)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: 'var(--accent-cyan)'
          }}
        >
          <UploadCloud size={24} aria-hidden="true" />
        </div>

        <div>
          <p style={{ fontWeight: 700, fontSize: '0.975rem' }}>
            {uploading ? `Uploading ${selectedFileName}…` : 'Drop a file here or browse from your device'}
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.825rem', marginTop: '0.25rem' }}>
            Allowed: {allowedExtensions.map((e) => e.toUpperCase()).join(', ')} · Max tenant vault:{' '}
            {systemConfig?.quotaMb ?? DEFAULT_SYSTEM_CONFIG.quotaMb} MB · Keeps latest{' '}
            {systemConfig?.maxVersionsKept ?? DEFAULT_SYSTEM_CONFIG.maxVersionsKept} versions
          </p>
        </div>

        <label
          htmlFor={inputId}
          className="btn btn-primary"
          style={{ cursor: uploading ? 'not-allowed' : 'pointer', opacity: uploading ? 0.65 : 1 }}
        >
          <FileUp size={16} aria-hidden="true" />
          {uploading ? `Uploading ${progress}%` : 'Choose file'}
        </label>

        {uploading && (
          <div style={{ width: 'min(100%, 380px)', marginTop: '0.35rem' }}>
            <div
              className="quota-track"
              role="progressbar"
              aria-label="File upload progress"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="quota-fill" style={{ width: `${progress}%` }} />
            </div>
            <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
              {progress}% uploaded
            </div>
          </div>
        )}
      </div>

      {lastUploadInfo && !errorState && (
        <div className="alert-banner alert-banner-success" role="status">
          <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
          <div>
            <strong>{lastUploadInfo.fileName}</strong> uploaded as{' '}
            <span className="badge badge-emerald" style={{ marginInline: '0.2rem' }}>
              v{lastUploadInfo.versionNumber}
            </span>
            {lastUploadInfo.deduplicated && (
              <span style={{ color: 'var(--text-secondary)' }}>
                {' '}— SHA-256 deduplicated (0 extra storage bytes used).
              </span>
            )}
          </div>
        </div>
      )}

      {errorState && (
        <div className="alert-banner alert-banner-error" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, marginBottom: '0.2rem' }}>{errorState.title}</div>
            <div>{errorState.message}</div>
            {errorState.quotaDetails && (
              <dl
                className="mono tabular"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '0.5rem',
                  marginTop: '0.7rem',
                  padding: '0.65rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'rgba(6, 9, 19, 0.55)',
                  border: '1px solid rgba(251, 113, 133, 0.28)',
                  fontSize: '0.76rem'
                }}
              >
                {errorState.quotaDetails.usedBytes !== undefined && (
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Used</dt>
                    <dd>{formatExactBytes(errorState.quotaDetails.usedBytes)}</dd>
                  </div>
                )}
                {errorState.quotaDetails.quotaBytes !== undefined && (
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Quota</dt>
                    <dd>{formatExactBytes(errorState.quotaDetails.quotaBytes)}</dd>
                  </div>
                )}
                {errorState.quotaDetails.remainingBytes !== undefined && (
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Remaining</dt>
                    <dd>{formatExactBytes(errorState.quotaDetails.remainingBytes)}</dd>
                  </div>
                )}
                {errorState.quotaDetails.incomingBytes !== undefined && (
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Incoming File</dt>
                    <dd>{formatBytes(errorState.quotaDetails.incomingBytes)} ({formatExactBytes(errorState.quotaDetails.incomingBytes)})</dd>
                  </div>
                )}
                {errorState.quotaDetails.excessBytes !== undefined && (
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Over Quota By</dt>
                    <dd style={{ color: '#fda4af', fontWeight: 700 }}>
                      {formatExactBytes(errorState.quotaDetails.excessBytes)}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
