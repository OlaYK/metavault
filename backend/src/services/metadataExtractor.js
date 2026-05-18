import { inflateRawSync } from 'node:zlib';
import { decodeXmlText, extractAsciiStrings, safePreview } from '../utils/text.js';

export function extractMetadata({ filename, buffer, contentType, detected, analysisTime }) {
  const collector = createCollector();

  collector.add('file_name', filename, 'Core', 'File');
  collector.add('file_size_bytes', buffer.length, 'Core', 'File');
  collector.add('mime_type', detected.mime || contentType || 'application/octet-stream', 'Core', 'File');
  collector.add('detected_type', detected.label, 'Core', 'File');
  collector.add('file_category', detected.category, 'Core', 'File');
  collector.add('extension', detected.extension || '(none)', 'Core', 'File');
  collector.add('analysis_time', analysisTime, 'MetaVault', 'Audit');

  if (detected.signature) {
    collector.add('magic_signature', detected.signature, 'Core', 'File');
  }

  switch (detected.kind) {
    case 'png':
      parsePng(buffer, collector);
      break;
    case 'jpeg':
      parseJpeg(buffer, collector);
      break;
    case 'pdf':
      parsePdf(buffer, collector);
      break;
    case 'zip':
      parseZipPackage(buffer, detected, collector);
      break;
    case 'pe':
      parsePortableExecutable(buffer, collector);
      break;
    case 'elf':
      parseElf(buffer, collector);
      break;
    case 'mp3':
      parseMp3(buffer, collector);
      break;
    case 'mp4':
      parseMp4(buffer, collector);
      break;
    case 'json':
      parseJson(buffer, collector);
      break;
    case 'xml':
    case 'html':
    case 'svg':
    case 'yaml':
    case 'text':
      parseTextLike(buffer, detected.kind, collector);
      break;
    default:
      parseGenericBinary(buffer, collector);
      break;
  }

  collector.addTimeline('analysis', analysisTime, 'MetaVault analysis', 'File submitted and metadata extracted in memory.');

  return collector.result();
}

function createCollector() {
  const fields = [];
  const raw = {};
  const timeline = [];

  return {
    add(key, value, standard = 'Unknown', category = 'General', flag = '') {
      if (value === undefined || value === null || value === '') {
        return;
      }

      const normalizedValue = typeof value === 'string' ? value : JSON.stringify(value);
      fields.push({
        key,
        value: normalizedValue,
        standard,
        category,
        flag
      });
      raw[key] = value;
    },
    addTimeline(type, time, title, description) {
      if (!time) {
        return;
      }

      timeline.push({
        type,
        time,
        title,
        description
      });
    },
    result() {
      return {
        fields,
        raw_fields: raw,
        timeline: timeline.sort((a, b) => String(a.time).localeCompare(String(b.time)))
      };
    }
  };
}

function parsePng(buffer, collector) {
  if (buffer.length < 33) {
    return;
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const bitDepth = buffer[24];
  const colorType = buffer[25];
  const colorTypes = {
    0: 'greyscale',
    2: 'truecolor',
    3: 'indexed-colour',
    4: 'greyscale-alpha',
    6: 'truecolor-alpha'
  };
  const chunks = [];
  let offset = 8;

  while (offset + 12 <= buffer.length && chunks.length < 40) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    chunks.push(type);
    offset += 12 + length;
    if (type === 'IEND') {
      break;
    }
  }

  collector.add('image_width', width, 'PNG', 'Image');
  collector.add('image_height', height, 'PNG', 'Image');
  collector.add('bit_depth', bitDepth, 'PNG', 'Image');
  collector.add('color_type', colorTypes[colorType] || `unknown-${colorType}`, 'PNG', 'Image');
  collector.add('png_chunks', chunks.join(', '), 'PNG', 'Image');

  const ascii = extractAsciiStrings(buffer, 5).join('\n');
  addKnownSoftware(ascii, collector);
  addGpsHints(ascii, collector);
}

