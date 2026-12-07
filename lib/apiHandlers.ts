import { createDefaultPortfolio } from './defaultPortfolio.js';
import {
  hashPasscode,
  issueSessionToken,
  sanitizePortfolioInput,
  sanitizeSafeFilename,
  sanitizeSubmissionInput,
  setNoStoreHeaders,
  timingSafeEqualString,
  verifyPasscodeHash,
  verifySessionToken,
} from './security.js';
import {
  addContactSubmission,
  addExtraAdminLogin,
  deleteContactSubmission,
  deleteExtraAdminLogin,
  deleteUploadedFile,
  getExtraAdminLogins,
  getPortfolio,
  getPortfolioVersion,
  getStorageMode,
  getStoredAdminHash,
  getStoredRecoveryHash,
  getUploadedFileByName,
  listContactSubmissions,
  listUploadedFileMetas,
  savePortfolio,
  setStoredAdminHash,
  setStoredRecoveryHash,
  upsertUploadedFile,
} from './storage.js';

export interface ApiRequestLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface ApiResponseLike {
  status: (code: number) => ApiResponseLike;
  json: (data: unknown) => void;
  send?: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end?: (chunk?: unknown) => void;
}

export type BroadcastFn = (payload: {
  version: number;
  filesVersion: number;
  updatedAt: string;
}) => void;

function getHeader(req: ApiRequestLike, name: string): string | undefined {
  const val = req.headers[name.toLowerCase()] ?? req.headers[name];
  if (Array.isArray(val)) return val[0];
  return val;
}

