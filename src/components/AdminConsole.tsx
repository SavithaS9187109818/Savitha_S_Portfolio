import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Check,
  CheckCircle2,
  CodeXml,
  Copy,
  Download,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  LockKeyhole,
  LogOut,
  Mail,
  Music,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { DEFAULT_AVATAR_URL } from '../defaultData';
import type {
  ContactSubmission,
  PortfolioData,
  StorageMode,
  UploadedFileMeta,
} from '../types';
import {
  compressImageToDataUrl,
  getProfileCustomFields,
  getProfileEmails,
  getProfilePhones,
  isImageFile,
  promoteFieldToPrimary,
  readFileAsDataUrl,
  syncProfileFields,
} from '../utils/helpers';
import {
  deleteCachedFile,
  deleteCachedSubmission,
  isJsonResponse,
  loadCachedSubmissions,
  replaceCachedSubmissions,
  saveCachedFile,
  saveCachedPortfolio,
} from '../utils/storage';

type AdminTab =
  | 'profile'
  | 'experience'
  | 'projects'
  | 'skills'
  | 'education'
  | 'gallery'
  | 'inbox';

interface AdminStatusPayload {
  needsSetup: boolean;
  envManaged: boolean;
  hasRecoveryKey: boolean;
  hasStoredRecovery?: boolean;
  hasEnvRecovery?: boolean;
  authenticated: boolean;
  storageMode: StorageMode;
}

interface ExtraAdminLogin {
  id: string;
  label: string;
  createdAt: string;
}

interface AdminConsoleProps {
  data: PortfolioData;
  uploadedFiles: UploadedFileMeta[];
  token: string | null;
  storageMode: StorageMode | null;
  onTokenChange: (token: string | null) => void;
  onStorageModeChange: (mode: StorageMode | null) => void;
  onBackToPortfolio: () => void;
  onRefreshUploads: () => Promise<void>;
  onUpdateDataLocally: (next: PortfolioData) => void;
}

