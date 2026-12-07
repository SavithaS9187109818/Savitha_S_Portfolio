import fs from 'node:fs';
import path from 'node:path';
import { createDefaultPortfolio, isValidExactPortfolio, normalizePortfolioData } from './defaultPortfolio.js';
import type {
  ContactSubmission,
  GalleryItem,
  PortfolioData,
  StorageMode,
  StoredUploadedFile,
  UploadedFileMeta,
  VersionInfo,
} from './portfolioTypes.js';

const DATA_KEY = 'savitha:portfolio:data:v2';
const VERSION_KEY = 'savitha:portfolio:version:v2';
const GALLERY_IDS_KEY = 'savitha:portfolio:gallery:ids:v2';
const GALLERY_ITEM_PREFIX = 'savitha:portfolio:gallery:item:v2:';
const FILES_KEY = 'savitha:portfolio:files:v2';
const FILES_META_KEY = 'savitha:portfolio:files:meta:v2';
const FILE_ITEM_PREFIX = 'savitha:portfolio:file:v2:';
const SUBMISSIONS_KEY = 'savitha:portfolio:submissions:v2';
const ADMIN_HASH_KEY = 'savitha:admin:hash';
const ADMIN_RECOVERY_HASH_KEY = 'savitha:admin:recovery-hash';
const ADMIN_EXTRA_LOGINS_KEY = 'savitha:admin:extra-logins';

const LOCAL_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_PORTFOLIO_FILE = path.join(LOCAL_DIR, 'portfolio.json');
const LOCAL_FILES_FILE = path.join(LOCAL_DIR, 'files.json');
const LOCAL_SUBMISSIONS_FILE = path.join(LOCAL_DIR, 'submissions.json');
const LOCAL_ADMIN_FILE = path.join(LOCAL_DIR, 'admin-auth.json');

export interface ExtraAdminLoginRecord {
  id: string;
  label: string;
  hash: string;
  createdAt: string;
}

interface MemoryStore {
  portfolio: PortfolioData;
  files: StoredUploadedFile[];
  filesVersion: number;
  submissions: ContactSubmission[];
  adminHash: string | null;
  recoveryHash: string | null;
  extraLogins: ExtraAdminLoginRecord[];
}

const globalForStore = globalThis as unknown as {
  __savithaExactMemoryStore?: MemoryStore;
};

function getMemoryStore(): MemoryStore {
  if (!globalForStore.__savithaExactMemoryStore) {
    globalForStore.__savithaExactMemoryStore = {
      portfolio: createDefaultPortfolio(),
      files: [],
      filesVersion: 1,
      submissions: [],
      adminHash: null,
      recoveryHash: null,
      extraLogins: [],
    };
  }
  return globalForStore.__savithaExactMemoryStore;
}

function getKvConfig(): { url: string; token: string } | null {
  const directPairs: [string | undefined, string | undefined][] = [
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [process.env.UPSTASH_REST_API_URL, process.env.UPSTASH_REST_API_TOKEN],
  ];

  for (const [rawUrl, rawToken] of directPairs) {
    const url = (rawUrl || '').trim();
    const token = (rawToken || '').trim();
    if (url && token) {
      return { url: url.replace(/\/+$/, ''), token };
    }
  }

  for (const [key, value] of Object.entries(process.env)) {
    if (!value) continue;
    if (key.endsWith('_KV_REST_API_URL')) {
      const prefix = key.slice(0, -'_KV_REST_API_URL'.length);
      const token = (process.env[`${prefix}_KV_REST_API_TOKEN`] || '').trim();
      if (token) return { url: value.trim().replace(/\/+$/, ''), token };
    }
    if (key.endsWith('_REDIS_REST_URL')) {
      const prefix = key.slice(0, -'_REDIS_REST_URL'.length);
      const token = (process.env[`${prefix}_REDIS_REST_TOKEN`] || '').trim();
      if (token) return { url: value.trim().replace(/\/+$/, ''), token };
    }
  }

  return null;
}

