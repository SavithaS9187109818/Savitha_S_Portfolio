import { handleVersionRequest, type ApiRequestLike, type ApiResponseLike } from '../lib/apiHandlers.js';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  await handleVersionRequest(req, res);
}
