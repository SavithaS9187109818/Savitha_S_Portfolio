import {
  handleAdminLoginRequest,
  handleAdminLogoutRequest,
  handleAdminSecurityRequest,
  handleAdminStatusRequest,
  handleAdminSubmissionsRequest,
  type ApiRequestLike,
  type ApiResponseLike,
} from '../../lib/apiHandlers.js';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  const raw = req.query?.action;
  const action = (Array.isArray(raw) ? String(raw[0] ?? '') : typeof raw === 'string' ? raw : '').toLowerCase();

  if (action === 'status') {
    await handleAdminStatusRequest(req, res);
    return;
  }
  if (action === 'login') {
    await handleAdminLoginRequest(req, res);
    return;
  }
  if (action === 'logout') {
    await handleAdminLogoutRequest(req, res);
    return;
  }
  if (action === 'security') {
    await handleAdminSecurityRequest(req, res);
    return;
  }
  if (action === 'submissions') {
    await handleAdminSubmissionsRequest(req, res);
    return;
  }

  res.status(404).json({ error: 'Admin endpoint not found' });
}
