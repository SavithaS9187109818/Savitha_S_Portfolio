import { handleDownloadItemRequest, type ApiRequestLike, type ApiResponseLike } from '../../lib/apiHandlers.js';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  const raw = req.query?.filename;
  const filename = Array.isArray(raw) ? String(raw[0] ?? '') : typeof raw === 'string' ? raw : '';
  await handleDownloadItemRequest(req, res, filename);
}