function parseBody(req: ApiRequestLike): Record<string, unknown> {
  if (!req.body) return {};
  if (Buffer.isBuffer(req.body)) {
    try {
      const parsed = JSON.parse(req.body.toString('utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

async function getTokenKeyMaterial(): Promise<string | undefined> {
  const storedHash = await getStoredAdminHash();
  return storedHash || undefined;
}

export async function handleVersionRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const info = await getPortfolioVersion();
  res.setHeader('X-Storage-Mode', info.storageMode);
  res.status(200).json(info);
}

export async function handleHealthRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const info = await getPortfolioVersion();
  res.setHeader('X-Storage-Mode', info.storageMode);
  res.status(200).json({
    ok: true,
    ...info,
    database:
      info.storageMode === 'cloud'
        ? 'upstash-redis'
        : info.storageMode === 'file'
          ? 'local-file'
          : 'ephemeral-memory',
    crossDevicePersistent: info.storageMode !== 'ephemeral',
  });
}

export async function handlePortfolioRequest(
  req: ApiRequestLike,
  res: ApiResponseLike,
  onBroadcast?: BroadcastFn
): Promise<void> {
  setNoStoreHeaders(res);
  const storageMode = getStorageMode();
  res.setHeader('X-Storage-Mode', storageMode);

  if (req.method === 'GET') {
    const portfolio = await getPortfolio();
    res.status(200).json({
      ...portfolio,
      storageMode,
    });
    return;
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const authHeader = getHeader(req, 'authorization');
    const keyMaterial = await getTokenKeyMaterial();
    if (!verifySessionToken(authHeader, keyMaterial)) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const body = parseBody(req);
    const current = await getPortfolio();

    if (req.method === 'POST' && body.action === 'reset') {
      const resetData = {
        ...createDefaultPortfolio(),
        version: (current.version || 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      const saved = await savePortfolio(resetData);
      const ver = await getPortfolioVersion();
      onBroadcast?.({ version: ver.version, filesVersion: ver.filesVersion, updatedAt: ver.updatedAt });
      res.status(200).json({ ...saved, storageMode });
      return;
    }

    try {
      const sanitized = sanitizePortfolioInput(body.portfolio ?? body, current);
      const saved = await savePortfolio(sanitized);
      const ver = await getPortfolioVersion();
      onBroadcast?.({ version: ver.version, filesVersion: ver.filesVersion, updatedAt: ver.updatedAt });
      res.status(200).json({ ...saved, storageMode });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Database save failed.';
      res.status(502).json({ error: message, storageMode });
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

export async function handleAdminStatusRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const storageMode = getStorageMode();
  res.setHeader('X-Storage-Mode', storageMode);

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const envRecoveryKey = (process.env.ADMIN_RECOVERY_KEY || '').trim();
  const [storedHash, storedRecoveryHash] = await Promise.all([
    getStoredAdminHash(),
    getStoredRecoveryHash(),
  ]);
  const envManaged = envPasscode.length > 0;
  const needsSetup = !envManaged && !storedHash;
  const authHeader = getHeader(req, 'authorization');
  const authenticated = verifySessionToken(authHeader, storedHash || undefined);

  res.status(200).json({
    needsSetup,
    envManaged,
    hasRecoveryKey: envRecoveryKey.length > 0 || Boolean(storedRecoveryHash),
    hasStoredRecovery: Boolean(storedRecoveryHash),
    hasEnvRecovery: envRecoveryKey.length > 0,
    authenticated,
    storageMode,
  });
}

export async function handleAdminLoginRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const storageMode = getStorageMode();
  res.setHeader('X-Storage-Mode', storageMode);

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const envRecoveryKey = (process.env.ADMIN_RECOVERY_KEY || '').trim();
  const [storedHash, storedRecoveryHash] = await Promise.all([
    getStoredAdminHash(),
    getStoredRecoveryHash(),
  ]);
  const envManaged = envPasscode.length > 0;
  const needsSetup = !envManaged && !storedHash;

  const body = parseBody(req);
  const action = typeof body.action === 'string' ? body.action : 'login';
  const rawPasscode =
    typeof body.password === 'string'
      ? body.password
      : typeof body.passcode === 'string'
        ? body.passcode
        : '';

  if (action === 'claim') {
    if (!needsSetup) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const candidate = rawPasscode.trim();
    if (candidate.length < 6 || candidate.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }
    const recoveryKeyInput = typeof body.recoveryKey === 'string' ? body.recoveryKey.trim() : '';
    if (recoveryKeyInput && (recoveryKeyInput.length < 6 || recoveryKeyInput.length > 128)) {
      res.status(400).json({ error: 'Recovery key must be between 6 and 128 characters.' });
      return;
    }
    const hash = hashPasscode(candidate);
    await setStoredAdminHash(hash);
    if (recoveryKeyInput) {
      await setStoredRecoveryHash(hashPasscode(recoveryKeyInput));
    }
    const session = issueSessionToken(hash);
    res.status(200).json({
      ok: true,
      ...session,
      storageMode,
      hasRecoveryKey: envRecoveryKey.length > 0 || Boolean(recoveryKeyInput || storedRecoveryHash),
    });
    return;
  }

  if (action === 'reset') {
    const recoveryKey = typeof body.recoveryKey === 'string' ? body.recoveryKey.trim() : '';
    const newPasscode =
      typeof body.newPasscode === 'string'
        ? body.newPasscode.trim()
        : typeof body.newPassword === 'string'
          ? body.newPassword.trim()
          : '';

    const hasAnyRecovery = envRecoveryKey.length > 0 || Boolean(storedRecoveryHash);
    if (!hasAnyRecovery) {
      res.status(400).json({
        error:
          'No recovery key is configured yet. Set ADMIN_RECOVERY_KEY in environment settings or configure a recovery key inside Admin Security.',
      });
      return;
    }

    const matchesEnv = Boolean(
      envRecoveryKey && recoveryKey && timingSafeEqualString(recoveryKey, envRecoveryKey)
    );
    const matchesStored = Boolean(
      storedRecoveryHash && recoveryKey && verifyPasscodeHash(recoveryKey, storedRecoveryHash)
    );

    if (!matchesEnv && !matchesStored) {
      res.status(401).json({ error: 'Invalid recovery key.' });
      return;
    }

    if (envManaged) {
      const session = issueSessionToken(storedHash || undefined);
      res.status(200).json({
        ok: true,
        ...session,
        storageMode,
        envManaged: true,
        message: 'Recovery key verified. ADMIN_PASSCODE is managed by environment secrets.',
      });
      return;
    }

    if (newPasscode.length < 6 || newPasscode.length > 128) {
      res.status(400).json({ error: 'New passcode must be between 6 and 128 characters.' });
      return;
    }

    const hash = hashPasscode(newPasscode);
    await setStoredAdminHash(hash);
    const session = issueSessionToken(hash);
    res.status(200).json({ ok: true, ...session, storageMode, envManaged: false });
    return;
  }

  // Standard login
  if (needsSetup) {
    res.status(400).json({
      error: 'Admin passcode has not been configured yet. Set your initial passcode below.',
      needsSetup: true,
    });
    return;
  }

  if (!rawPasscode) {
    res.status(400).json({ error: 'Passcode is required.' });
    return;
  }

  const trimmedPasscode = rawPasscode.trim();
  const candidates = trimmedPasscode && trimmedPasscode !== rawPasscode ? [rawPasscode, trimmedPasscode] : [rawPasscode];

  const primaryValid = envManaged
    ? candidates.some((candidate) => timingSafeEqualString(candidate, envPasscode))
    : Boolean(storedHash && candidates.some((candidate) => verifyPasscodeHash(candidate, storedHash)));

  let matchedExtra = false;
  if (!primaryValid) {
    const extraLogins = await getExtraAdminLogins();
    matchedExtra = extraLogins.some((item) =>
      candidates.some((candidate) => verifyPasscodeHash(candidate, item.hash))
    );
  }

  if (!primaryValid && !matchedExtra) {
    res.status(401).json({ error: 'Invalid passcode. Please check and try again.' });
    return;
  }

  const session = issueSessionToken(storedHash || undefined);
  res.status(200).json({ ok: true, ...session, storageMode });
}

export async function handleAdminLogoutRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  res.status(200).json({ ok: true });
}

function toPublicExtraLogins(list: Awaited<ReturnType<typeof getExtraAdminLogins>>) {
  return list.map(({ id, label, createdAt }) => ({ id, label, createdAt }));
}

export async function handleAdminSecurityRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const keyMaterial = await getTokenKeyMaterial();
  if (!verifySessionToken(getHeader(req, 'authorization'), keyMaterial)) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const envRecoveryKey = (process.env.ADMIN_RECOVERY_KEY || '').trim();
  const envManaged = envPasscode.length > 0;

  if (req.method === 'GET') {
    const [storedRecoveryHash, extraLogins] = await Promise.all([
      getStoredRecoveryHash(),
      getExtraAdminLogins(),
    ]);
    res.status(200).json({
      ok: true,
      envManaged,
      hasRecoveryKey: envRecoveryKey.length > 0 || Boolean(storedRecoveryHash),
      hasStoredRecovery: Boolean(storedRecoveryHash),
      extraLogins: toPublicExtraLogins(extraLogins),
    });
    return;
  }

  const body = parseBody(req);
  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'add-login') {
    const label =
      (typeof body.label === 'string' ? body.label.trim() : '').slice(0, 60) || 'Backup Login';
    const password =
      typeof body.password === 'string'
        ? body.password.trim()
        : typeof body.passcode === 'string'
          ? body.passcode.trim()
          : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }
    const nextList = await addExtraAdminLogin({
      id: `login-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      hash: hashPasscode(password),
      createdAt: new Date().toISOString(),
    });
    res.status(200).json({ ok: true, extraLogins: toPublicExtraLogins(nextList) });
    return;
  }

  if (action === 'delete-login') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      res.status(400).json({ error: 'Login ID is required.' });
      return;
    }
    const nextList = await deleteExtraAdminLogin(id);
    res.status(200).json({ ok: true, extraLogins: toPublicExtraLogins(nextList) });
    return;
  }

  const newPassword =
    typeof body.newPassword === 'string'
      ? body.newPassword.trim()
      : typeof body.newPasscode === 'string'
        ? body.newPasscode.trim()
        : '';
  const recoveryKey = typeof body.recoveryKey === 'string' ? body.recoveryKey.trim() : '';

  if (!newPassword && !recoveryKey) {
    res.status(400).json({ error: 'Enter a new passcode or recovery key to update.' });
    return;
  }

  if (newPassword) {
    if (envManaged) {
      res.status(400).json({
        error: 'Passcode is controlled by the ADMIN_PASSCODE environment variable on the server.',
      });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New passcode must be between 6 and 128 characters.' });
      return;
    }
  }

  if (recoveryKey && (recoveryKey.length < 6 || recoveryKey.length > 128)) {
    res.status(400).json({ error: 'Recovery key must be between 6 and 128 characters.' });
    return;
  }

  let nextSession: { token: string; expiresAt: number } | null = null;
  if (newPassword) {
    const hash = hashPasscode(newPassword);
    await setStoredAdminHash(hash);
    nextSession = issueSessionToken(hash);
  }

  if (recoveryKey) {
    await setStoredRecoveryHash(hashPasscode(recoveryKey));
  }

  const [storedRecoveryHash, extraLogins] = await Promise.all([
    getStoredRecoveryHash(),
    getExtraAdminLogins(),
  ]);
  res.status(200).json({
    ok: true,
    ...(nextSession || {}),
    envManaged,
    hasRecoveryKey: envRecoveryKey.length > 0 || Boolean(storedRecoveryHash),
    hasStoredRecovery: Boolean(storedRecoveryHash),
    extraLogins: toPublicExtraLogins(extraLogins),
  });
}

export async function handleContactRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const submission = sanitizeSubmissionInput(parseBody(req));
  if (!submission) {
    res.status(400).json({ error: 'Name, email, and message are required.' });
    return;
  }
  await addContactSubmission(submission);
  res.status(201).json({ ok: true, submission });
}

export async function handleAdminSubmissionsRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const keyMaterial = await getTokenKeyMaterial();
  if (!verifySessionToken(getHeader(req, 'authorization'), keyMaterial)) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const list = await listContactSubmissions();
  res.status(200).json(list);
}

export async function handleAdminSubmissionDeleteRequest(
  req: ApiRequestLike,
  res: ApiResponseLike,
  idParam?: string
): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'DELETE') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const keyMaterial = await getTokenKeyMaterial();
  if (!verifySessionToken(getHeader(req, 'authorization'), keyMaterial)) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const id = (idParam || (typeof req.query?.id === 'string' ? req.query.id : '')).trim();
  if (!id) {
    res.status(400).json({ error: 'Submission ID is required.' });
    return;
  }
  await deleteContactSubmission(id);
  res.status(200).json({ ok: true });
}

export async function handleDownloadsListRequest(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const metas = await listUploadedFileMetas();
  res.status(200).json(metas);
}

export async function handleUploadCvRequest(
  req: ApiRequestLike,
  res: ApiResponseLike,
  onBroadcast?: BroadcastFn
): Promise<void> {
  setNoStoreHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const keyMaterial = await getTokenKeyMaterial();
  if (!verifySessionToken(getHeader(req, 'authorization'), keyMaterial)) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const body = parseBody(req);
  const filename = sanitizeSafeFilename(body.filename);
  const base64Data = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';

  if (!filename || !/\.(pdf|mp3|wav|m4a|ogg|mpeg)$/i.test(filename)) {
    res.status(400).json({ error: 'Valid PDF or audio filename is required.' });
    return;
  }
  if (!base64Data || base64Data.length > 6_000_000) {
    res.status(400).json({ error: 'Invalid or oversized file payload.' });
    return;
  }

  const mimeMatch = base64Data.match(/^data:([^;]+);base64,/i);
  const mimeType = mimeMatch
    ? mimeMatch[1]
    : filename.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : 'audio/mpeg';
  const rawBase64 = base64Data.includes(';base64,') ? base64Data.split(';base64,').pop() || '' : base64Data;
  const approxBytes = Math.floor((rawBase64.length * 3) / 4);

  try {
    const meta = await upsertUploadedFile({
      filename,
      size: approxBytes,
      uploadedAt: new Date().toISOString(),
      mimeType,
      base64Data,
    });

    const ver = await getPortfolioVersion();
    onBroadcast?.({ version: ver.version, filesVersion: ver.filesVersion, updatedAt: ver.updatedAt });
    res.status(200).json({ ok: true, file: meta, storageMode: ver.storageMode });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'File upload failed.';
    res.status(502).json({ error: message });
  }
}

export async function handleDownloadItemRequest(
  req: ApiRequestLike,
  res: ApiResponseLike,
  filenameParam?: string,
  onBroadcast?: BroadcastFn
): Promise<void> {
  setNoStoreHeaders(res);
  const rawName = filenameParam || (typeof req.query?.filename === 'string' ? req.query.filename : '');
  const filename = sanitizeSafeFilename(decodeURIComponent(rawName || ''));

  if (!filename) {
    res.status(400).json({ error: 'Filename is required.' });
    return;
  }

  if (req.method === 'DELETE') {
    const keyMaterial = await getTokenKeyMaterial();
    if (!verifySessionToken(getHeader(req, 'authorization'), keyMaterial)) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    await deleteUploadedFile(filename);
    const ver = await getPortfolioVersion();
    onBroadcast?.({ version: ver.version, filesVersion: ver.filesVersion, updatedAt: ver.updatedAt });
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method === 'GET') {
    const file = await getUploadedFileByName(filename);
    if (!file) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const rawBase64 = file.base64Data.includes(';base64,')
      ? file.base64Data.split(';base64,').pop() || ''
      : file.base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');
    res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/"/g, '')}"`);
    res.setHeader('Content-Length', String(buffer.length));
    const sendFn = res.send?.bind(res);
    const endFn = res.end?.bind(res);
    if (sendFn) {
      res.status(200);
      sendFn(buffer);
    } else if (endFn) {
      res.status(200);
      endFn(buffer);
    } else {
      res.status(200).json({ filename: file.filename, url: file.base64Data });
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}