function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
}

export function getStorageMode(): StorageMode {
  if (getKvConfig()) return 'cloud';
  if (isVercelRuntime()) return 'ephemeral';
  return 'file';
}

async function kvCommand<T = unknown>(args: (string | number)[]): Promise<T> {
  const cfg = getKvConfig();
  if (!cfg) {
    throw new Error('KV storage not configured');
  }

  const response = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    cache: 'no-store',
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`KV request failed (${response.status}): ${text}`);
  }

  const payload = (await response.json()) as { result?: T; error?: string };
  if (payload.error) {
    throw new Error(`KV command error: ${payload.error}`);
  }
  return payload.result as T;
}

function ensureLocalDir(): void {
  if (!fs.existsSync(LOCAL_DIR)) {
    fs.mkdirSync(LOCAL_DIR, { recursive: true });
  }
}

function readJsonFile<T>(filePath: string): T | null {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    }
  } catch {
    // ignore corrupt/unreadable file
  }
  return null;
}

function writeJsonFile(filePath: string, value: unknown): void {
  try {
    ensureLocalDir();
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
  } catch {
    // ignore read-only disk
  }
}

function galleryItemKey(id: string): string {
  return `${GALLERY_ITEM_PREFIX}${encodeURIComponent(id)}`;
}

export async function getPortfolio(): Promise<PortfolioData> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const mgetTop = await kvCommand<(string | null)[]>(['MGET', DATA_KEY, GALLERY_IDS_KEY]);
      const raw = Array.isArray(mgetTop) ? mgetTop[0] : null;
      const rawGalleryIds = Array.isArray(mgetTop) ? mgetTop[1] : null;

      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (isValidExactPortfolio(parsed)) {
          const normalized = normalizePortfolioData(parsed);

          if (rawGalleryIds) {
            try {
              const ids = JSON.parse(rawGalleryIds) as string[];
              if (Array.isArray(ids) && ids.length > 0) {
                const rawItems = await kvCommand<(string | null)[]>([
                  'MGET',
                  ...ids.map((id) => galleryItemKey(id)),
                ]);
                normalized.gallery = (Array.isArray(rawItems) ? rawItems : [])
                  .filter((item): item is string => Boolean(item))
                  .map((item) => JSON.parse(item) as GalleryItem);
              } else if (Array.isArray(ids)) {
                normalized.gallery = [];
              }
            } catch {
              // keep inline gallery if split read fails
            }
          }

          return {
            ...normalized,
            version: typeof normalized.version === 'number' ? normalized.version : 1,
            updatedAt: normalized.updatedAt || new Date().toISOString(),
          };
        }
      }
      const seeded = createDefaultPortfolio();
      await savePortfolio(seeded, { preserveVersion: true });
      return seeded;
    } catch {
      return getMemoryStore().portfolio;
    }
  }

  if (!isVercelRuntime()) {
    const local = readJsonFile<unknown>(LOCAL_PORTFOLIO_FILE);
    if (isValidExactPortfolio(local)) {
      const normalized = normalizePortfolioData(local);
      return {
        ...normalized,
        version: typeof normalized.version === 'number' ? normalized.version : 1,
        updatedAt: normalized.updatedAt || new Date().toISOString(),
      };
    }
    const seeded = createDefaultPortfolio();
    writeJsonFile(LOCAL_PORTFOLIO_FILE, seeded);
    getMemoryStore().portfolio = seeded;
    return seeded;
  }

  return getMemoryStore().portfolio;
}