function parseJpeg(buffer, collector) {
  let offset = 2;
  const segments = [];
  let foundDimensions = false;
  let app1Preview = '';

  while (offset + 4 < buffer.length && segments.length < 80) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = buffer[offset + 1];
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    const length = buffer.readUInt16BE(offset + 2);
    const segmentStart = offset + 4;
    const segmentEnd = segmentStart + Math.max(0, length - 2);
    const markerName = `0x${marker.toString(16).padStart(2, '0')}`;
    segments.push(markerName);

    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker) && segmentEnd <= buffer.length) {
      collector.add('image_height', buffer.readUInt16BE(segmentStart + 1), 'JPEG SOF', 'Image');
      collector.add('image_width', buffer.readUInt16BE(segmentStart + 3), 'JPEG SOF', 'Image');
      collector.add('jpeg_precision', buffer[segmentStart], 'JPEG SOF', 'Image');
      foundDimensions = true;
    }

    if (marker === 0xe1 && segmentEnd <= buffer.length) {
      const segment = buffer.subarray(segmentStart, segmentEnd);
      app1Preview += `${safePreview(segment.toString('latin1'), 2000)}\n`;
    }

    offset = segmentEnd;
    if (length <= 2) {
      break;
    }
  }

  collector.add('jpeg_segments', segments.join(', '), 'JPEG', 'Image');
  collector.add('dimensions_found', foundDimensions ? 'yes' : 'no', 'JPEG', 'Image');
  addKnownSoftware(app1Preview, collector);
  addGpsHints(app1Preview, collector);
  addDateHints(app1Preview, collector, 'JPEG APP1');
}

function parsePdf(buffer, collector) {
  const text = buffer.subarray(0, Math.min(buffer.length, 4 * 1024 * 1024)).toString('latin1');
  const version = text.match(/%PDF-([0-9.]+)/);
  const pages = text.match(/\/Type\s*\/Page\b/g) || [];

  collector.add('pdf_version', version?.[1], 'PDF', 'Document');
  collector.add('page_count_estimate', pages.length, 'PDF', 'Document');

  const keys = ['Title', 'Author', 'Subject', 'Creator', 'Producer', 'CreationDate', 'ModDate'];
  for (const key of keys) {
    const match = text.match(new RegExp(`\\/${key}\\s*\\(([^)]{0,500})\\)`));
    if (match?.[1]) {
      const decoded = decodePdfString(match[1]);
      collector.add(`pdf_${key.toLowerCase()}`, decoded, 'PDF Info', 'Document');
      if (key.toLowerCase().includes('date')) {
        collector.addTimeline('document_timestamp', normalizePdfDate(decoded), `PDF ${key}`, decoded);
      }
    }
  }

  addKnownSoftware(text, collector);
  addPathHints(text, collector);
}

