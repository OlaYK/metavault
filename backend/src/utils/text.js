export function extractAsciiStrings(buffer, minLength = 5) {
  const strings = [];
  let current = '';

  for (const byte of buffer) {
    if (byte >= 32 && byte <= 126) {
      current += String.fromCharCode(byte);
    } else {
      if (current.length >= minLength) {
        strings.push(current);
      }
      current = '';
    }
  }

  if (current.length >= minLength) {
    strings.push(current);
  }

  return strings;
}

export function safePreview(value, limit = 300) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

export function decodeXmlText(value) {
  if (!value) {
    return '';
  }

  return String(value)
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}