export async function savePortfolio(
  next: PortfolioData,
  options: { preserveVersion?: boolean } = {}
): Promise<PortfolioData> {
  const currentMem = getMemoryStore();
  const toSave: PortfolioData = options.preserveVersion
    ? {
        ...next,
        version: typeof next.version === 'number' ? next.version : 1,
        updatedAt: next.updatedAt || new Date().toISOString(),
      }
    : {
        ...next,
        version: Math.max(1, next.version || currentMem.portfolio.version || 1),
        updatedAt: next.updatedAt || new Date().toISOString(),
      };

  const versionMeta: Omit<VersionInfo, 'storageMode'> = {
    version: toSave.version || 1,
    filesVersion: currentMem.filesVersion,
    updatedAt: toSave.updatedAt || new Date().toISOString(),
  };

  const kv = getKvConfig();
  if (kv) {
    let previousIds: string[] = [];
    try {
      const mgetMeta = await kvCommand<(string | null)[]>(['MGET', VERSION_KEY, GALLERY_IDS_KEY]);
      const existingVerRaw = Array.isArray(mgetMeta) ? mgetMeta[0] : null;
      const existingIdsRaw = Array.isArray(mgetMeta) ? mgetMeta[1] : null;
      if (existingVerRaw) {
        const parsed = JSON.parse(existingVerRaw) as Partial<VersionInfo>;
        if (typeof parsed.filesVersion === 'number') {
          versionMeta.filesVersion = parsed.filesVersion;
        }
      }
      if (existingIdsRaw) {
        const parsedIds = JSON.parse(existingIdsRaw);
        if (Array.isArray(parsedIds)) previousIds = parsedIds as string[];
      }
    } catch {
      // ignore
    }

    const galleryItems = Array.isArray(toSave.gallery) ? toSave.gallery : [];
    const nextIds = galleryItems.map((item) => item.id);
    const removedIds = previousIds.filter((id) => !nextIds.includes(id));
    const coreWithoutGallery: PortfolioData = { ...toSave, gallery: [] };

    await Promise.all([
      kvCommand(['SET', DATA_KEY, JSON.stringify(coreWithoutGallery)]),
      kvCommand(['SET', GALLERY_IDS_KEY, JSON.stringify(nextIds)]),
      kvCommand(['SET', VERSION_KEY, JSON.stringify(versionMeta)]),
      ...galleryItems.map((item) => kvCommand(['SET', galleryItemKey(item.id), JSON.stringify(item)])),
      ...removedIds.map((id) => kvCommand(['DEL', galleryItemKey(id)])),
    ]);
    currentMem.portfolio = toSave;
    return toSave;
  }

  if (!isVercelRuntime()) {
    writeJsonFile(LOCAL_PORTFOLIO_FILE, toSave);
  }
  currentMem.portfolio = toSave;
  return toSave;
}

export async function getPortfolioVersion(): Promise<VersionInfo> {
  const storageMode = getStorageMode();
  const kv = getKvConfig();
  if (kv) {
    try {
      const raw = await kvCommand<string | null>(['GET', VERSION_KEY]);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<VersionInfo>;
        if (typeof parsed.version === 'number' && typeof parsed.updatedAt === 'string') {
          return {
            version: parsed.version,
            filesVersion: typeof parsed.filesVersion === 'number' ? parsed.filesVersion : 1,
            updatedAt: parsed.updatedAt,
            storageMode,
          };
        }
      }
      const full = await getPortfolio();
      const meta = {
        version: full.version || 1,
        filesVersion: getMemoryStore().filesVersion,
        updatedAt: full.updatedAt || new Date().toISOString(),
      };
      await kvCommand(['SET', VERSION_KEY, JSON.stringify(meta)]);
      return { ...meta, storageMode };
    } catch {
      const mem = getMemoryStore();
      return {
        version: mem.portfolio.version || 1,
        filesVersion: mem.filesVersion,
        updatedAt: mem.portfolio.updatedAt || new Date().toISOString(),
        storageMode,
      };
    }
  }

  const current = await getPortfolio();
  const mem = getMemoryStore();
  return {
    version: current.version || 1,
    filesVersion: mem.filesVersion,
    updatedAt: current.updatedAt || new Date().toISOString(),
    storageMode,
  };
}

