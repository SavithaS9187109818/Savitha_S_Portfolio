import { handleVersionRequest, type ApiRequestLike, type ApiResponseLike } from '../lib/apiHandlers';

export default async function handler(req: ApiRequestLike, res: ApiResponseLike): Promise<void> {
  await handleVersionRequest(req, res);
}
