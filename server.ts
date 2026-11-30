import express from 'express';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function extractDriveId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{15,100}$/.test(trimmed)) return trimmed;

  const pathMatch = trimmed.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{15,100})/);
  if (pathMatch?.[1]) return pathMatch[1];

  try {
    const parsed = new URL(trimmed);
    const id = parsed.searchParams.get('id');
    if (id && /^[a-zA-Z0-9_-]{15,100}$/.test(id)) return id;
  } catch {}
  return null;
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '169.254.169.254'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchGoogleDriveFile(fileId: string): Promise<Response> {
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept': 'application/pdf,application/octet-stream,*/*'
  };

  // Primary direct usercontent endpoint (handles most public files immediately)
  const directUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
  let response = await fetch(directUrl, {
    method: 'GET',
    headers,
    redirect: 'follow'
  });

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/html')) {
    return response;
  }

  // Handle Google Drive large-file virus scan HTML confirmation page
  const html = await response.text();
  const cookies = response.headers.get('set-cookie');

  const actionMatch = html.match(/action="([^"]+)"/i);
  const confirmMatch =
    html.match(/name="confirm"\s+value="([^"]+)"/i) ||
    html.match(/confirm=([0-9A-Za-z_+-]+)/i);
  const uuidMatch =
    html.match(/name="uuid"\s+value="([^"]+)"/i) ||
    html.match(/uuid=([0-9A-Za-z_+-]+)/i);
  const atMatch = html.match(/name="at"\s+value="([^"]+)"/i);

  if (confirmMatch || uuidMatch) {
    const baseAction = actionMatch?.[1]?.startsWith('http')
      ? actionMatch[1]
      : 'https://drive.usercontent.google.com/download';
    const confirmUrl = new URL(baseAction);
    confirmUrl.searchParams.set('id', fileId);
    confirmUrl.searchParams.set('export', 'download');
    confirmUrl.searchParams.set('confirm', confirmMatch?.[1] || 't');
    if (uuidMatch?.[1]) confirmUrl.searchParams.set('uuid', uuidMatch[1]);
    if (atMatch?.[1]) confirmUrl.searchParams.set('at', atMatch[1]);

    const retryHeaders: Record<string, string> = { ...headers };
    if (cookies) {
      retryHeaders['Cookie'] = cookies
        .split(',')
        .map((c) => c.split(';')[0].trim())
        .join('; ');
    }

    response = await fetch(confirmUrl.toString(), {
      method: 'GET',
      headers: retryHeaders,
      redirect: 'follow'
    });
    return response;
  }

  // Fallback to classic uc?export=download endpoint
  const fallbackUrl = `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(fileId)}`;
  return fetch(fallbackUrl, {
    method: 'GET',
    headers,
    redirect: 'follow'
  });
}

async function startServer() {
  const app = express();

  app.get('/api/drive-download', async (req, res) => {
    try {
      const idParam = typeof req.query.id === 'string' ? req.query.id : '';
      const urlParam = typeof req.query.url === 'string' ? req.query.url : '';

      const driveId = extractDriveId(idParam || urlParam);
      let upstream: Response;

      if (driveId) {
        upstream = await fetchGoogleDriveFile(driveId);
      } else if (urlParam && isSafeExternalUrl(urlParam)) {
        upstream = await fetch(urlParam, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            'Accept': 'application/pdf,application/octet-stream,*/*'
          },
          redirect: 'follow'
        });
      } else {
        return res.status(400).json({
          error: 'সঠিক গুগল ড্রাইভ আইডি বা পাবলিক লিংক প্রদান করুন।'
        });
      }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: 'গুগল ড্রাইভ থেকে বইটি ডাউনলোড করা যায়নি। লিংকটি Public করা আছে কিনা যাচাই করুন।'
        });
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        return res.status(403).json({
          error: 'ফাইলটি পাবলিক নয় অথবা সরাসরি ডাউনলোড অনুমোদিত নয়। ড্রাইভ শেয়ারিং "Anyone with the link" করুন।'
        });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'public, max-age=86400');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      const contentDisposition = upstream.headers.get('content-disposition');
      if (contentDisposition) {
        res.setHeader('Content-Disposition', contentDisposition);
      }

      if (upstream.body) {
        const nodeStream = Readable.fromWeb(upstream.body as any);
        nodeStream.on('error', (err) => {
          console.warn('Stream error while proxying Drive PDF:', err);
          if (!res.headersSent) {
            res.status(502).end();
          } else {
            res.end();
          }
        });
        nodeStream.pipe(res);
      } else {
        const arrBuf = await upstream.arrayBuffer();
        res.send(Buffer.from(arrBuf));
      }
    } catch (err) {
      console.error('Error in /api/drive-download:', err);
      if (!res.headersSent) {
        res.status(500).json({
          error: 'সার্ভার থেকে বইটি ডাউনলোড করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
        });
      }
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Ibadat Tracker] Server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer();