function parseZipPackage(buffer, detected, collector) {
  const entries = getZipEntries(buffer);
  collector.add('zip_entry_count', entries.length, 'ZIP', 'Archive');
  collector.add('zip_entries_sample', entries.slice(0, 25).map((entry) => entry.name).join(', '), 'ZIP', 'Archive');

  if (detected.extension && ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(detected.extension)) {
    collector.add('office_package_type', detected.extension.toUpperCase(), 'Open Packaging', 'Document');
  }

  const hasMacros = entries.some((entry) => /vbaProject\.bin$/i.test(entry.name));
  const hasEmbeddedObjects = entries.some((entry) => /embeddings\//i.test(entry.name));
  const executableEntries = entries.filter((entry) => /\.(exe|dll|js|vbs|ps1|bat|cmd|scr)$/i.test(entry.name));
  const traversalEntries = entries.filter((entry) => /\.\.|^\/|^[a-z]:/i.test(entry.name));

  collector.add('contains_macros', hasMacros ? 'yes' : 'no', 'Open Packaging', 'Document', hasMacros ? 'macro' : '');
  collector.add('contains_embedded_objects', hasEmbeddedObjects ? 'yes' : 'no', 'Open Packaging', 'Document', hasEmbeddedObjects ? 'embedded-object' : '');
  collector.add('archive_executable_entries', executableEntries.map((entry) => entry.name).join(', '), 'ZIP', 'Archive', executableEntries.length ? 'active-content' : '');
  collector.add('archive_path_traversal_entries', traversalEntries.map((entry) => entry.name).join(', '), 'ZIP', 'Archive', traversalEntries.length ? 'path-traversal' : '');

  const coreXml = readZipTextEntry(buffer, entries, 'docProps/core.xml');
  if (coreXml) {
    addXmlValue(coreXml, 'dc:creator', 'office_creator', 'OOXML Core', collector);
    addXmlValue(coreXml, 'cp:lastModifiedBy', 'office_last_modified_by', 'OOXML Core', collector);
    addXmlValue(coreXml, 'dcterms:created', 'office_created_at', 'OOXML Core', collector);
    addXmlValue(coreXml, 'dcterms:modified', 'office_modified_at', 'OOXML Core', collector);
    addDateFromXml(coreXml, 'dcterms:created', 'Office created', collector);
    addDateFromXml(coreXml, 'dcterms:modified', 'Office modified', collector);
  }

  const appXml = readZipTextEntry(buffer, entries, 'docProps/app.xml');
  if (appXml) {
    addXmlValue(appXml, 'Application', 'office_application', 'OOXML App', collector);
    addXmlValue(appXml, 'AppVersion', 'office_application_version', 'OOXML App', collector);
    addXmlValue(appXml, 'TotalTime', 'office_total_edit_minutes', 'OOXML App', collector);
  }

  const documentXml = readZipTextEntry(buffer, entries, 'word/document.xml');
  const commentsXml = readZipTextEntry(buffer, entries, 'word/comments.xml');
  const relsXml = readZipTextEntry(buffer, entries, 'word/_rels/document.xml.rels');
  const trackedChanges = documentXml ? (documentXml.match(/<w:(?:ins|del|moveFrom|moveTo)\b/g) || []).length : 0;
  const commentCount = commentsXml ? (commentsXml.match(/<w:comment\b/g) || []).length : 0;
  const externalLinks = relsXml
    ? [...relsXml.matchAll(/Target="(https?:\/\/[^"]+)"/gi)].map((match) => match[1]).slice(0, 20)
    : [];

  collector.add('office_tracked_change_count', trackedChanges, 'OOXML Document', 'Document', trackedChanges ? 'tracked-changes' : '');
  collector.add('office_comment_count', commentCount, 'OOXML Document', 'Document', commentCount ? 'comments' : '');
  collector.add('office_external_links', externalLinks.join(', '), 'OOXML Relationships', 'Document', externalLinks.length ? 'external-link' : '');
}

function parsePortableExecutable(buffer, collector) {
  if (buffer.length < 0x40) {
    return;
  }

  const peOffset = buffer.readUInt32LE(0x3c);
  if (peOffset + 24 > buffer.length || buffer.subarray(peOffset, peOffset + 4).toString('ascii') !== 'PE\u0000\u0000') {
    collector.add('pe_header_found', 'no', 'PE', 'Executable');
    return;
  }

  const machine = buffer.readUInt16LE(peOffset + 4);
  const sectionCount = buffer.readUInt16LE(peOffset + 6);
  const timestamp = buffer.readUInt32LE(peOffset + 8);
  const compileDate = timestamp ? new Date(timestamp * 1000).toISOString() : '';
  const machineMap = {
    0x14c: 'x86',
    0x8664: 'x64',
    0x1c0: 'ARM',
    0xaa64: 'ARM64'
  };

  collector.add('pe_machine', machineMap[machine] || `0x${machine.toString(16)}`, 'PE', 'Executable');
  collector.add('pe_section_count', sectionCount, 'PE', 'Executable');
  collector.add('pe_compile_timestamp', compileDate || 'not set', 'PE', 'Executable');
  collector.addTimeline('compile_timestamp', compileDate, 'PE compile timestamp', 'Timestamp from the COFF file header.');

  const paths = extractAsciiStrings(buffer, 6)
    .filter((value) => /\.pdb$/i.test(value) || /\.pdb[^\w]/i.test(value))
    .slice(0, 5);
  collector.add('pdb_paths', paths.join(', '), 'PE', 'Executable', paths.length ? 'internal-path' : '');
}

function parseElf(buffer, collector) {
  if (buffer.length < 20) {
    return;
  }

  const bitness = buffer[4] === 2 ? '64-bit' : '32-bit';
  const endian = buffer[5] === 2 ? 'big-endian' : 'little-endian';
  collector.add('elf_bitness', bitness, 'ELF', 'Executable');
  collector.add('elf_endian', endian, 'ELF', 'Executable');
  addPathHints(extractAsciiStrings(buffer, 8).join('\n'), collector);
}

function parseMp3(buffer, collector) {
  if (buffer.subarray(0, 3).toString('ascii') !== 'ID3' || buffer.length < 20) {
    parseGenericBinary(buffer, collector);
    return;
  }

  const version = `2.${buffer[3]}.${buffer[4]}`;
  const tagSize = readSynchsafe(buffer, 6);
  collector.add('id3_version', version, 'ID3', 'Audio');
  collector.add('id3_tag_size', tagSize, 'ID3', 'Audio');

  let offset = 10;
  const end = Math.min(buffer.length, 10 + tagSize);
  const frameMap = {
    TIT2: 'title',
    TPE1: 'artist',
    TALB: 'album',
    TYER: 'year',
    TDRC: 'recording_time',
    TENC: 'encoded_by',
    TSSE: 'encoder_settings'
  };

  while (offset + 10 <= end) {
    const frameId = buffer.subarray(offset, offset + 4).toString('ascii');
    if (!/^[A-Z0-9]{4}$/.test(frameId)) {
      break;
    }

    const size = buffer.readUInt32BE(offset + 4);
    if (size <= 0 || offset + 10 + size > buffer.length) {
      break;
    }

    const fieldName = frameMap[frameId];
    if (fieldName) {
      const raw = buffer.subarray(offset + 11, offset + 10 + size).toString('utf8').replace(/\u0000/g, '').trim();
      collector.add(`id3_${fieldName}`, raw, 'ID3', 'Audio');
    }
    offset += 10 + size;
  }
}

function parseMp4(buffer, collector) {
  const atoms = [];
  let offset = 0;

  while (offset + 8 <= buffer.length && atoms.length < 40) {
    const size = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (!/^[a-zA-Z0-9 ]{4}$/.test(type) || size < 8) {
      break;
    }
    atoms.push(type);
    if (type === 'ftyp' && size >= 16) {
      collector.add('mp4_major_brand', buffer.subarray(offset + 8, offset + 12).toString('ascii'), 'ISO BMFF', 'Video');
      collector.add('mp4_minor_version', buffer.readUInt32BE(offset + 12), 'ISO BMFF', 'Video');
    }
    offset += size;
  }

  collector.add('mp4_atoms_sample', atoms.join(', '), 'ISO BMFF', 'Video');
  addKnownSoftware(extractAsciiStrings(buffer, 5).join('\n'), collector);
  addGpsHints(extractAsciiStrings(buffer, 5).join('\n'), collector);
}

function parseJson(buffer, collector) {
  const text = buffer.toString('utf8');
  try {
    const parsed = JSON.parse(text);
    const keys = Object.keys(parsed || {}).slice(0, 50);
    collector.add('json_valid', 'yes', 'JSON', 'Structured Data');
    collector.add('json_top_level_type', Array.isArray(parsed) ? 'array' : typeof parsed, 'JSON', 'Structured Data');
    collector.add('json_top_level_keys', keys.join(', '), 'JSON', 'Structured Data');
    addDateHints(text, collector, 'JSON');
    addPathHints(text, collector);
  } catch (error) {
    collector.add('json_valid', 'no', 'JSON', 'Structured Data', 'parse-error');
    collector.add('json_parse_error', error.message, 'JSON', 'Structured Data');
  }
}

function parseTextLike(buffer, kind, collector) {
  const text = buffer.subarray(0, Math.min(buffer.length, 2 * 1024 * 1024)).toString('utf8');
  collector.add('text_preview', safePreview(text, 500), kind.toUpperCase(), 'Text');

  if (kind === 'html' || kind === 'svg' || kind === 'xml') {
    const title = text.match(/<title[^>]*>(.*?)<\/title>/is)?.[1];
    const generator = text.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const comments = [...text.matchAll(/<!--([\s\S]*?)-->/g)].slice(0, 10).map((match) => match[1].trim());
    collector.add('document_title', decodeXmlText(title), kind.toUpperCase(), 'Text');
    collector.add('generator', generator, kind.toUpperCase(), 'Text');
    collector.add('comment_count_sampled', comments.length, kind.toUpperCase(), 'Text');
    collector.add('comments_sample', comments.join(' | '), kind.toUpperCase(), 'Text', comments.length ? 'embedded-comment' : '');
  }

  addDateHints(text, collector, kind.toUpperCase());
  addKnownSoftware(text, collector);
  addPathHints(text, collector);
}

function parseGenericBinary(buffer, collector) {
  const asciiStrings = extractAsciiStrings(buffer, 8).slice(0, 40);
  collector.add('ascii_string_count_sampled', asciiStrings.length, 'Strings', 'Binary');
  collector.add('ascii_strings_sample', asciiStrings.join(' | '), 'Strings', 'Binary');
  addKnownSoftware(asciiStrings.join('\n'), collector);
  addPathHints(asciiStrings.join('\n'), collector);
}

function addKnownSoftware(text, collector) {
  const matches = [];
  const patterns = [
    /Adobe [A-Za-z0-9 ._-]{2,80}/gi,
    /Photoshop [A-Za-z0-9 ._-]{2,40}/gi,
    /GIMP [A-Za-z0-9 ._-]{2,40}/gi,
    /Microsoft [A-Za-z0-9 ._-]{2,80}/gi,
    /LibreOffice [A-Za-z0-9 ._-]{2,40}/gi,
    /ffmpeg [A-Za-z0-9 ._-]{2,40}/gi
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      matches.push(match[0].trim());
    }
  }

  collector.add('software_hints', [...new Set(matches)].slice(0, 10).join(', '), 'Heuristic', 'Software', matches.length ? 'software' : '');
}

