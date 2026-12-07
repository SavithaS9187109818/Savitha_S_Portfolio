import 'dotenv/config';
import express, { type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  handleAdminLoginRequest,
  handleAdminLogoutRequest,
  handleAdminSecurityRequest,
  handleAdminStatusRequest,
  handleAdminSubmissionDeleteRequest,
  handleAdminSubmissionsRequest,
  handleContactRequest,
  handleDownloadItemRequest,
  handleDownloadsListRequest,
  handleHealthRequest,
  handlePortfolioRequest,
  handleUploadCvRequest,
  handleVersionRequest,
  type BroadcastFn,
} from './lib/apiHandlers.js';
import { setNoStoreHeaders } from './lib/security.js';

const PORT = Number(process.env.PORT || 3000);
const sseClients = new Set<Response>();

const broadcastVersionUpdate: BroadcastFn = (payload) => {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(line);
    } catch {
      sseClients.delete(client);
    }
  }
};

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/version', async (req, res) => {
    await handleVersionRequest(req, res);
  });

  app.get('/api/health', async (req, res) => {
    await handleHealthRequest(req, res);
  });

  app.all('/api/portfolio', async (req, res) => {
    await handlePortfolioRequest(req, res, broadcastVersionUpdate);
  });

  app.get('/api/admin/status', async (req, res) => {
    await handleAdminStatusRequest(req, res);
  });

  app.post('/api/admin/login', async (req, res) => {
    await handleAdminLoginRequest(req, res);
  });

  app.post('/api/admin/logout', async (req, res) => {
    await handleAdminLogoutRequest(req, res);
  });

  app.all('/api/admin/security', async (req, res) => {
    await handleAdminSecurityRequest(req, res);
  });

  app.get('/api/admin/submissions', async (req, res) => {
    await handleAdminSubmissionsRequest(req, res);
  });

  app.delete('/api/admin/submissions/:id', async (req, res) => {
    await handleAdminSubmissionDeleteRequest(req, res, req.params.id);
  });

  app.post('/api/contact', async (req, res) => {
    await handleContactRequest(req, res);
  });

  app.get('/api/downloads', async (req, res) => {
    await handleDownloadsListRequest(req, res);
  });

  app.all('/api/downloads/:filename', async (req, res) => {
    await handleDownloadItemRequest(req, res, req.params.filename, broadcastVersionUpdate);
  });

  app.post('/api/upload-cv', async (req, res) => {
    await handleUploadCvRequest(req, res, broadcastVersionUpdate);
  });

  app.get('/api/events', (req, res) => {
    setNoStoreHeaders(res);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ connected: true })}\n\n`);

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