async function bumpFilesVersion(): Promise<number> {
  const mem = getMemoryStore();
  mem.filesVersion += 1;
  const kv = getKvConfig();
  if (kv) {
    const current = await getPortfolioVersion();
    const nextFilesVersion = current.filesVersion + 1;
    mem.filesVersion = nextFilesVersion;
    await kvCommand([
      'SET',
      VERSION_KEY,
      JSON.stringify({
        version: current.version,
        filesVersion: nextFilesVersion,
        updatedAt: new Date().toISOString(),
      }),
    ]);
    return nextFilesVersion;
  }
  return mem.filesVersion;
}

type StoredFileMetaRecord = {
  filename: string;
  size: number;
  uploadedAt: string;
  mimeType: string;
};

function fileItemKey(filename: string): string {
  return `${FILE_ITEM_PREFIX}${encodeURIComponent(filename)}`;
}

async function readAllStoredFiles(): Promise<StoredUploadedFile[]> {
  if (!isVercelRuntime() && !getKvConfig()) {
    const local = readJsonFile<StoredUploadedFile[]>(LOCAL_FILES_FILE);
    if (Array.isArray(local)) return local;
  }

  const kv = getKvConfig();
  if (kv) {
    try {
      const raw = await kvCommand<string | null>(['GET', FILES_KEY]);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as StoredUploadedFile[];
      }
      return [];
    } catch {
      return getMemoryStore().files;
    }
  }

  return getMemoryStore().files;
}

export async function listUploadedFileMetas(): Promise<UploadedFileMeta[]> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const rawMeta = await kvCommand<string | null>(['GET', FILES_META_KEY]);
      if (rawMeta) {
        const parsed = JSON.parse(rawMeta) as StoredFileMetaRecord[];
        if (Array.isArray(parsed)) {
          return parsed.map((f) => ({
            filename: f.filename,
            size: f.size,
            uploadedAt: f.uploadedAt,
            url: `/api/downloads/${encodeURIComponent(f.filename)}?v=${encodeURIComponent(f.uploadedAt)}`,
          }));
        }
      }
      // Fallback to legacy single-key array if present
      const legacyFiles = await readAllStoredFiles();
      return legacyFiles.map((f) => ({
        filename: f.filename,
        size: f.size,
        uploadedAt: f.uploadedAt,
        url: `/api/downloads/${encodeURIComponent(f.filename)}?v=${encodeURIComponent(f.uploadedAt)}`,
      }));
    } catch {
      // fall through to memory store
    }
  }

  const files = await readAllStoredFiles();
  return files.map((f) => ({
    filename: f.filename,
    size: f.size,
    uploadedAt: f.uploadedAt,
    url: `/api/downloads/${encodeURIComponent(f.filename)}?v=${encodeURIComponent(f.uploadedAt)}`,
  }));
}

export async function getUploadedFileByName(filename: string): Promise<StoredUploadedFile | null> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const raw = await kvCommand<string | null>(['GET', fileItemKey(filename)]);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredUploadedFile;
        if (parsed && parsed.filename) return parsed;
      }
    } catch {
      // fall through
    }
  }

  const files = await readAllStoredFiles();
  return files.find((f) => f.filename === filename) || null;
}

