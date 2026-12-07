import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminConsole } from './components/AdminConsole';
import { BubbleCanvas } from './components/BubbleCanvas';
import { MusicPlayer } from './components/MusicPlayer';
import { PortfolioView } from './components/PortfolioView';
import { PrintResume } from './components/PrintResume';
import {
  DEFAULT_PORTFOLIO,
  DEFAULT_RESUME_URL,
  isValidExactPortfolio,
  normalizePortfolioData,
} from './defaultData';
import type { PortfolioData, StorageMode, UploadedFileMeta, VersionInfo } from './types';
import {
  isJsonResponse,
  loadCachedFiles,
  loadCachedPortfolio,
  replaceCachedFiles,
  saveCachedPortfolio,
} from './utils/storage';

const SYNC_CHANNEL_NAME = 'savitha_portfolio_live_sync';

export default function App() {
  const [view, setView] = useState<'portfolio' | 'admin'>(() =>
    typeof window !== 'undefined' &&
    (window.location.hash === '#admin' || window.location.search.includes('admin'))
      ? 'admin'
      : 'portfolio'
  );

  const [data, setData] = useState<PortfolioData>(() => {
    try {
      const cached = localStorage.getItem('cached_portfolio_data');
      if (cached) {
        const parsed = JSON.parse(cached) as unknown;
        if (isValidExactPortfolio(parsed)) {
          return normalizePortfolioData(parsed);
        }
        localStorage.removeItem('cached_portfolio_data');
      }
    } catch {
      // ignore
    }
    return DEFAULT_PORTFOLIO;
  });

  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileMeta[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);

  const knownVersionRef = useRef<number>(data.version || 0);
  const knownFilesVersionRef = useRef<number>(0);
  const tokenRef = useRef<string | null>(token);
  const viewRef = useRef(view);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const broadcastLocalSync = useCallback((nextVersion?: number, nextFilesVersion?: number) => {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        channel.postMessage({
          type: 'portfolio-updated',
          version: nextVersion ?? knownVersionRef.current,
          filesVersion: nextFilesVersion ?? knownFilesVersionRef.current,
        });
        channel.close();
      }
    } catch {
      // ignore
    }
  }, []);

  const updateDataLocally = useCallback(
    (next: PortfolioData) => {
      const normalized: PortfolioData = normalizePortfolioData({
        ...next,
        updatedAt: next.updatedAt || new Date().toISOString(),
      });
      if (typeof normalized.version === 'number') {
        knownVersionRef.current = normalized.version;
      }
      setData(normalized);
      saveCachedPortfolio(normalized, true);
      broadcastLocalSync(normalized.version);
    },
    [broadcastLocalSync]
  );

  const fetchPortfolioFromServer = useCallback(async () => {
    const localCached = await loadCachedPortfolio();
    if (localCached && !knownVersionRef.current) {
      setData(localCached);
    }

    try {
      const res = await fetch(`/api/portfolio?_t=${Date.now()}`, { cache: 'no-store' });
      const headerMode = res.headers.get('X-Storage-Mode');
      if (headerMode === 'cloud' || headerMode === 'file' || headerMode === 'ephemeral') {
        setStorageMode(headerMode);
      }

      if (isJsonResponse(res)) {
        const remoteRaw = (await res.json()) as Partial<PortfolioData> & {
          storageMode?: StorageMode;
        };
        if (remoteRaw.storageMode) {
          setStorageMode(remoteRaw.storageMode);
        }

        if (isValidExactPortfolio(remoteRaw)) {
          const remote = normalizePortfolioData(remoteRaw);
          const localTs = localCached?.updatedAt ? Date.parse(localCached.updatedAt) : 0;
          const remoteTs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
          const remoteVersion = typeof remote.version === 'number' ? remote.version : 1;

          // Push local unsynced admin edits only when authenticated AND actively ahead of a fresh/empty server
          if (
            tokenRef.current &&
            localCached &&
            localTs > remoteTs &&
            localTs > 0 &&
            remoteVersion <= 1 &&
            viewRef.current === 'admin'
          ) {
            await fetch('/api/portfolio', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${tokenRef.current}`,
              },
              body: JSON.stringify(localCached),
            }).catch(() => {});
            return;
          }

          knownVersionRef.current = remoteVersion;
          const gallery = Array.isArray(remote.gallery)
            ? remote.gallery
            : localCached?.gallery || [];
          const merged: PortfolioData = { ...remote, gallery };
          setData(merged);
          await saveCachedPortfolio(merged, true);
        }
      } else if (res.status === 204 && localCached && tokenRef.current) {
        await fetch('/api/portfolio', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenRef.current}`,
          },
          body: JSON.stringify(localCached),
        }).catch(() => {});
      }
    } catch {
      // ignore offline error
    }
  }, []);

  const fetchUploadedFiles = useCallback(async () => {
    const merged: UploadedFileMeta[] = [];
    let gotRemote = false;
    try {
      const res = await fetch(`/api/downloads?_t=${Date.now()}`, { cache: 'no-store' });
      if (isJsonResponse(res)) {
        const remote = (await res.json()) as UploadedFileMeta[];
        gotRemote = true;
        for (const item of remote) {
          merged.push(item);
        }
        await replaceCachedFiles(remote);
      }
    } catch {
      // ignore offline error
    }

    if (!gotRemote) {
      const cached = await loadCachedFiles();
      for (const item of cached) {
        if (!merged.some((m) => m.filename === item.filename)) {
          merged.push(item);
        }
      }
    }

    if (!merged.some((f) => f.filename.toLowerCase().endsWith('.pdf'))) {
      merged.push({
        filename: 'Resume_Savitha_S.pdf',
        size: 72861,
        uploadedAt: new Date().toISOString(),
        url: DEFAULT_RESUME_URL,
      });
    }

    setUploadedFiles(merged);
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const res = await fetch(`/api/version?_t=${Date.now()}`, { cache: 'no-store' });
      if (!isJsonResponse(res)) return;
      const ver = (await res.json()) as VersionInfo;
      if (ver.storageMode) {
        setStorageMode(ver.storageMode);
      }

      const dataChanged =
        typeof ver.version === 'number' &&
        knownVersionRef.current > 0 &&
        ver.version !== knownVersionRef.current;

      const filesChanged =
        typeof ver.filesVersion === 'number' &&
        knownFilesVersionRef.current > 0 &&
        ver.filesVersion !== knownFilesVersionRef.current;

      if (knownVersionRef.current === 0) {
        knownVersionRef.current = ver.version;
      }
      if (knownFilesVersionRef.current === 0) {
        knownFilesVersionRef.current = ver.filesVersion;
      }

      if (dataChanged) {
        knownVersionRef.current = ver.version;
        await fetchPortfolioFromServer();
      }
      if (filesChanged) {
        knownFilesVersionRef.current = ver.filesVersion;
        await fetchUploadedFiles();
        window.dispatchEvent(new Event('portfolio-files-updated'));
      }
    } catch {
      // ignore transient poll failure
    }
  }, [fetchPortfolioFromServer, fetchUploadedFiles]);

  useEffect(() => {
    try {
      sessionStorage.removeItem('admin_token');
      localStorage.removeItem('admin_token');
    } catch {
      // ignore
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const syncToken = params.get('sync') || params.get('data');
      if (syncToken) {
        const decoded = JSON.parse(decodeURIComponent(atob(syncToken))) as Partial<PortfolioData>;
        if (decoded && decoded.profile) {
          const merged: PortfolioData = {
            ...DEFAULT_PORTFOLIO,
            ...decoded,
            profile: { ...DEFAULT_PORTFOLIO.profile, ...decoded.profile },
            updatedAt: new Date().toISOString(),
          };
          updateDataLocally(merged);
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        }
      }
    } catch {
      // ignore malformed sync param
    }

    fetchPortfolioFromServer();
    fetchUploadedFiles();

    const pollTimer = window.setInterval(() => {
      void checkForUpdates();
    }, 3000);

    let eventSource: EventSource | null = null;
    try {
      if (typeof EventSource !== 'undefined') {
        let sseConnected = false;
        eventSource = new EventSource('/api/events');
        eventSource.onopen = () => {
          sseConnected = true;
        };
        eventSource.onmessage = (event) => {
          sseConnected = true;
          try {
            const payload = JSON.parse(event.data) as {
              version?: number;
              filesVersion?: number;
            };
            if (typeof payload.version === 'number' && payload.version !== knownVersionRef.current) {
              knownVersionRef.current = payload.version;
              void fetchPortfolioFromServer();
            }
            if (
              typeof payload.filesVersion === 'number' &&
              payload.filesVersion !== knownFilesVersionRef.current
            ) {
              knownFilesVersionRef.current = payload.filesVersion;
              void fetchUploadedFiles();
              window.dispatchEvent(new Event('portfolio-files-updated'));
            }
          } catch {
            // ignore keepalive/malformed event
          }
        };
        eventSource.onerror = () => {
          if (!sseConnected) {
            eventSource?.close();
            eventSource = null;
          }
        };
      }
    } catch {
      // fallback polling remains active
    }

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        channel.onmessage = () => {
          void fetchPortfolioFromServer();
          void fetchUploadedFiles();
        };
      }
    } catch {
      // ignore
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchPortfolioFromServer();
        void fetchUploadedFiles();
      }
    };
    const onFocusOrOnline = () => {
      void fetchPortfolioFromServer();
      void fetchUploadedFiles();
    };
    const onFilesUpdated = () => {
      void fetchUploadedFiles();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.key.toLowerCase() === 'a') || (e.ctrlKey && e.shiftKey && e.key === 'A')) {
        e.preventDefault();
        setView((prev) => (prev === 'portfolio' ? 'admin' : 'portfolio'));
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('portfolio-files-updated', onFilesUpdated);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(pollTimer);
      eventSource?.close();
      channel?.close();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('portfolio-files-updated', onFilesUpdated);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [checkForUpdates, fetchPortfolioFromServer, fetchUploadedFiles, updateDataLocally]);

  return (
    <div className="relative min-h-screen text-slate-200">
      <div className="print:hidden">
        <BubbleCanvas />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-1/4 left-1/4 -z-10 h-[400px] w-[400px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-600/10 blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed right-1/4 bottom-1/3 -z-10 h-[480px] w-[480px] translate-x-1/2 translate-y-1/2 rounded-full bg-indigo-600/10 blur-[140px]"
        />
      </div>

      <PrintResume data={data} />

      <div className="print:hidden">
        {view === 'portfolio' ? (
          <PortfolioView
            data={data}
            uploadedFiles={uploadedFiles}
            onTriggerPrint={() => window.print()}
            onNavigateToAdmin={() => setView('admin')}
          />
        ) : (
          <AdminConsole
            data={data}
            uploadedFiles={uploadedFiles}
            token={token}
            storageMode={storageMode}
            onTokenChange={setToken}
            onStorageModeChange={setStorageMode}
            onBackToPortfolio={() => {
              setView('portfolio');
              if (window.location.hash === '#admin') {
                window.history.replaceState(
                  null,
                  '',
                  window.location.pathname + window.location.search
                );
              }
              void fetchPortfolioFromServer();
              void fetchUploadedFiles();
            }}
            onRefreshUploads={fetchUploadedFiles}
            onUpdateDataLocally={updateDataLocally}
          />
        )}
      </div>

      <MusicPlayer />
    </div>
  );
}
