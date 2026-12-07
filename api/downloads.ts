import { handleDownloadsListRequest, type ApiRequestLike, type ApiResponseLike } from '../lib/apiHandlers.js';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  await handleDownloadsListRequest(req, res);
}