export function AdminConsole({
  data,
  uploadedFiles,
  token,
  storageMode,
  onTokenChange,
  onStorageModeChange,
  onBackToPortfolio,
  onRefreshUploads,
  onUpdateDataLocally,
}: AdminConsoleProps) {
  const [passcode, setPasscode] = useState('');
  const [setupRecoveryKey, setSetupRecoveryKey] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);
  const [authStatus, setAuthStatus] = useState<AdminStatusPayload | null>(null);
  const [authError, setAuthError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [securityOpen, setSecurityOpen] = useState(false);
  const [securityPasscode, setSecurityPasscode] = useState('');
  const [securityConfirmPasscode, setSecurityConfirmPasscode] = useState('');
  const [securityRecoveryKey, setSecurityRecoveryKey] = useState('');
  const [securitySaving, setSecuritySaving] = useState(false);
  const [securityError, setSecurityError] = useState('');
  const [securityCopied, setSecurityCopied] = useState(false);
  const [extraLogins, setExtraLogins] = useState<ExtraAdminLogin[]>([]);
  const [extraLoginLabel, setExtraLoginLabel] = useState('');
  const [extraLoginPasscode, setExtraLoginPasscode] = useState('');
  const [extraLoginBusy, setExtraLoginBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('profile');
  const [draft, setDraft] = useState<PortfolioData>(data);
  const [submissions, setSubmissions] = useState<ContactSubmission[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [toast, setToast] = useState<string | null>(null);
  const [syncUrl, setSyncUrl] = useState<string | null>(null);
  const [syncQr, setSyncQr] = useState<string | null>(null);
  const [syncCopied, setSyncCopied] = useState(false);

  const baselineRef = useRef(JSON.stringify(data));
  const draftRef = useRef(draft);
  const autoSaveTimerRef = useRef<number | null>(null);
  const tokenRef = useRef(token);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    const incoming = JSON.stringify(data);
    const hasUnsaved = JSON.stringify(draftRef.current) !== baselineRef.current;
    if (incoming !== baselineRef.current && !hasUnsaved && saveState !== 'saving') {
      baselineRef.current = incoming;
      setDraft(data);
    }
  }, [data, saveState]);

  useEffect(() => {
    if (token) return;
    fetch('/api/admin/status', { cache: 'no-store' })
      .then((res) => (isJsonResponse(res) ? (res.json() as Promise<AdminStatusPayload>) : null))
      .then((status) => {
        if (status) {
          setAuthStatus(status);
          if (status.storageMode) onStorageModeChange(status.storageMode);
        }
      })
      .catch(() => {
        // fallback handled at submit
      });
  }, [token, onStorageModeChange]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4500);
  };

  const loadInbox = useCallback(async (authToken: string) => {
    setLoadingInbox(true);
    try {
      let list: ContactSubmission[] | null = null;
      try {
        const res = await fetch('/api/admin/submissions', {
          headers: { Authorization: `Bearer ${authToken}` },
          cache: 'no-store',
        });
        if (isJsonResponse(res)) {
          const remote = (await res.json()) as ContactSubmission[];
          list = [...remote];
          await replaceCachedSubmissions(remote);
        }
      } catch {
        // fallback to offline cache below
      }
      if (!list) {
        list = [...(await loadCachedSubmissions())];
      }
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setSubmissions(list);
    } finally {
      setLoadingInbox(false);
    }
  }, []);

  const loadSecurityInfo = useCallback(async (authToken: string) => {
    try {
      const res = await fetch('/api/admin/security', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (!isJsonResponse(res)) return;
      const json = (await res.json()) as {
        ok?: boolean;
        envManaged?: boolean;
        hasRecoveryKey?: boolean;
        hasStoredRecovery?: boolean;
        extraLogins?: ExtraAdminLogin[];
      };
      if (json.ok) {
        if (Array.isArray(json.extraLogins)) {
          setExtraLogins(json.extraLogins);
        }
        setAuthStatus((prev) =>
          prev
            ? {
                ...prev,
                envManaged: Boolean(json.envManaged),
                hasRecoveryKey: Boolean(json.hasRecoveryKey),
                hasStoredRecovery: Boolean(json.hasStoredRecovery),
              }
            : prev
        );
      }
    } catch {
      // ignore background security info fetch errors
    }
  }, []);

  useEffect(() => {
    if (token) {
      loadInbox(token);
      loadSecurityInfo(token);
    }
  }, [token, loadInbox, loadSecurityInfo]);

  const generateRandomRecoveryKey = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const segment = () =>
      Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    return `SAVITHA-${segment()}-${segment()}`;
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setVerifying(true);
    try {
      const bodyPayload =
        showRecovery && authStatus?.needsSetup
          ? {
              action: 'claim',
              password: newPasscode,
              ...(setupRecoveryKey.trim() ? { recoveryKey: setupRecoveryKey.trim() } : {}),
            }
          : showRecovery
            ? { action: 'reset', recoveryKey, newPassword: newPasscode }
            : authStatus?.needsSetup
              ? {
                  action: 'claim',
                  password: passcode,
                  ...(setupRecoveryKey.trim() ? { recoveryKey: setupRecoveryKey.trim() } : {}),
                }
              : { action: 'login', password: passcode };

      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      if (isJsonResponse(res)) {
        const json = (await res.json()) as {
          token: string;
          storageMode?: StorageMode;
          hasRecoveryKey?: boolean;
        };
        if (json.storageMode) onStorageModeChange(json.storageMode);
        if (typeof json.hasRecoveryKey === 'boolean') {
          setAuthStatus((prev) =>
            prev
              ? { ...prev, needsSetup: false, hasRecoveryKey: json.hasRecoveryKey! }
              : {
                  needsSetup: false,
                  envManaged: false,
                  hasRecoveryKey: json.hasRecoveryKey!,
                  authenticated: true,
                  storageMode: json.storageMode || storageMode || 'file',
                }
          );
        }
        onTokenChange(json.token);
        setPasscode('');
        setSetupRecoveryKey('');
        setRecoveryKey('');
        setNewPasscode('');
        setShowRecovery(false);
        return;
      }

      if (res.status === 401) {
        setAuthError(
          showRecovery
            ? 'Invalid recovery key.'
            : authStatus?.envManaged
              ? 'Invalid passcode. Check ADMIN_PASSCODE in Vercel Environment Variables or use Password Reset with ADMIN_RECOVERY_KEY.'
              : 'Invalid passcode. Please check and try again, or use Password Reset above.'
        );
        return;
      }

      const errJson = (await res.json().catch(() => null)) as {
        error?: string;
        needsSetup?: boolean;
      } | null;
      if (errJson?.needsSetup) {
        setAuthStatus((prev) =>
          prev
            ? { ...prev, needsSetup: true }
            : {
                needsSetup: true,
                envManaged: false,
                hasRecoveryKey: false,
                authenticated: false,
                storageMode: storageMode || 'ephemeral',
              }
        );
      }
      setAuthError(
        errJson?.error ||
          (res.status >= 500
            ? 'Server API error (HTTP 500). Please redeploy the latest code to Vercel.'
            : 'Authentication service is unavailable.')
      );
    } catch {
      setAuthError('Unable to reach authentication server.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSecuritySave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenRef.current) return;
    setSecurityError('');

    const nextPass = securityPasscode.trim();
    const confirmPass = securityConfirmPasscode.trim();
    const nextRec = securityRecoveryKey.trim();

    if (!nextPass && !nextRec) {
      setSecurityError('Enter a new passcode or a recovery key to save.');
      return;
    }
    if (nextPass) {
      if (nextPass.length < 6) {
        setSecurityError('New passcode must be at least 6 characters.');
        return;
      }
      if (nextPass !== confirmPass) {
        setSecurityError('New passcode and confirmation do not match.');
        return;
      }
    }
    if (nextRec && nextRec.length < 6) {
      setSecurityError('Recovery key must be at least 6 characters.');
      return;
    }

    setSecuritySaving(true);
    try {
      const res = await fetch('/api/admin/security', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({
          ...(nextPass ? { newPassword: nextPass } : {}),
          ...(nextRec ? { recoveryKey: nextRec } : {}),
        }),
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        token?: string;
        hasRecoveryKey?: boolean;
        hasStoredRecovery?: boolean;
      } | null;
      if (!res.ok || !json?.ok) {
        setSecurityError(json?.error || 'Could not update security settings.');
        return;
      }
      if (json.token) {
        onTokenChange(json.token);
      }
      setAuthStatus((prev) =>
        prev
          ? {
              ...prev,
              hasRecoveryKey: Boolean(json.hasRecoveryKey),
              hasStoredRecovery: Boolean(json.hasStoredRecovery),
            }
          : prev
      );
      setSecurityPasscode('');
      setSecurityConfirmPasscode('');
      setSecurityRecoveryKey('');
      setSecurityOpen(false);
      showToast('Admin security settings updated.');
    } catch {
      setSecurityError('Unable to reach server.');
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleAddExtraLogin = async () => {
    if (!tokenRef.current) return;
    setSecurityError('');
    const pass = extraLoginPasscode.trim();
    const label = extraLoginLabel.trim() || 'Additional Login';

    if (pass.length < 6) {
      setSecurityError('Additional login passcode must be at least 6 characters.');
      return;
    }

    setExtraLoginBusy(true);
    try {
      const res = await fetch('/api/admin/security', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({
          action: 'add-login',
          label,
          password: pass,
        }),
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        extraLogins?: ExtraAdminLogin[];
      } | null;
      if (!res.ok || !json?.ok) {
        setSecurityError(json?.error || 'Could not create additional login.');
        return;
      }
      if (Array.isArray(json.extraLogins)) {
        setExtraLogins(json.extraLogins);
      }
      setExtraLoginLabel('');
      setExtraLoginPasscode('');
      showToast(`Created additional login "${label}". Your existing passcode still works too.`);
    } catch {
      setSecurityError('Unable to reach server.');
    } finally {
      setExtraLoginBusy(false);
    }
  };

  const handleDeleteExtraLogin = async (id: string, label: string) => {
    if (!tokenRef.current) return;
    setSecurityError('');
    setExtraLoginBusy(true);
    try {
      const res = await fetch('/api/admin/security', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({
          action: 'delete-login',
          id,
        }),
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        extraLogins?: ExtraAdminLogin[];
      } | null;
      if (!res.ok || !json?.ok) {
        setSecurityError(json?.error || 'Could not remove additional login.');
        return;
      }
      if (Array.isArray(json.extraLogins)) {
        setExtraLogins(json.extraLogins);
      }
      showToast(`Removed additional login "${label}".`);
    } catch {
      setSecurityError('Unable to reach server.');
    } finally {
      setExtraLoginBusy(false);
    }
  };

  const handleLogout = () => {
    const t = tokenRef.current;
    if (t) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${t}` },
      }).catch(() => {});
    }
    onTokenChange(null);
  };

  const persistDraft = useCallback(
    async (nextDraft: PortfolioData, successMsg?: string) => {
      const authToken = tokenRef.current;
      if (!authToken) return;
      setSaving(true);
      setSaveState('saving');

      const sentDraftJson = JSON.stringify(nextDraft);
      const timestamped: PortfolioData = {
        ...nextDraft,
        updatedAt: new Date().toISOString(),
      };
      baselineRef.current = JSON.stringify(timestamped);
      onUpdateDataLocally(timestamped);
      await saveCachedPortfolio(timestamped, true);

      const bodyStr = JSON.stringify(timestamped);
      let mode = storageMode;
      let hasNewerEdits = false;
      try {
        const res = await fetch('/api/portfolio', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: bodyStr,
          keepalive: bodyStr.length < 60_000,
        });
        if (res.status === 401) {
          setAuthError('Admin session expired. Please unlock again to sync changes.');
          onTokenChange(null);
          return;
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          showToast(
            errJson?.error || 'Saved locally, but Upstash Redis sync failed. Check Redis credentials.'
          );
          return;
        }
        if (isJsonResponse(res)) {
          const rawSaved = (await res.json()) as PortfolioData & { storageMode?: StorageMode };
          if (rawSaved.storageMode) {
            mode = rawSaved.storageMode;
            onStorageModeChange(rawSaved.storageMode);
          }
          const { storageMode: _ignoredMode, ...saved } = rawSaved;
          hasNewerEdits = JSON.stringify(draftRef.current) !== sentDraftJson;
          if (saved.profile && !hasNewerEdits) {
            baselineRef.current = JSON.stringify(saved);
            onUpdateDataLocally(saved);
            await saveCachedPortfolio(saved, true);
          }
        }
      } catch {
        // offline local save still active
      } finally {
        setSaving(false);
        if (hasNewerEdits) {
          setSaveState('saving');
          if (autoSaveTimerRef.current !== null) {
            window.clearTimeout(autoSaveTimerRef.current);
          }
          autoSaveTimerRef.current = window.setTimeout(() => {
            void persistDraft(draftRef.current);
          }, 250);
        } else {
          setSaveState('saved');
          if (successMsg) {
            showToast(
              `${successMsg}${
                mode === 'cloud' ? ' Synced to Upstash Redis across all devices.' : ''
              }`
            );
          }
        }
      }
    },
    [onStorageModeChange, onTokenChange, onUpdateDataLocally, storageMode]
  );

  useEffect(() => {
    if (!token) return;
    if (JSON.stringify(draft) !== baselineRef.current) {
      setSaveState('saving');
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(() => {
        persistDraft(draftRef.current);
      }, 300);
      return () => {
        if (autoSaveTimerRef.current !== null) {
          window.clearTimeout(autoSaveTimerRef.current);
        }
      };
    }
  }, [draft, token, persistDraft]);

  useEffect(() => {
    if (!token) return;
    const onBeforeUnload = () => {
      if (JSON.stringify(draftRef.current) !== baselineRef.current) {
        persistDraft(draftRef.current);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      onBeforeUnload();
    };
  }, [token, persistDraft]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 500, 500, 0.82);
      const next = { ...draft, profile: { ...draft.profile, avatarUrl: dataUrl } };
      setDraft(next);
      await persistDraft(next, 'Profile avatar saved automatically.');
    } catch {
      showToast('Failed to process avatar image.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `savitha_portfolio_backup_${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as PortfolioData;
        if (parsed && parsed.profile) {
          setDraft(parsed);
          await persistDraft(parsed, 'Portfolio backup imported and saved.');
        } else {
          showToast('Invalid portfolio backup JSON.');
        }
      } catch {
        showToast('Could not parse backup JSON.');
      }
    };
    reader.readAsText(file);
  };

  const handleGenerateSyncLink = async () => {
    try {
      const encoded = btoa(encodeURIComponent(JSON.stringify(draft)));
      let generatedUrl = '';
      if (encoded.length <= 12000) {
        generatedUrl = `${window.location.origin}${window.location.pathname}?sync=${encoded}`;
      } else {
        const compact: PortfolioData = {
          ...draft,
          profile: {
            ...draft.profile,
            avatarUrl: draft.profile.avatarUrl.startsWith('data:')
              ? DEFAULT_AVATAR_URL
              : draft.profile.avatarUrl,
          },
          projects: draft.projects.map((p) => ({
            ...p,
            imageUrl: p.imageUrl?.startsWith('data:') ? undefined : p.imageUrl,
          })),
          gallery: (draft.gallery || []).filter((g) => !g.url.startsWith('data:')),
        };
        const compactEncoded = btoa(encodeURIComponent(JSON.stringify(compact)));
        generatedUrl = `${window.location.origin}${window.location.pathname}?sync=${compactEncoded}`;
        showToast(
          'Generated text & links Sync Link (use Export/Import JSON to move uploaded photos offline).'
        );
      }
      setSyncUrl(generatedUrl);
      if (generatedUrl.length <= 2400) {
        const qr = await QRCode.toDataURL(generatedUrl, {
          width: 160,
          margin: 1,
          color: { dark: '#818cf8', light: '#0c0c0e' },
        }).catch(() => null);
        setSyncQr(qr);
      } else {
        setSyncQr(null);
      }
    } catch {
      showToast('Portfolio data too large for URL encoding; use Export JSON backup.');
    }
  };

  const handleDeleteSubmission = async (id: string) => {
    if (!tokenRef.current) return;
    try {
      const res = await fetch(`/api/admin/submissions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenRef.current}` },
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        showToast(err?.error || 'Failed to delete inquiry on server.');
        return;
      }
    } catch {
      // continue local removal offline
    }
    await deleteCachedSubmission(id);
    setSubmissions((prev) => prev.filter((item) => item.id !== id));
    showToast('Inquiry deleted.');
  };

  const handleDeleteUploadedFile = async (filename: string) => {
    if (!tokenRef.current) return;
    try {
      const res = await fetch(`/api/downloads/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenRef.current}` },
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        showToast(err?.error || `Failed to remove ${filename}.`);
        return;
      }
    } catch {
      // continue local delete offline
    }
    await deleteCachedFile(filename);
    await onRefreshUploads();
    window.dispatchEvent(new Event('portfolio-files-updated'));
    showToast(`Removed ${filename}.`);
  };

  const handleProjectImageUpload = async (
    projectId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 1000, 750, 0.85);
      const next: PortfolioData = {
        ...draft,
        projects: draft.projects.map((p) => (p.id === projectId ? { ...p, imageUrl: dataUrl } : p)),
      };
      setDraft(next);
      await persistDraft(next, 'Project cover image updated.');
    } catch {
      showToast('Failed to upload project image.');
    }
  };

  const handleCvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Please choose a valid PDF file.');
      return;
    }
    if (!tokenRef.current) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await fetch('/api/upload-cv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ filename: file.name, base64Data: dataUrl }),
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        showToast(err?.error || 'Failed to upload CV PDF to server.');
        return;
      }
      await saveCachedFile({
        filename: file.name,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        url: dataUrl,
      });
      await onRefreshUploads();
      window.dispatchEvent(new Event('portfolio-files-updated'));
      showToast(`Uploaded CV "${file.name}" and synced across devices.`);
    } catch {
      showToast('Failed to upload CV PDF.');
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(mp3|wav|m4a|ogg|mpeg)$/i.test(file.name) && !file.type.startsWith('audio/')) {
      showToast('Please choose a valid audio file (MP3, WAV, M4A, OGG).');
      return;
    }
    if (!tokenRef.current) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await fetch('/api/upload-cv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ filename: file.name, base64Data: dataUrl }),
      });
      if (res.status === 401) {
        setAuthError('Admin session expired. Please unlock again.');
        onTokenChange(null);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        showToast(err?.error || 'Failed to upload audio track to server.');
        return;
      }
      await saveCachedFile({
        filename: file.name,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        url: dataUrl,
      });
      await onRefreshUploads();
      window.dispatchEvent(new Event('portfolio-files-updated'));
      showToast(`Uploaded audio track "${file.name}" and synced across devices.`);
    } catch {
      showToast('Failed to upload audio track.');
    }
  };

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const added = [];
      for (const file of files) {
        if (!isImageFile(file)) continue;
        const dataUrl = await compressImageToDataUrl(file, 900, 900, 0.8);
        added.push({
          id: `gal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url: dataUrl,
          title: file.name.replace(/\.[^/.]+$/, '') || 'Album Photo',
          caption: '',
          createdAt: new Date().toISOString(),
        });
      }
      if (added.length === 0) {
        showToast('Please choose valid image files.');
        return;
      }
      const next: PortfolioData = {
        ...draft,
        gallery: [...added, ...(draft.gallery || [])],
      };
      setDraft(next);
      await persistDraft(next, `Added ${added.length} photo(s) to gallery.`);
    } catch {
      showToast('Failed to upload gallery photos.');
    }
  };

  if (!token) {
    const needsSetup = Boolean(authStatus?.needsSetup && !showRecovery);
    return (
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-white/10 bg-[#0c0c0e]/95 p-8 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToPortfolio}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-mono text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
            <LockKeyhole className="h-5 w-5 text-indigo-400" />
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-100">Admin Console</h1>
            <p className="text-xs text-slate-400">
              {showRecovery
                ? 'Reset your Admin Console passcode using your Recovery Key or ADMIN_RECOVERY_KEY.'
                : needsSetup
                  ? 'First-time setup: choose a passcode (min 6 characters) and an optional backup recovery key.'
                  : 'Enter your passcode to manage portfolio sections, media, and contact inquiries.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#050506] p-1.5">
            <button
              type="button"
              onClick={() => {
                setShowRecovery(false);
                setAuthError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                !showRecovery
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <LockKeyhole className="h-3.5 w-3.5" />
              <span>Admin Login</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowRecovery(true);
                setAuthError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                showRecovery
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Password Reset</span>
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {showRecovery ? (
              authStatus?.needsSetup ? (
                <>
                  <p className="rounded-lg border border-teal-500/30 bg-teal-950/25 p-2.5 text-xs text-teal-200 leading-relaxed">
                    No admin passcode is set yet. Enter a new passcode below to set your password and
                    unlock Admin Console immediately.
                  </p>
                  <div className="space-y-1.5">
                    <label htmlFor="admin-new-passcode" className="block text-xs font-mono text-slate-400">
                      New Passcode (min 6 chars)
                    </label>
                    <input
                      id="admin-new-passcode"
                      type="password"
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      placeholder="Choose new passcode (min 6 chars)"
                      autoFocus
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm font-mono text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="reset-setup-recovery-key"
                        className="block text-xs font-mono text-slate-400"
                      >
                        Backup Recovery Key (Recommended)
                      </label>
                      <button
                        type="button"
                        onClick={() => setSetupRecoveryKey(generateRandomRecoveryKey())}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-teal-400 hover:text-teal-300 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Generate</span>
                      </button>
                    </div>
                    <input
                      id="reset-setup-recovery-key"
                      type="text"
                      value={setupRecoveryKey}
                      onChange={(e) => setSetupRecoveryKey(e.target.value)}
                      placeholder="Enter backup phrase (min 6 chars) or click Generate"
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-xs font-mono text-teal-200 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    />
                  </div>
                </>
              ) : (
                <>
                  {!authStatus?.hasRecoveryKey && (
                    <p className="rounded-lg border border-amber-500/35 bg-amber-950/30 p-2.5 text-xs text-amber-200 leading-relaxed">
                      No backup recovery key has been saved yet. Add{' '}
                      <code className="font-mono text-amber-100">ADMIN_RECOVERY_KEY</code> in Vercel{' '}
                      <strong>Settings → Environment Variables</strong> and redeploy, then enter it
                      below (or set <code className="font-mono text-amber-100">ADMIN_PASSCODE</code>).
                    </p>
                  )}
                  <div className="space-y-1.5">
                    <label htmlFor="admin-recovery-key" className="block text-xs font-mono text-slate-400">
                      Recovery Key
                    </label>
                    <input
                      id="admin-recovery-key"
                      type="password"
                      value={recoveryKey}
                      onChange={(e) => setRecoveryKey(e.target.value)}
                      placeholder="Enter your backup recovery key"
                      autoFocus
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm font-mono text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                  {!authStatus?.envManaged && (
                    <div className="space-y-1.5">
                      <label htmlFor="admin-new-passcode" className="block text-xs font-mono text-slate-400">
                        New Passcode (min 6 chars)
                      </label>
                      <input
                        id="admin-new-passcode"
                        type="password"
                        value={newPasscode}
                        onChange={(e) => setNewPasscode(e.target.value)}
                        placeholder="Choose new passcode"
                        className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm font-mono text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  )}
                </>
              )
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="admin-passcode" className="block text-xs font-mono text-slate-400">
                    {needsSetup ? 'Set Admin Passcode' : 'Passcode'}
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={needsSetup ? 'Create passcode (min 6 chars)' : 'Enter passcode'}
                    autoFocus
                    className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm font-mono text-slate-100 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
                {needsSetup && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="setup-recovery-key"
                        className="block text-xs font-mono text-slate-400"
                      >
                        Forgot-Passcode Recovery Key (Recommended)
                      </label>
                      <button
                        type="button"
                        onClick={() => setSetupRecoveryKey(generateRandomRecoveryKey())}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-teal-400 hover:text-teal-300 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Generate</span>
                      </button>
                    </div>
                    <input
                      id="setup-recovery-key"
                      type="text"
                      value={setupRecoveryKey}
                      onChange={(e) => setSetupRecoveryKey(e.target.value)}
                      placeholder="Enter backup phrase (min 6 chars) or click Generate"
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-xs font-mono text-teal-200 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    />
                  </div>
                )}
              </>
            )}

            {authError && (
              <p className="rounded-lg border border-red-900/40 bg-red-950/30 p-2.5 text-xs text-red-400">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 py-2.5 text-sm font-semibold text-white hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
            >
              {verifying
                ? 'Verifying...'
                : showRecovery
                  ? authStatus?.envManaged
                    ? 'Verify Recovery Key'
                    : 'Reset Password & Unlock'
                  : needsSetup
                    ? 'Save Passcode & Unlock'
                    : 'Admin Login'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const tabs: { id: AdminTab; label: string; icon: typeof User }[] = [
    { id: 'profile', label: 'Profile & Stats', icon: User },
    { id: 'experience', label: 'Experience', icon: Briefcase },
    { id: 'projects', label: 'Projects', icon: CodeXml },
    { id: 'skills', label: 'Skills', icon: FileText },
    { id: 'education', label: 'Education', icon: GraduationCap },
    { id: 'gallery', label: 'Gallery & CVs', icon: ImageIcon },
    { id: 'inbox', label: `Inbox (${submissions.length})`, icon: Inbox },
  ];

  const phones = getProfilePhones(draft.profile);
  const emails = getProfileEmails(draft.profile);
  const customFields = getProfileCustomFields(draft.profile);

  const updatePhones = (nextPhones: typeof phones) => {
    setDraft({
      ...draft,
      profile: syncProfileFields(draft.profile, nextPhones, emails, customFields),
    });
  };
  const updateEmails = (nextEmails: typeof emails) => {
    setDraft({
      ...draft,
      profile: syncProfileFields(draft.profile, phones, nextEmails, customFields),
    });
  };
  const updateCustomFields = (nextCustom: typeof customFields) => {
    setDraft({
      ...draft,
      profile: syncProfileFields(draft.profile, phones, emails, nextCustom),
    });
  };

  return (
    <div className="relative z-10 min-h-screen w-full overflow-x-hidden px-3 pt-4 pb-24 sm:px-6 sm:pt-6 md:px-8 md:pt-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0c0c0e]/90 px-4 py-3.5 backdrop-blur-md sm:gap-4 sm:px-5 sm:py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                if (autoSaveTimerRef.current !== null) {
                  window.clearTimeout(autoSaveTimerRef.current);
                  autoSaveTimerRef.current = null;
                }
                if (JSON.stringify(draft) !== baselineRef.current) {
                  await persistDraft(draft);
                }
                onBackToPortfolio();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
            <h1 className="text-lg font-bold text-slate-100">Admin Workspace</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateSyncLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5 text-teal-400" />
              <span>Sync Link</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-indigo-400" />
              <span>Export JSON</span>
            </button>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-teal-400" />
              <span>Import JSON</span>
              <input type="file" accept=".json" onChange={handleImportJson} className="sr-only" />
            </label>

            <button
              type="button"
              onClick={() => {
                const next = !securityOpen;
                setSecurityOpen(next);
                setSecurityError('');
                if (next && tokenRef.current) {
                  loadSecurityInfo(tokenRef.current);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                securityOpen
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
              <span>Password Reset</span>
            </button>

            <span className="text-xs font-mono text-emerald-400">
              {saveState === 'saving' ? 'Auto-saving...' : 'Saved automatically'}
            </span>

            <button
              type="button"
              onClick={() => persistDraft(draft, 'All portfolio changes saved.')}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Now'}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Lock Admin Console"
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-900/40 bg-red-950/30 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-950/50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Lock</span>
            </button>
          </div>
        </header>

        {securityOpen && (
          <div className="space-y-4 rounded-2xl border border-indigo-500/35 bg-[#0c0c0e]/95 p-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-400" />
                <div>
                  <h2 className="text-sm font-bold text-slate-100">
                    Admin Passcodes &amp; Forgot-Password Recovery
                  </h2>
                  <p className="text-xs text-slate-400">
                    Create another admin login while keeping your existing password, update your
                    primary passcode, or set a backup recovery key.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSecurityOpen(false)}
                aria-label="Close security settings"
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 rounded-xl border border-emerald-500/25 bg-[#050506] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-mono font-bold text-emerald-300">
                    Additional Admin Logins (Create Another Login)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Your existing passcode stays active. Any extra passcode created here can also
                    unlock Admin Console on any device.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {extraLogins.length} extra {extraLogins.length === 1 ? 'login' : 'logins'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  type="text"
                  value={extraLoginLabel}
                  onChange={(e) => setExtraLoginLabel(e.target.value)}
                  placeholder="Label (e.g. Phone, Work Laptop)"
                  className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  value={extraLoginPasscode}
                  onChange={(e) => setExtraLoginPasscode(e.target.value)}
                  placeholder="New login passcode (min 6 chars)"
                  className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-100 outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleAddExtraLogin}
                  disabled={extraLoginBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{extraLoginBusy ? 'Saving...' : 'Create Login'}</span>
                </button>
              </div>

              {extraLogins.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {extraLogins.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-200">{item.label}</p>
                        <p className="text-[10px] font-mono text-slate-500">
                          Added {new Date(item.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteExtraLogin(item.id, item.label)}
                        disabled={extraLoginBusy}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-900/40 bg-red-950/30 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/50 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleSecuritySave} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-white/10 bg-[#050506] p-4">
                  <h3 className="text-xs font-mono font-bold text-indigo-300">
                    Change Primary Login Passcode
                  </h3>
                  {authStatus?.envManaged ? (
                    <p className="text-xs text-amber-200 leading-relaxed">
                      Your primary passcode is currently controlled by the{' '}
                      <code className="font-mono">ADMIN_PASSCODE</code> environment variable. Update
                      or remove <code className="font-mono">ADMIN_PASSCODE</code> in Vercel/server
                      settings to change it here, or use Additional Admin Logins above.
                    </p>
                  ) : (
                    <>
                      <div>
                        <label className="mb-1 block text-[11px] font-mono text-slate-400">
                          New Passcode (min 6 chars)
                        </label>
                        <input
                          type="password"
                          value={securityPasscode}
                          onChange={(e) => setSecurityPasscode(e.target.value)}
                          placeholder="Leave blank to keep current"
                          className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-100 outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-mono text-slate-400">
                          Confirm New Passcode
                        </label>
                        <input
                          type="password"
                          value={securityConfirmPasscode}
                          onChange={(e) => setSecurityConfirmPasscode(e.target.value)}
                          placeholder="Re-enter new passcode"
                          className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-100 outline-none focus:border-indigo-500"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-[#050506] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-mono font-bold text-teal-300">
                      Forgot-Passcode Recovery Key
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      {authStatus?.hasRecoveryKey ? 'Configured' : 'Not set'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Used on the Admin login screen under &quot;Forgot passcode?&quot; to reset
                    access if you forget your passcode.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={securityRecoveryKey}
                      onChange={(e) => setSecurityRecoveryKey(e.target.value)}
                      placeholder="Enter backup phrase or click Generate"
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-teal-200 outline-none focus:border-teal-500"
                    />
                    <button
                      type="button"
                      onClick={() => setSecurityRecoveryKey(generateRandomRecoveryKey())}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-[11px] font-mono text-teal-300 hover:bg-white/10 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Generate</span>
                    </button>
                    {securityRecoveryKey && (
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(securityRecoveryKey);
                          setSecurityCopied(true);
                          setTimeout(() => setSecurityCopied(false), 2000);
                        }}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-teal-500 cursor-pointer"
                      >
                        {securityCopied ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{securityCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {securityError && (
                <p className="rounded-lg border border-red-900/40 bg-red-950/30 p-2.5 text-xs text-red-400">
                  {securityError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSecurityOpen(false)}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={securitySaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{securitySaving ? 'Saving...' : 'Save Primary / Recovery'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {storageMode === 'cloud' && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-200 leading-relaxed">
            Upstash Redis connected: portfolio updates, gallery photos, and contact inquiries sync
            permanently across all devices automatically.
          </div>
        )}

        {storageMode === 'ephemeral' && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-4 py-3 text-xs text-amber-200 leading-relaxed">
            Vercel temporary storage is active. Add a free Upstash Redis database in Vercel
            (Storage → Browse Marketplace → Upstash Redis, or set{' '}
            <code className="font-mono text-amber-100">UPSTASH_REDIS_REST_URL</code> &amp;{' '}
            <code className="font-mono text-amber-100">UPSTASH_REDIS_REST_TOKEN</code>) so changes
            sync permanently across all devices.
          </div>
        )}

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-4 left-1/2 z-50 flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-emerald-400/50 bg-[#081912]/95 px-4 py-3 text-xs font-medium text-emerald-100 shadow-[0_18px_45px_rgba(16,185,129,0.35)] backdrop-blur-xl"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{toast}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss save alert"
              className="rounded-lg p-1 text-emerald-300 hover:bg-emerald-500/20 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {syncUrl && (
          <div className="flex flex-col gap-3 rounded-xl border border-teal-500/30 bg-[#0c0c0e] p-3.5 text-xs sm:flex-row sm:items-center">
            {syncQr && (
              <img
                src={syncQr}
                alt="Mobile sync QR code"
                className="h-24 w-24 shrink-0 self-center rounded-lg border border-white/10"
              />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-mono text-[11px] text-teal-400">
                Open this Sync Link on mobile (or scan QR) to transfer your current portfolio edits:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={syncUrl}
                  onClick={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#050506] px-2.5 py-1.5 font-mono text-slate-300 outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(syncUrl);
                    setSyncCopied(true);
                    setTimeout(() => setSyncCopied(false), 2000);
                  }}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-500 cursor-pointer"
                >
                  {syncCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{syncCopied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSyncUrl(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-1">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  tab === item.id
                    ? 'border border-indigo-500/40 bg-indigo-500/15 text-indigo-300 font-semibold'
                    : 'border border-white/10 bg-[#0c0c0e]/70 text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0c0c0e]/85 p-4 backdrop-blur-md sm:p-6">
          {tab === 'profile' && (
            <div className="space-y-6">
              <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
                <div className="relative h-48 w-40 shrink-0 overflow-hidden rounded-2xl border border-indigo-500/30 bg-[#050506] shadow-xl">
                  <img
                    src={draft.profile.avatarUrl || DEFAULT_AVATAR_URL}
                    alt={draft.profile.name}
                    onError={(e) => {
                      if (e.currentTarget.src !== DEFAULT_AVATAR_URL) {
                        e.currentTarget.src = DEFAULT_AVATAR_URL;
                      }
                    }}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-100">Profile Photo (Admin Only)</h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Only you can update this photo from the Admin Console. Displayed at balanced
                      portrait size on your portfolio.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload New Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarUpload}
                        className="sr-only"
                      />
                    </label>
                    {draft.profile.avatarUrl !== DEFAULT_AVATAR_URL && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = {
                            ...draft,
                            profile: { ...draft.profile, avatarUrl: DEFAULT_AVATAR_URL },
                          };
                          setDraft(next);
                          persistDraft(next, 'Profile photo reset to default.');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
                        <span>Reset Default</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">Display Name</label>
                  <input
                    type="text"
                    value={draft.profile.name}
                    onChange={(e) =>
                      setDraft({ ...draft, profile: { ...draft.profile, name: e.target.value } })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">Role Title</label>
                  <input
                    type="text"
                    value={draft.profile.title}
                    onChange={(e) =>
                      setDraft({ ...draft, profile: { ...draft.profile, title: e.target.value } })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">Location</label>
                  <input
                    type="text"
                    value={draft.profile.location}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draft.profile, location: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">
                    Availability Status
                  </label>
                  <input
                    type="text"
                    value={draft.profile.availabilityText || 'Actively Seeking Opportunities'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draft.profile, availabilityText: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="space-y-6 border-t border-white/10 pt-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-indigo-400" />
                      <h3 className="text-sm font-bold text-slate-200">
                        Phone Numbers (Primary, Alternate &amp; More)
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updatePhones([
                          ...phones,
                          {
                            id: `phone-${Date.now()}`,
                            label:
                              phones.length === 0
                                ? 'Primary'
                                : phones.length === 1
                                  ? 'Alternate'
                                  : 'Additional',
                            value: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Number</span>
                    </button>
                  </div>

                  {phones.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-white/10 bg-[#050506]/60 px-4 py-3 text-xs text-slate-400">
                      No phone numbers listed. Click &quot;Add Number&quot; to add one.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {phones.map((phone, idx) => (
                        <div
                          key={phone.id || idx}
                          className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center ${
                            idx === 0
                              ? 'border-indigo-500/45 bg-indigo-500/10'
                              : 'border-white/10 bg-[#050506]/80'
                          }`}
                        >
                          {idx === 0 ? (
                            <span className="shrink-0 self-start rounded-md bg-indigo-500/25 px-2 py-1 text-[10px] font-mono font-bold uppercase text-indigo-200 sm:self-center">
                              Primary
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updatePhones(promoteFieldToPrimary(phones, idx))}
                              className="shrink-0 self-start rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-mono text-slate-300 hover:border-indigo-400/50 hover:text-indigo-200 cursor-pointer sm:self-center"
                            >
                              Make Primary
                            </button>
                          )}
                          <input
                            type="text"
                            value={phone.label}
                            placeholder={idx === 0 ? 'Primary' : 'Alternate'}
                            onChange={(e) => {
                              const next = [...phones];
                              next[idx] = { ...phone, label: e.target.value };
                              updatePhones(next);
                            }}
                            aria-label="Phone label"
                            className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-indigo-300 outline-none focus:border-indigo-500 sm:w-40"
                          />
                          <input
                            type="text"
                            value={phone.value}
                            placeholder="+91-9187109818"
                            onChange={(e) => {
                              const next = [...phones];
                              next[idx] = { ...phone, value: e.target.value };
                              updatePhones(next);
                            }}
                            aria-label="Phone number"
                            className="flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-sm tabular-nums text-slate-100 outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => updatePhones(phones.filter((_, i) => i !== idx))}
                            title="Delete phone number"
                            aria-label="Delete phone number"
                            className="inline-flex items-center justify-center gap-1 self-end rounded-lg border border-red-900/40 bg-red-950/30 px-2.5 py-2 text-xs text-red-300 hover:bg-red-950/60 cursor-pointer sm:self-center"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="sm:hidden">Delete</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-teal-400" />
                      <h3 className="text-sm font-bold text-slate-200">
                        Email Addresses (Primary, Alternate &amp; More)
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateEmails([
                          ...emails,
                          {
                            id: `email-${Date.now()}`,
                            label:
                              emails.length === 0
                                ? 'Primary'
                                : emails.length === 1
                                  ? 'Alternate'
                                  : 'Additional',
                            value: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Email</span>
                    </button>
                  </div>

                  {emails.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-white/10 bg-[#050506]/60 px-4 py-3 text-xs text-slate-400">
                      No email addresses listed. Click &quot;Add Email&quot; to add one.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {emails.map((em, idx) => (
                        <div
                          key={em.id || idx}
                          className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center ${
                            idx === 0
                              ? 'border-teal-500/45 bg-teal-500/10'
                              : 'border-white/10 bg-[#050506]/80'
                          }`}
                        >
                          {idx === 0 ? (
                            <span className="shrink-0 self-start rounded-md bg-teal-500/25 px-2 py-1 text-[10px] font-mono font-bold uppercase text-teal-200 sm:self-center">
                              Primary
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateEmails(promoteFieldToPrimary(emails, idx))}
                              className="shrink-0 self-start rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-mono text-slate-300 hover:border-teal-400/50 hover:text-teal-200 cursor-pointer sm:self-center"
                            >
                              Make Primary
                            </button>
                          )}
                          <input
                            type="text"
                            value={em.label}
                            placeholder={idx === 0 ? 'Primary' : 'Alternate'}
                            onChange={(e) => {
                              const next = [...emails];
                              next[idx] = { ...em, label: e.target.value };
                              updateEmails(next);
                            }}
                            aria-label="Email label"
                            className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-teal-300 outline-none focus:border-teal-500 sm:w-40"
                          />
                          <input
                            type="email"
                            value={em.value}
                            placeholder="name@domain.com"
                            onChange={(e) => {
                              const next = [...emails];
                              next[idx] = { ...em, value: e.target.value };
                              updateEmails(next);
                            }}
                            aria-label="Email address"
                            className="flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-sm text-slate-100 outline-none focus:border-teal-500"
                          />
                          <button
                            type="button"
                            onClick={() => updateEmails(emails.filter((_, i) => i !== idx))}
                            title="Delete email"
                            aria-label="Delete email"
                            className="inline-flex items-center justify-center gap-1 self-end rounded-lg border border-red-900/40 bg-red-950/30 px-2.5 py-2 text-xs text-red-300 hover:bg-red-950/60 cursor-pointer sm:self-center"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="sm:hidden">Delete</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-200">
                        Custom Contact &amp; Profile Fields
                      </h3>
                      <p className="text-xs text-slate-400">
                        Create custom fields (e.g., WhatsApp, Notice Period, Work Authorization,
                        Telegram) shown on your portfolio.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateCustomFields([
                          ...customFields,
                          { id: `field-${Date.now()}`, label: 'New Field', value: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add New Field</span>
                    </button>
                  </div>

                  {customFields.length > 0 && (
                    <div className="space-y-2.5">
                      {customFields.map((field, idx) => (
                        <div
                          key={field.id || idx}
                          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#050506]/80 p-3 sm:flex-row sm:items-center"
                        >
                          <input
                            type="text"
                            value={field.label}
                            placeholder="Field Label (e.g. Notice Period)"
                            onChange={(e) => {
                              const next = [...customFields];
                              next[idx] = { ...field, label: e.target.value };
                              updateCustomFields(next);
                            }}
                            aria-label="Custom field label"
                            className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-indigo-300 outline-none focus:border-indigo-500 sm:w-48"
                          />
                          <input
                            type="text"
                            value={field.value}
                            placeholder="Value (e.g. Immediate / 15 Days)"
                            onChange={(e) => {
                              const next = [...customFields];
                              next[idx] = { ...field, value: e.target.value };
                              updateCustomFields(next);
                            }}
                            aria-label="Custom field value"
                            className="flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateCustomFields(customFields.filter((_, i) => i !== idx))
                            }
                            title="Delete custom field"
                            aria-label="Delete custom field"
                            className="inline-flex items-center justify-center gap-1 self-end rounded-lg border border-red-900/40 bg-red-950/30 px-2.5 py-2 text-xs text-red-300 hover:bg-red-950/60 cursor-pointer sm:self-center"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="sm:hidden">Delete</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-4 border-t border-white/10 pt-4">
                <h3 className="text-sm font-bold text-slate-200">
                  Social Links (LinkedIn, GitHub, Twitter, Website)
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-mono text-indigo-300">
                      LinkedIn URL
                    </label>
                    <input
                      type="url"
                      value={draft.profile.socials?.linkedin || ''}
                      placeholder="https://www.linkedin.com/in/your-handle"
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          profile: {
                            ...draft.profile,
                            socials: { ...draft.profile.socials, linkedin: e.target.value },
                          },
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm font-mono text-slate-200 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-mono text-slate-400">
                      GitHub URL
                    </label>
                    <input
                      type="url"
                      value={draft.profile.socials?.github || ''}
                      placeholder="https://github.com/your-handle"
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          profile: {
                            ...draft.profile,
                            socials: { ...draft.profile.socials, github: e.target.value },
                          },
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm font-mono text-slate-200 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-mono text-slate-400">
                      Twitter / X URL
                    </label>
                    <input
                      type="url"
                      value={draft.profile.socials?.twitter || ''}
                      placeholder="https://twitter.com/your-handle"
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          profile: {
                            ...draft.profile,
                            socials: { ...draft.profile.socials, twitter: e.target.value },
                          },
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm font-mono text-slate-200 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-mono text-slate-400">
                      Portfolio Website URL
                    </label>
                    <input
                      type="url"
                      value={draft.profile.socials?.website || ''}
                      placeholder="https://your-site.vercel.app"
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          profile: {
                            ...draft.profile,
                            socials: { ...draft.profile.socials, website: e.target.value },
                          },
                        })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm font-mono text-slate-200 outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4 border-t border-white/10 pt-4">
                <h3 className="text-sm font-bold text-slate-200">Hero Banner &amp; Bio</h3>
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">
                    Hero Headline
                  </label>
                  <input
                    type="text"
                    value={
                      draft.profile.heroHeadline ??
                      'Designing Scalable Architectures for Web Ecosystems.'
                    }
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draft.profile, heroHeadline: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] px-3.5 py-2 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">
                    Hero Subtitle
                  </label>
                  <textarea
                    rows={2}
                    value={
                      draft.profile.heroSubtitle ??
                      'I structure high-performance web products, interactive layouts, and solid APIs. Check out my timeline resume or reach out to arrange an interview.'
                    }
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        profile: { ...draft.profile, heroSubtitle: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] p-3 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono text-slate-400">About Me Bio</label>
                  <textarea
                    rows={4}
                    value={draft.profile.bio}
                    onChange={(e) =>
                      setDraft({ ...draft, profile: { ...draft.profile, bio: e.target.value } })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#050506] p-3 text-sm text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-200">Key Metrics Strip</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        stats: [...draft.stats, { label: 'New Metric', val: '100%' }],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Metric</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {draft.stats.map((stat, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#050506] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={stat.val}
                          onChange={(e) => {
                            const next = [...draft.stats];
                            next[idx] = { ...stat, val: e.target.value };
                            setDraft({ ...draft, stats: next });
                          }}
                          className="w-full bg-transparent text-sm font-mono font-bold text-indigo-300 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              stats: draft.stats.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label="Remove metric"
                          className="text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={stat.label}
                        onChange={(e) => {
                          const next = [...draft.stats];
                          next[idx] = { ...stat, label: e.target.value };
                          setDraft({ ...draft, stats: next });
                        }}
                        className="w-full bg-transparent text-xs text-slate-400 outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => void persistDraft(draft, 'All profile & contact changes saved!')}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save Contact & Profile Changes'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'experience' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-200">Work Experience</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      experience: [
                        {
                          id: `exp-${Date.now()}`,
                          company: 'New Organization',
                          role: 'Senior Engineer',
                          duration: '2025 - Present',
                          description: 'Describe key architectural contributions and impact.',
                          skills: ['TypeScript', 'React'],
                        },
                        ...draft.experience,
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Role</span>
                </button>
              </div>

              {draft.experience.map((exp, idx) => (
                <div
                  key={exp.id}
                  className="space-y-3 rounded-xl border border-white/10 bg-[#050506] p-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={exp.role}
                      placeholder="Role"
                      onChange={(e) => {
                        const next = [...draft.experience];
                        next[idx] = { ...exp, role: e.target.value };
                        setDraft({ ...draft, experience: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-200"
                    />
                    <input
                      type="text"
                      value={exp.company}
                      placeholder="Company"
                      onChange={(e) => {
                        const next = [...draft.experience];
                        next[idx] = { ...exp, company: e.target.value };
                        setDraft({ ...draft, experience: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-200"
                    />
                    <input
                      type="text"
                      value={exp.duration}
                      placeholder="Duration"
                      onChange={(e) => {
                        const next = [...draft.experience];
                        next[idx] = { ...exp, duration: e.target.value };
                        setDraft({ ...draft, experience: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-200"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={exp.description}
                    onChange={(e) => {
                      const next = [...draft.experience];
                      next[idx] = { ...exp, description: e.target.value };
                      setDraft({ ...draft, experience: next });
                    }}
                    className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] p-2.5 text-xs text-slate-300"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <input
                      type="text"
                      value={exp.skills.join(', ')}
                      placeholder="Comma-separated skills"
                      onChange={(e) => {
                        const next = [...draft.experience];
                        next[idx] = {
                          ...exp,
                          skills: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        setDraft({ ...draft, experience: next });
                      }}
                      className="flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-1.5 text-xs font-mono text-indigo-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          experience: draft.experience.filter((item) => item.id !== exp.id),
                        })
                      }
                      aria-label="Remove role"
                      className="rounded-lg p-2 text-red-400 hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex justify-end border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => void persistDraft(draft, 'Work experience changes saved!')}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save Experience Changes'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'projects' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-200">Projects</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      projects: [
                        {
                          id: `proj-${Date.now()}`,
                          title: 'New Project',
                          description: 'Brief summary of architecture and engineering outcome.',
                          githubUrl: 'https://github.com',
                          technologies: ['React', 'TypeScript'],
                        },
                        ...draft.projects,
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Project</span>
                </button>
              </div>

              {draft.projects.map((proj, idx) => (
                <div
                  key={proj.id}
                  className="space-y-3 rounded-xl border border-white/10 bg-[#050506] p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    {proj.imageUrl && (
                      <img
                        src={proj.imageUrl}
                        alt={proj.title}
                        className="h-24 w-36 shrink-0 rounded-lg border border-white/10 object-cover"
                      />
                    )}
                    <label className="inline-flex items-center gap-1.5 self-start rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-200 hover:bg-white/10 cursor-pointer">
                      <Upload className="h-3.5 w-3.5 text-indigo-400" />
                      <span>{proj.imageUrl ? 'Change Project Image' : 'Upload Project Image'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleProjectImageUpload(proj.id, e)}
                        className="sr-only"
                      />
                    </label>
                    {proj.imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = {
                            ...draft,
                            projects: draft.projects.map((p) =>
                              p.id === proj.id ? { ...p, imageUrl: undefined } : p
                            ),
                          };
                          setDraft(next);
                          void persistDraft(next, 'Project cover image removed.');
                        }}
                        className="inline-flex items-center gap-1.5 self-start rounded-lg border border-red-900/40 bg-red-950/30 px-3 py-2 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove Image</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={proj.title}
                      placeholder="Project Title"
                      onChange={(e) => {
                        const next = [...draft.projects];
                        next[idx] = { ...proj, title: e.target.value };
                        setDraft({ ...draft, projects: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-200"
                    />
                    <input
                      type="text"
                      value={proj.liveUrl || ''}
                      placeholder="Live Demo URL"
                      onChange={(e) => {
                        const next = [...draft.projects];
                        next[idx] = { ...proj, liveUrl: e.target.value };
                        setDraft({ ...draft, projects: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-200"
                    />
                    <input
                      type="text"
                      value={proj.githubUrl || ''}
                      placeholder="Source Repository URL"
                      onChange={(e) => {
                        const next = [...draft.projects];
                        next[idx] = { ...proj, githubUrl: e.target.value };
                        setDraft({ ...draft, projects: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-200"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={proj.description}
                    onChange={(e) => {
                      const next = [...draft.projects];
                      next[idx] = { ...proj, description: e.target.value };
                      setDraft({ ...draft, projects: next });
                    }}
                    className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] p-2.5 text-xs text-slate-300"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <input
                      type="text"
                      value={proj.technologies.join(', ')}
                      placeholder="Technologies (comma-separated)"
                      onChange={(e) => {
                        const next = [...draft.projects];
                        next[idx] = {
                          ...proj,
                          technologies: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        setDraft({ ...draft, projects: next });
                      }}
                      className="flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-1.5 text-xs font-mono text-indigo-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          projects: draft.projects.filter((item) => item.id !== proj.id),
                        })
                      }
                      aria-label="Remove project"
                      className="rounded-lg p-2 text-red-400 hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex justify-end border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => void persistDraft(draft, 'Project changes saved!')}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save Project Changes'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'skills' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-200">Expertise Matrix</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      skills: [
                        ...draft.skills,
                        { id: `s-${Date.now()}`, name: 'New Skill', category: 'Frontend', level: 85 },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Skill</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {draft.skills.map((skill, idx) => (
                  <div
                    key={skill.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#050506] p-3 sm:flex-nowrap"
                  >
                    <input
                      type="text"
                      value={skill.name}
                      onChange={(e) => {
                        const next = [...draft.skills];
                        next[idx] = { ...skill, name: e.target.value };
                        setDraft({ ...draft, skills: next });
                      }}
                      className="min-w-[140px] flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-2.5 py-1.5 text-xs text-slate-200"
                    />
                    <select
                      value={skill.category}
                      onChange={(e) => {
                        const next = [...draft.skills];
                        next[idx] = { ...skill, category: e.target.value };
                        setDraft({ ...draft, skills: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-2 py-1.5 text-xs text-slate-300"
                    >
                      <option value="Frontend">Frontend</option>
                      <option value="Backend">Backend</option>
                      <option value="Tools">Tools</option>
                      <option value="Soft Skills">Soft Skills</option>
                      {!['Frontend', 'Backend', 'Tools', 'Soft Skills'].includes(skill.category) && (
                        <option value={skill.category}>{skill.category}</option>
                      )}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={skill.level}
                      onChange={(e) => {
                        const next = [...draft.skills];
                        next[idx] = { ...skill, level: Number(e.target.value) || 0 };
                        setDraft({ ...draft, skills: next });
                      }}
                      className="w-16 rounded-lg border border-white/10 bg-[#0c0c0e] px-2 py-1.5 text-xs font-mono text-indigo-300 tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          skills: draft.skills.filter((item) => item.id !== skill.id),
                        })
                      }
                      aria-label="Remove skill"
                      className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex justify-end border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => void persistDraft(draft, 'Skills changes saved!')}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save Skills Changes'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'education' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-200">Education</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      education: [
                        ...draft.education,
                        {
                          id: `edu-${Date.now()}`,
                          institution: 'University Name',
                          degree: 'Degree Program',
                          duration: '2020 - 2024',
                          description: '',
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Degree</span>
                </button>
              </div>
              {draft.education.map((edu, idx) => (
                <div
                  key={edu.id}
                  className="space-y-3 rounded-xl border border-white/10 bg-[#050506] p-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={edu.degree}
                      placeholder="Degree"
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, degree: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-200"
                    />
                    <input
                      type="text"
                      value={edu.institution}
                      placeholder="Institution"
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, institution: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs text-slate-200"
                    />
                    <input
                      type="text"
                      value={edu.duration}
                      placeholder="Duration"
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, duration: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className="rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-2 text-xs font-mono text-slate-200"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      value={edu.description || ''}
                      placeholder="Highlights or specialization"
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, description: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className="flex-1 rounded-lg border border-white/10 bg-[#0c0c0e] px-3 py-1.5 text-xs text-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          education: draft.education.filter((item) => item.id !== edu.id),
                        })
                      }
                      aria-label="Remove degree"
                      className="rounded-lg p-2 text-red-400 hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex justify-end border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => void persistDraft(draft, 'Education changes saved!')}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save Education Changes'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'gallery' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-200">Uploaded CV Documents</h2>
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload CV (PDF)</span>
                    <input type="file" accept=".pdf" onChange={handleCvUpload} className="sr-only" />
                  </label>
                </div>

                {uploadedFiles.filter((f) => f.filename.toLowerCase().endsWith('.pdf')).length ===
                0 ? (
                  <p className="text-xs text-slate-400">No custom CV files uploaded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {uploadedFiles
                      .filter((f) => f.filename.toLowerCase().endsWith('.pdf'))
                      .map((file) => (
                        <div
                          key={file.filename}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-[#050506] px-4 py-3 text-xs"
                        >
                          <div>
                            <p className="font-mono font-semibold text-slate-200">
                              {file.filename}
                            </p>
                            <p className="text-slate-400 tabular-nums">
                              {Math.max(1, Math.round(file.size / 1024))} KB
                            </p>
                          </div>
                          {file.filename !== 'Resume_Savitha_S.pdf' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUploadedFile(file.filename)}
                              className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/40 cursor-pointer"
                              aria-label={`Delete ${file.filename}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 border-t border-white/10 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-slate-200">
                    <Music className="h-4 w-4 text-indigo-400" />
                    <span>Custom Audio Tracks (Optional)</span>
                  </h2>
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer">
                    <Upload className="h-3.5 w-3.5 text-teal-400" />
                    <span>Upload Audio Track</span>
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={handleAudioUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                {uploadedFiles.filter((f) => /\.(mp3|wav|m4a|ogg|mpeg)$/i.test(f.filename))
                  .length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Using built-in developer focus synth tracks. Upload a custom MP3/WAV here if
                    desired.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {uploadedFiles
                      .filter((f) => /\.(mp3|wav|m4a|ogg|mpeg)$/i.test(f.filename))
                      .map((file) => (
                        <div
                          key={file.filename}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-[#050506] px-4 py-3 text-xs"
                        >
                          <div>
                            <p className="font-mono font-semibold text-slate-200">
                              {file.filename}
                            </p>
                            <p className="text-slate-400 tabular-nums">
                              {Math.max(1, Math.round(file.size / 1024))} KB
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteUploadedFile(file.filename)}
                            className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/40 cursor-pointer"
                            aria-label={`Delete ${file.filename}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 border-t border-white/10 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-200">
                    Album Gallery ({(draft.gallery || []).length})
                  </h2>
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Photos</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleGalleryUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                {(draft.gallery || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No photos in the album yet. Upload photos here to publish them to your Album
                    Gallery.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
                    {(draft.gallery || []).map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="overflow-hidden rounded-xl border border-white/10 bg-[#050506]"
                      >
                        <img
                          src={photo.url}
                          alt={photo.title}
                          className="aspect-square w-full object-cover"
                        />
                        <div className="space-y-2 p-3">
                          <input
                            type="text"
                            value={photo.title}
                            placeholder="Photo Title"
                            onChange={(e) => {
                              const next = [...(draft.gallery || [])];
                              next[idx] = { ...photo, title: e.target.value };
                              setDraft({ ...draft, gallery: next });
                            }}
                            className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-2.5 py-1.5 text-xs text-slate-200"
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={photo.caption || ''}
                              placeholder="Caption (optional)"
                              onChange={(e) => {
                                const next = [...(draft.gallery || [])];
                                next[idx] = { ...photo, caption: e.target.value };
                                setDraft({ ...draft, gallery: next });
                              }}
                              className="w-full rounded-lg border border-white/10 bg-[#0c0c0e] px-2.5 py-1.5 text-xs text-slate-400"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = {
                                  ...draft,
                                  gallery: (draft.gallery || []).filter(
                                    (item) => item.id !== photo.id
                                  ),
                                };
                                setDraft(next);
                                persistDraft(next, 'Photo deleted from Album Gallery.');
                              }}
                              aria-label="Remove photo"
                              className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => void persistDraft(draft, 'Gallery & caption changes saved!')}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save Gallery Changes'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'inbox' && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-slate-200">Contact Inquiries</h2>
              {loadingInbox ? (
                <p className="text-xs text-slate-400">Loading inquiries...</p>
              ) : submissions.length === 0 ? (
                <p className="text-xs text-slate-400">No contact submissions received yet.</p>
              ) : (
                <div className="space-y-3">
                  {submissions.map((item) => (
                    <div
                      key={item.id}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#050506] p-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-sm font-bold text-slate-100">{item.subject}</h3>
                          <p className="text-xs font-mono text-indigo-400">
                            {item.name} · {item.email}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubmission(item.id)}
                          aria-label="Delete inquiry"
                          className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{item.message}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