export async function upsertUploadedFile(file: StoredUploadedFile): Promise<UploadedFileMeta> {
  const kv = getKvConfig();
  if (kv) {
    const existing = await listUploadedFileMetas();
    const metaEntry: StoredFileMetaRecord = {
      filename: file.filename,
      size: file.size,
      uploadedAt: file.uploadedAt,
      mimeType: file.mimeType,
    };
    const nextMeta: StoredFileMetaRecord[] = [
      metaEntry,
      ...existing
        .filter((item) => item.filename !== file.filename)
        .map((item) => ({
          filename: item.filename,
          size: item.size,
          uploadedAt: item.uploadedAt,
          mimeType: item.filename.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'audio/mpeg',
        })),
    ].slice(0, 12);

    await Promise.all([
      kvCommand(['SET', fileItemKey(file.filename), JSON.stringify(file)]),
      kvCommand(['SET', FILES_META_KEY, JSON.stringify(nextMeta)]),
    ]);
    getMemoryStore().files = [
      file,
      ...getMemoryStore().files.filter((item) => item.filename !== file.filename),
    ].slice(0, 12);
    await bumpFilesVersion();
  } else {
    const current = await readAllStoredFiles();
    const next = [file, ...current.filter((item) => item.filename !== file.filename)].slice(0, 12);
    if (!isVercelRuntime()) {
      writeJsonFile(LOCAL_FILES_FILE, next);
    }
    getMemoryStore().files = next;
    await bumpFilesVersion();
  }

  return {
    filename: file.filename,
    size: file.size,
    uploadedAt: file.uploadedAt,
    url: `/api/downloads/${encodeURIComponent(file.filename)}?v=${encodeURIComponent(file.uploadedAt)}`,
  };
}

export async function deleteUploadedFile(filename: string): Promise<void> {
  const kv = getKvConfig();
  if (kv) {
    const existing = await listUploadedFileMetas();
    const nextMeta: StoredFileMetaRecord[] = existing
      .filter((item) => item.filename !== filename)
      .map((item) => ({
        filename: item.filename,
        size: item.size,
        uploadedAt: item.uploadedAt,
        mimeType: item.filename.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'audio/mpeg',
      }));
    await Promise.all([
      kvCommand(['DEL', fileItemKey(filename)]),
      kvCommand(['SET', FILES_META_KEY, JSON.stringify(nextMeta)]),
    ]);
    getMemoryStore().files = getMemoryStore().files.filter((item) => item.filename !== filename);
    await bumpFilesVersion();
    return;
  }

  const current = await readAllStoredFiles();
  const next = current.filter((item) => item.filename !== filename);
  if (!isVercelRuntime()) {
    writeJsonFile(LOCAL_FILES_FILE, next);
  }
  getMemoryStore().files = next;
  await bumpFilesVersion();
}

export async function listContactSubmissions(): Promise<ContactSubmission[]> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const raw = await kvCommand<string | null>(['GET', SUBMISSIONS_KEY]);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as ContactSubmission[];
      }
      return [];
    } catch {
      return getMemoryStore().submissions;
    }
  }

  if (!isVercelRuntime()) {
    const local = readJsonFile<ContactSubmission[]>(LOCAL_SUBMISSIONS_FILE);
    if (Array.isArray(local)) return local;
  }

  return getMemoryStore().submissions;
}

export async function addContactSubmission(item: ContactSubmission): Promise<void> {
  const current = await listContactSubmissions();
  const next = [item, ...current.filter((entry) => entry.id !== item.id)].slice(0, 100);
  const kv = getKvConfig();
  if (kv) {
    await kvCommand(['SET', SUBMISSIONS_KEY, JSON.stringify(next)]);
  } else if (!isVercelRuntime()) {
    writeJsonFile(LOCAL_SUBMISSIONS_FILE, next);
  }
  getMemoryStore().submissions = next;
}

export async function deleteContactSubmission(id: string): Promise<void> {
  const current = await listContactSubmissions();
  const next = current.filter((entry) => entry.id !== id);
  const kv = getKvConfig();
  if (kv) {
    await kvCommand(['SET', SUBMISSIONS_KEY, JSON.stringify(next)]);
  } else if (!isVercelRuntime()) {
    writeJsonFile(LOCAL_SUBMISSIONS_FILE, next);
  }
  getMemoryStore().submissions = next;
}

export async function getStoredAdminHash(): Promise<string | null> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const hash = await kvCommand<string | null>(['GET', ADMIN_HASH_KEY]);
      return hash || null;
    } catch {
      return getMemoryStore().adminHash;
    }
  }

  if (!isVercelRuntime()) {
    const parsed = readJsonFile<{ hash?: string }>(LOCAL_ADMIN_FILE);
    if (parsed?.hash) return parsed.hash;
  }

  return getMemoryStore().adminHash;
}

