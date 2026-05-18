import { resolveCommand } from '../utils/commands.js';

const OPTIONAL_TOOLS = [
  {
    name: 'exiftool',
    purpose: 'Deep EXIF, XMP, IPTC, PDF, Office, audio, and video metadata extraction'
  },
  {
    name: 'ffprobe',
    purpose: 'Media container, stream, codec, GPS, and creation timestamp inspection'
  },
  {
    name: 'pdfinfo',
    purpose: 'PDF document metadata and page information'
  }
];

const INTERNAL_EXTRACTORS = [
  'hashing: md5, sha1, sha256, sha512',
  'signature detection: png, jpeg, pdf, zip/ooxml, pe, elf, mp3, mp4, json, xml, html, svg, text',
  'document packages: docx/xlsx/pptx zip manifest, core properties, macros, embedded object hints',
  'risk heuristics: GPS, internal paths, macros, executable archive entries, editing software, timestamps'
];

export async function getCapabilities() {
  const optional_tools = [];

  for (const tool of OPTIONAL_TOOLS) {
    optional_tools.push({
      ...tool,
      available: Boolean(await resolveCommand(tool.name)),
      path: await resolveCommand(tool.name)
    });
  }

  return {
    mode: 'mvp-local',
    permanent_file_storage: false,
    job_storage: 'local-json',
    case_storage: 'local-json',
    internal_extractors: INTERNAL_EXTRACTORS,
    optional_tools
  };
}
