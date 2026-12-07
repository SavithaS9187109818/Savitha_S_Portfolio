import { handlePortfolioRequest, type ApiRequestLike, type ApiResponseLike } from '../lib/apiHandlers.js';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  await handlePortfolioRequest(req, res);
}