function addGpsHints(text, collector) {
  const hasGps = /\bGPS\b|GPSLatitude|GPSLongitude|latitude|longitude/i.test(text);
  if (!hasGps) {
    return;
  }

  const coordinates = text.match(/[-+]?\d{1,3}\.\d{3,}/g) || [];
  collector.add('gps_metadata_present', 'yes', 'Heuristic', 'Location', 'pii');
  collector.add('gps_coordinate_candidates', coordinates.slice(0, 8).join(', '), 'Heuristic', 'Location', 'pii');
}

function addDateHints(text, collector, standard) {
  const dateMatches = [
    ...text.matchAll(/\b(20\d{2}[-:]\d{2}[-:]\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:Z|[-+]\d{2}:?\d{2})?)\b/g),
    ...text.matchAll(/\b(D:20\d{12}(?:Z|[-+]\d{2}'?\d{2}'?)?)\b/g)
  ].slice(0, 12);

  dateMatches.forEach((match, index) => {
    collector.add(`timestamp_hint_${index + 1}`, match[1], standard, 'Timestamp');
    collector.addTimeline('timestamp_hint', normalizePdfDate(match[1]) || match[1], `Timestamp hint ${index + 1}`, match[1]);
  });
}

function addPathHints(text, collector) {
  const paths = [
    ...text.matchAll(/[A-Za-z]:\\[^"'<>|\r\n]{3,160}/g),
    ...text.matchAll(/\\\\[A-Za-z0-9_.-]+\\[^"'<>|\r\n]{3,160}/g),
    ...text.matchAll(/\/(?:Users|home|var|opt|srv)\/[^"'<>|\r\n]{3,160}/g)
  ].map((match) => match[0]);

  collector.add('internal_path_hints', [...new Set(paths)].slice(0, 10).join(', '), 'Heuristic', 'Path', paths.length ? 'internal-path' : '');
}

function getZipEntries(buffer) {
  const entries = [];
  let offset = 0;

  while ((offset = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), offset)) !== -1) {
    if (offset + 46 > buffer.length) {
      break;
    }

    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + fileNameLength;

    if (nameEnd > buffer.length) {
      break;
    }

    entries.push({
      name: buffer.subarray(nameStart, nameEnd).toString('utf8'),
      method,
      compressedSize,
      uncompressedSize,
      localOffset
    });

    offset = nameEnd + extraLength + commentLength;
  }

  return entries;
}

function readZipTextEntry(buffer, entries, wantedName) {
  const entry = entries.find((item) => item.name === wantedName);
  if (!entry || entry.localOffset + 30 > buffer.length) {
    return '';
  }

  const offset = entry.localOffset;
  if (buffer.readUInt32LE(offset) !== 0x04034b50) {
    return '';
  }

  const fileNameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + fileNameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) {
    return '';
  }

  const compressed = buffer.subarray(dataStart, dataEnd);
  try {
    if (entry.method === 0) {
      return compressed.toString('utf8');
    }
    if (entry.method === 8) {
      return inflateRawSync(compressed).toString('utf8');
    }
  } catch {
    return '';
  }

  return '';
}

function addXmlValue(xml, tagName, key, standard, collector) {
  const safeTag = tagName.replace(':', '\\:');
  const match = xml.match(new RegExp(`<${safeTag}[^>]*>([\\s\\S]*?)<\\/${safeTag}>`, 'i'));
  collector.add(key, decodeXmlText(match?.[1]), standard, 'Document');
}

function addDateFromXml(xml, tagName, title, collector) {
  const safeTag = tagName.replace(':', '\\:');
  const match = xml.match(new RegExp(`<${safeTag}[^>]*>([\\s\\S]*?)<\\/${safeTag}>`, 'i'));
  if (match?.[1]) {
    collector.addTimeline('document_timestamp', match[1], title, match[1]);
  }
}

function decodePdfString(value) {
  return value.replace(/\\([nrtbf()\\])/g, (_, escape) => {
    const map = {
      n: '\n',
      r: '\r',
      t: '\t',
      b: '\b',
      f: '\f',
      '(': '(',
      ')': ')',
      '\\': '\\'
    };
    return map[escape] || escape;
  });
}

function normalizePdfDate(value) {
  const match = String(value).match(/^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!match) {
    return value;
  }

  const [, year, month, day, hour = '00', minute = '00', second = '00'] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
}

function readSynchsafe(buffer, offset) {
  return (buffer[offset] << 21) | (buffer[offset + 1] << 14) | (buffer[offset + 2] << 7) | buffer[offset + 3];
}
