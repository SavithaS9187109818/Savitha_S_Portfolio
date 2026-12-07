import { handleAdminSubmissionDeleteRequest, type ApiRequestLike, type ApiResponseLike } from '../../../lib/apiHandlers.js';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  const raw = req.query?.id;
  const id = Array.isArray(raw) ? String(raw[0] ?? '') : typeof raw === 'string' ? raw : '';
  await handleAdminSubmissionDeleteRequest(req, res, id);
}
