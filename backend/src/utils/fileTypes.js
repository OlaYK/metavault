import path from 'node:path';

const MIME_BY_EXTENSION = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  exe: 'application/vnd.microsoft.portable-executable',
  dll: 'application/vnd.microsoft.portable-executable',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
  svg: 'image/svg+xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  txt: 'text/plain',
  eml: 'message/rfc822'
};

export function detectFileType(filename, buffer, contentType = '') {
  const extension = path.extname(filename || '').replace('.', '').toLowerCase();
  const detected = detectBySignature(buffer);
  const kind = detected.kind || kindFromExtension(extension);
  const category = categoryFromKind(kind, extension);
  const mime = detected.mime || MIME_BY_EXTENSION[extension] || contentType || 'application/octet-stream';
  const label = labelFromKind(kind, extension);

  return {
    extension,
    kind,
    category,
    mime,
    label,
    signature: detected.signature || ''
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function detectBySignature(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { kind: 'png', mime: 'image/png', signature: 'PNG' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'jpeg', mime: 'image/jpeg', signature: 'JPEG' };
  }
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return { kind: 'pdf', mime: 'application/pdf', signature: 'PDF' };
  }
  if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return { kind: 'zip', mime: 'application/zip', signature: 'ZIP' };
  }
  if (buffer.subarray(0, 2).toString('ascii') === 'MZ') {
    return { kind: 'pe', mime: 'application/vnd.microsoft.portable-executable', signature: 'MZ/PE' };
  }
  if (buffer.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) {
    return { kind: 'elf', mime: 'application/x-elf', signature: 'ELF' };
  }
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return { kind: 'mp3', mime: 'audio/mpeg', signature: 'ID3' };
  }
  if (buffer.length > 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { kind: 'mp4', mime: 'video/mp4', signature: 'ISO BMFF' };
  }
  if (looksLikeText(buffer)) {
    const text = buffer.subarray(0, 200).toString('utf8').trimStart();
    if (text.startsWith('{') || text.startsWith('[')) {
      return { kind: 'json', mime: 'application/json', signature: 'text/json' };
    }
    if (/^<!doctype html|^<html\b/i.test(text)) {
      return { kind: 'html', mime: 'text/html', signature: 'text/html' };
    }
    if (/^<svg\b/i.test(text)) {
      return { kind: 'svg', mime: 'image/svg+xml', signature: 'text/svg' };
    }
    if (text.startsWith('<')) {
      return { kind: 'xml', mime: 'application/xml', signature: 'text/xml' };
    }
    return { kind: 'text', mime: 'text/plain', signature: 'text' };
  }
  return {};
}

function kindFromExtension(extension) {
  if (['jpg', 'jpeg'].includes(extension)) return 'jpeg';
  if (['png', 'gif', 'webp', 'tif', 'tiff', 'heic'].includes(extension)) return extension;
  if (extension === 'pdf') return 'pdf';
  if (['zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(extension)) return 'zip';
  if (['exe', 'dll'].includes(extension)) return 'pe';
  if (['elf'].includes(extension)) return 'elf';
  if (extension === 'mp3') return 'mp3';
  if (['mp4', 'mov', 'm4v'].includes(extension)) return 'mp4';
  if (extension === 'json') return 'json';
  if (extension === 'xml') return 'xml';
  if (['html', 'htm'].includes(extension)) return 'html';
  if (extension === 'svg') return 'svg';
  if (['yaml', 'yml'].includes(extension)) return 'yaml';
  if (['txt', 'log', 'csv', 'md'].includes(extension)) return 'text';
  return 'binary';
}

function categoryFromKind(kind, extension) {
  if (['png', 'jpeg', 'gif', 'webp', 'tif', 'tiff', 'heic', 'svg'].includes(kind)) return 'Image';
  if (['pdf', 'zip'].includes(kind) && ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'pdf'].includes(extension)) return 'Document';
  if (kind === 'zip') return 'Archive';
  if (['mp3'].includes(kind)) return 'Audio';
  if (['mp4'].includes(kind)) return 'Video';
  if (['pe', 'elf'].includes(kind)) return 'Executable';
  if (['json', 'xml', 'html', 'yaml', 'text'].includes(kind)) return 'Structured/Text';
  return 'Unknown';
}

function labelFromKind(kind, extension) {
  const labels = {
    png: 'PNG image',
    jpeg: 'JPEG image',
    pdf: 'PDF document',
    zip: extension ? `${extension.toUpperCase()} package` : 'ZIP archive',
    pe: 'Windows portable executable',
    elf: 'ELF executable',
    mp3: 'MP3 audio',
    mp4: 'MP4/ISO media',
    json: 'JSON document',
    xml: 'XML document',
    html: 'HTML document',
    svg: 'SVG image',
    yaml: 'YAML document',
    text: 'Plain text',
    binary: 'Binary file'
  };
  return labels[kind] || `${extension || 'Unknown'} file`;
}

function looksLikeText(buffer) {
  const sample = buffer.subarray(0, Math.min(buffer.length, 512));
  if (sample.length === 0) {
    return true;
  }

  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) {
      return false;
    }
    if (byte < 7 || (byte > 14 && byte < 32)) {
      suspicious += 1;
    }
  }
  return suspicious / sample.length < 0.08;
}
