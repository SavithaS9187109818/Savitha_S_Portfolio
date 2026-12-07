import { isValidExactPortfolio, normalizePortfolioData } from '../defaultData';
import type { ContactSubmission, PortfolioData, UploadedFileMeta } from '../types';

const DB_NAME = 'savitha_portfolio_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv_store';
const PORTFOLIO_KEY = 'portfolio_data';
const FILES_KEY = 'uploaded_files';
const SUBMISSIONS_KEY = 'contact_submissions';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadCachedPortfolio(): Promise<PortfolioData | null> {
  const fromIdb = await idbGet<unknown>(PORTFOLIO_KEY);
  if (isValidExactPortfolio(fromIdb)) {
    return normalizePortfolioData(fromIdb);
  }
  try {
    const raw = localStorage.getItem('cached_portfolio_data');
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (isValidExactPortfolio(parsed)) {
        return normalizePortfolioData(parsed);
      }
      localStorage.removeItem('cached_portfolio_data');
    }
  } catch {
    // ignore
  }
  return null;
}

export async function saveCachedPortfolio(
  data: PortfolioData,
  preserveUpdatedAt = false
): Promise<PortfolioData> {
  const next: PortfolioData = {
    ...data,
    updatedAt: preserveUpdatedAt && data.updatedAt ? data.updatedAt : new Date().toISOString(),
  };
  await idbPut(PORTFOLIO_KEY, next);
  try {
    localStorage.setItem('cached_portfolio_data', JSON.stringify(next));
    localStorage.removeItem('user_custom_avatar');
  } catch {
    // ignore quota errors
  }
  return next;
}

export async function loadCachedFiles(): Promise<UploadedFileMeta[]> {
  const fromIdb = await idbGet<UploadedFileMeta[]>(FILES_KEY);
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    return fromIdb;
  }
  try {
    const raw = localStorage.getItem('user_custom_cv');
    if (raw) {
      const parsed = JSON.parse(raw) as UploadedFileMeta;
      if (parsed?.url) {
        return [parsed];
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export async function saveCachedFile(file: UploadedFileMeta): Promise<UploadedFileMeta[]> {
  const current = await loadCachedFiles();
  const next = [file, ...current.filter((item) => item.filename !== file.filename)];
  await idbPut(FILES_KEY, next);
  try {
    if (file.filename.toLowerCase().endsWith('.pdf')) {
      localStorage.setItem('user_custom_cv', JSON.stringify(file));
    }
  } catch {
    // ignore quota errors
  }
  return next;
}

export async function deleteCachedFile(filename: string): Promise<UploadedFileMeta[]> {
  const current = await loadCachedFiles();
  const next = current.filter((item) => item.filename !== filename);
  await idbPut(FILES_KEY, next);
  try {
    const raw = localStorage.getItem('user_custom_cv');
    if (raw && (JSON.parse(raw) as UploadedFileMeta)?.filename === filename) {
      localStorage.removeItem('user_custom_cv');
    }
  } catch {
    // ignore
  }
  return next;
}

export async function replaceCachedFiles(files: UploadedFileMeta[]): Promise<UploadedFileMeta[]> {
  await idbPut(FILES_KEY, files);
  try {
    const pdf = files.find((f) => f.filename.toLowerCase().endsWith('.pdf'));
    if (pdf) {
      localStorage.setItem('user_custom_cv', JSON.stringify(pdf));
    } else {
      localStorage.removeItem('user_custom_cv');
    }
  } catch {
    // ignore
  }
  return files;
}

export async function loadCachedSubmissions(): Promise<ContactSubmission[]> {
  const fromIdb = await idbGet<ContactSubmission[]>(SUBMISSIONS_KEY);
  if (Array.isArray(fromIdb)) {
    return fromIdb;
  }
  try {
    const raw = localStorage.getItem('cached_submissions');
    if (raw) {
      const parsed = JSON.parse(raw) as ContactSubmission[];
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export async function saveCachedSubmission(sub: ContactSubmission): Promise<ContactSubmission[]> {
  const current = await loadCachedSubmissions();
  const next = [sub, ...current.filter((item) => item.id !== sub.id)];
  await idbPut(SUBMISSIONS_KEY, next);
  try {
    localStorage.setItem('cached_submissions', JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function deleteCachedSubmission(id: string): Promise<ContactSubmission[]> {
  const current = await loadCachedSubmissions();
  const next = current.filter((item) => item.id !== id);
  await idbPut(SUBMISSIONS_KEY, next);
  try {
    localStorage.setItem('cached_submissions', JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function replaceCachedSubmissions(
  submissions: ContactSubmission[]
): Promise<ContactSubmission[]> {
  await idbPut(SUBMISSIONS_KEY, submissions);
  try {
    localStorage.setItem('cached_submissions', JSON.stringify(submissions));
  } catch {
    // ignore
  }
  return submissions;
}

export function isJsonResponse(response: Response): boolean {
  const ct = response.headers.get('content-type') || '';
  return response.ok && ct.includes('application/json');
}
