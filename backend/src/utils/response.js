import fs from 'node:fs/promises';
import path from 'node:path';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
};

export function sendJson(response, payload, status = 200) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  response.end(body);
}

export function sendError(response, status, code, message) {
  sendJson(response, {
    error: {
      code,
      message
    }
  }, status);
}

export function sendBuffer(response, body, contentType, filename) {
  const headers = {
    'Content-Type': contentType,
    'Content-Length': body.length
  };

  if (filename) {
    headers['Content-Disposition'] = `attachment; filename="${filename.replace(/"/g, '')}"`;
  }

  response.writeHead(200, headers);
  response.end(body);
}

export async function serveStaticFile(response, filePath, rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedFile = path.resolve(filePath);

  if (!resolvedFile.startsWith(resolvedRoot)) {
    sendError(response, 403, 'forbidden', 'Static file path is outside the frontend directory.');
    return;
  }

  try {
    const stats = await fs.stat(resolvedFile);
    if (!stats.isFile()) {
      throw new Error('not a file');
    }

    const body = await fs.readFile(resolvedFile);
    const contentType = CONTENT_TYPES[path.extname(resolvedFile).toLowerCase()] || 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body.length
    });
    response.end(body);
  } catch {
    sendError(response, 404, 'not_found', 'Frontend asset not found.');
  }
}