export async function setStoredAdminHash(hash: string): Promise<void> {
  const kv = getKvConfig();
  if (kv) {
    await kvCommand(['SET', ADMIN_HASH_KEY, hash]);
    getMemoryStore().adminHash = hash;
    return;
  }

  if (!isVercelRuntime()) {
    const existing = readJsonFile<{ hash?: string; recoveryHash?: string }>(LOCAL_ADMIN_FILE) || {};
    writeJsonFile(LOCAL_ADMIN_FILE, { ...existing, hash });
  }
  getMemoryStore().adminHash = hash;
}

export async function getStoredRecoveryHash(): Promise<string | null> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const hash = await kvCommand<string | null>(['GET', ADMIN_RECOVERY_HASH_KEY]);
      return hash || null;
    } catch {
      return getMemoryStore().recoveryHash;
    }
  }

  if (!isVercelRuntime()) {
    const parsed = readJsonFile<{ hash?: string; recoveryHash?: string }>(LOCAL_ADMIN_FILE);
    if (parsed?.recoveryHash) return parsed.recoveryHash;
  }

  return getMemoryStore().recoveryHash;
}

export async function setStoredRecoveryHash(recoveryHash: string): Promise<void> {
  const kv = getKvConfig();
  if (kv) {
    await kvCommand(['SET', ADMIN_RECOVERY_HASH_KEY, recoveryHash]);
    getMemoryStore().recoveryHash = recoveryHash;
    return;
  }

  if (!isVercelRuntime()) {
    const existing =
      readJsonFile<{ hash?: string; recoveryHash?: string; extraLogins?: ExtraAdminLoginRecord[] }>(
        LOCAL_ADMIN_FILE
      ) || {};
    writeJsonFile(LOCAL_ADMIN_FILE, { ...existing, recoveryHash });
  }
  getMemoryStore().recoveryHash = recoveryHash;
}

export async function getExtraAdminLogins(): Promise<ExtraAdminLoginRecord[]> {
  const kv = getKvConfig();
  if (kv) {
    try {
      const raw = await kvCommand<string | null>(['GET', ADMIN_EXTRA_LOGINS_KEY]);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as ExtraAdminLoginRecord[];
      }
      return [];
    } catch {
      return getMemoryStore().extraLogins;
    }
  }

  if (!isVercelRuntime()) {
    const parsed = readJsonFile<{ extraLogins?: ExtraAdminLoginRecord[] }>(LOCAL_ADMIN_FILE);
    if (Array.isArray(parsed?.extraLogins)) return parsed.extraLogins;
  }

  return getMemoryStore().extraLogins;
}

async function saveExtraAdminLogins(list: ExtraAdminLoginRecord[]): Promise<void> {
  const kv = getKvConfig();
  if (kv) {
    await kvCommand(['SET', ADMIN_EXTRA_LOGINS_KEY, JSON.stringify(list)]);
    getMemoryStore().extraLogins = list;
    return;
  }

  if (!isVercelRuntime()) {
    const existing =
      readJsonFile<{ hash?: string; recoveryHash?: string; extraLogins?: ExtraAdminLoginRecord[] }>(
        LOCAL_ADMIN_FILE
      ) || {};
    writeJsonFile(LOCAL_ADMIN_FILE, { ...existing, extraLogins: list });
  }
  getMemoryStore().extraLogins = list;
}

export async function addExtraAdminLogin(
  record: ExtraAdminLoginRecord
): Promise<ExtraAdminLoginRecord[]> {
  const current = await getExtraAdminLogins();
  const next = [record, ...current].slice(0, 20);
  await saveExtraAdminLogins(next);
  return next;
}

export async function deleteExtraAdminLogin(id: string): Promise<ExtraAdminLoginRecord[]> {
  const current = await getExtraAdminLogins();
  const next = current.filter((item) => item.id !== id);
  await saveExtraAdminLogins(next);
  return next;
}
