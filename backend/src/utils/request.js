export function readRequestBody(request, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    request.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`Request body exceeds limit of ${maxBytes} bytes.`));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });

    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

export async function parseJsonBody(request, maxBytes) {
  const body = await readRequestBody(request, maxBytes);
  if (!body.length) {
    return {};
  }
  return JSON.parse(body.toString('utf8'));
}

export function parseMultipart(contentType, body) {
  const boundary = extractBoundary(contentType);
  if (!boundary) {
    throw new Error('Multipart content type is missing a boundary.');
  }

  const boundaryBuffer = Buffer.from(`--${boundary}`);
  const headerSeparator = Buffer.from('\r\n\r\n');
  const files = {};
  const filesList = [];
  const fields = {};
  let cursor = body.indexOf(boundaryBuffer);

  while (cursor !== -1) {
    let partStart = cursor + boundaryBuffer.length;
    if (body.subarray(partStart, partStart + 2).toString('latin1') === '--') {
      break;
    }
    if (body.subarray(partStart, partStart + 2).toString('latin1') === '\r\n') {
      partStart += 2;
    }

    const nextBoundary = body.indexOf(boundaryBuffer, partStart);
    if (nextBoundary === -1) {
      break;
    }

    let part = body.subarray(partStart, nextBoundary);
    if (part.subarray(part.length - 2).toString('latin1') === '\r\n') {
      part = part.subarray(0, part.length - 2);
    }

    const headerEnd = part.indexOf(headerSeparator);
    if (headerEnd !== -1) {
      const rawHeaders = part.subarray(0, headerEnd).toString('latin1');
      const content = part.subarray(headerEnd + headerSeparator.length);
      const disposition = rawHeaders.match(/content-disposition:\s*form-data;([^\r\n]+)/i)?.[1] || '';
      const name = disposition.match(/name="([^"]+)"/i)?.[1];
      const filename = disposition.match(/filename="([^"]*)"/i)?.[1];
      const partContentType = rawHeaders.match(/content-type:\s*([^\r\n]+)/i)?.[1]?.trim() || 'application/octet-stream';

      if (name && filename !== undefined) {
        const file = {
          fieldName: name,
          filename: filename || 'upload.bin',
          contentType: partContentType,
          buffer: content
        };
        files[name] = file;
        filesList.push(file);
      } else if (name) {
        fields[name] = content.toString('utf8');
      }
    }

    cursor = nextBoundary;
  }

  return { files, filesList, fields };
}

function extractBoundary(contentType) {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  return match?.[1] || match?.[2] || '';
}
