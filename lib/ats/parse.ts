/**
 * The parser half of the free check: turn an uploaded PDF or DOCX into the
 * text and layout facts the 12 ATS rules score. Everything here runs in the
 * visitor's browser (the bytes never leave the device) and on Node 22 for the
 * offline measurement scripts — only Web standard globals are used
 * (TextDecoder, DecompressionStream, Blob, Response).
 */

export type Segment = { x: number; y: number; text: string };

export type ParsedDocument = {
  kind: "pdf" | "docx";
  /** Logical text, one resume line per \n. */
  text: string;
  lines: string[];
  words: number;
  /** Page count when the file states one; 0 when unknown (DOCX). */
  pages: number;
  /** True when the PDF gave positioned text (so layout rules can judge). */
  hasCoordinates: boolean;
  /** Rows of positioned text that carry two or more far-apart runs. */
  columnRows: number;
  /** Distinct x-starts that repeat across rows in a grid shape. */
  tableColumns: number;
  images: number;
  fonts: string[];
  docxTables: number;
  docxTextBoxes: number;
  docxColumns: number;
  docxBullets: number;
  /** Text that lives only in DOCX headers/footers (not part of the body). */
  headerFooterText: string;
};

export const latin1 = (bytes: Uint8Array): string => new TextDecoder("latin1").decode(bytes);
/** WinAnsi/Windows-1252: what PDF literal strings actually use for high bytes (em-dash, curly quotes). */
export const cp1252 = new TextDecoder("windows-1252");
const utf8 = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes);

export async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/** PDF FlateDecode: DEFLATE inside a zlib wrapper (0x78 … header); a few writers omit the wrapper. */
async function inflateFlate(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return inflateRaw(bytes);
  }
}

/* ---------------------------------------------------------------- DOCX -- */

type ZipEntry = { name: string; method: number; localHeaderOffset: number; compressedSize: number; uncompressedSize: number };

/** Walk a ZIP's central directory (robust for files written with data descriptors). */
function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End Of Central Directory: signature 0x06054b50, scanned from the back.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count && offset + 46 <= bytes.length; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const name = latin1(bytes.slice(offset + 46, offset + 46 + nameLength));
    entries.push({ name, method, localHeaderOffset, compressedSize, uncompressedSize });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** An entry's data start from its local file header (name/extra lengths differ from the central one). */
function zipDataStart(bytes: Uint8Array, entry: ZipEntry): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.localHeaderOffset;
  if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) return -1;
  const nameLength = view.getUint16(at + 26, true);
  const extraLength = view.getUint16(at + 28, true);
  return at + 30 + nameLength + extraLength;
}

export async function readZipEntry(bytes: Uint8Array, name: string): Promise<Uint8Array | null> {
  const entry = readZipEntries(bytes).find((candidate) => candidate.name === name);
  if (!entry) return null;
  const start = zipDataStart(bytes, entry);
  if (start < 0) return null;
  const compressed = bytes.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return compressed;
  if (entry.method !== 8) return null;
  try {
    return await inflateRaw(compressed);
  } catch {
    return null;
  }
}

const XML_ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const decodeXml = (text: string): string => text.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity]);

export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument | null> {
  const documentXmlBytes = await readZipEntry(bytes, "word/document.xml");
  if (!documentXmlBytes) return null;
  const xml = utf8(documentXmlBytes);

  const paragraphs: string[] = [];
  let bullets = 0;
  // One <w:p> per paragraph; a <w:p> carrying <w:numPr> is a list bullet.
  const chunks = xml.split(/<\/w:p>/);
  for (const chunk of chunks) {
    const texts = [...chunk.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((match) => decodeXml(match[1])).join("");
    if (!texts.trim()) continue;
    const isBullet = chunk.includes("<w:numPr>");
    if (isBullet) bullets++;
    paragraphs.push((isBullet ? "• " : "") + texts);
  }

  const headerFooterParts: string[] = [];
  const entries = readZipEntries(bytes);
  for (const entry of entries) {
    if (!/^word\/(?:header|footer)\d*\.xml$/.test(entry.name)) continue;
    const partBytes = await readZipEntry(bytes, entry.name);
    if (!partBytes) continue;
    const part = utf8(partBytes);
    const text = [...part.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((match) => decodeXml(match[1])).join(" ");
    if (text.trim()) headerFooterParts.push(text.trim());
  }

  const tables = (xml.match(/<w:tbl>/g) ?? []).length;
  const textBoxes = (xml.match(/<w:txbxContent>/g) ?? []).length;
  const images = (xml.match(/<w:drawing[\s>]|\s<w:pict[\s>]|<a:blip\s/g) ?? []).length;
  const fonts = [...new Set([...xml.matchAll(/\sw:ascii="([^"]+)"/g)].map((match) => match[1]))];
  const docxColumns = [...xml.matchAll(/<w:cols[^>]*\sw:num="(\d+)"/g)].reduce((max, match) => Math.max(max, Number(match[1])), 0);

  const lines = paragraphs.map((line) => line.replace(/[ \t]+/g, " ").trim()).filter(Boolean);
  const text = lines.join("\n");
  return {
    kind: "docx",
    text,
    lines,
    words: text.split(/\s+/).filter(Boolean).length,
    pages: 0,
    hasCoordinates: false,
    columnRows: 0,
    tableColumns: 0,
    images,
    fonts,
    docxTables: tables,
    docxTextBoxes: textBoxes,
    docxColumns,
    docxBullets: bullets,
    headerFooterText: headerFooterParts.join("\n"),
  };
}

/* ----------------------------------------------------------------- PDF -- */

const PDF_STRING_ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };

/** UTF-16BE hex chunk → string ("00410042" → "AB"; surrogate pairs combine). */
function utf16be(hex: string): string {
  let out = "";
  for (let i = 0; i + 3 < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  return out;
}

/** Pull a font's ToUnicode mapping (bfchar + bfrange blocks) into a shared CID map. */
function parseCmap(content: string, into: Map<number, string>): void {
  for (const block of content.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      into.set(parseInt(pair[1], 16), utf16be(pair[2]));
    }
  }
  for (const block of content.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const rest = block[1].replace(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g, (_, lo: string, hi: string, list: string) => {
      const start = parseInt(lo, 16);
      const end = parseInt(hi, 16);
      if (end - start > 65535) return "";
      const targets = [...list.matchAll(/<([0-9A-Fa-f]+)>/g)].map((match) => match[1]);
      for (let i = 0; i < targets.length && start + i <= end; i++) into.set(start + i, utf16be(targets[i]));
      return "";
    });
    for (const range of rest.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const start = parseInt(range[1], 16);
      const end = parseInt(range[2], 16);
      const base = parseInt(range[3], 16);
      if (end - start > 65535) continue;
      for (let cid = start; cid <= end; cid++) into.set(cid, String.fromCharCode((base + cid - start) & 0xffff));
    }
  }
}

/** Hex string → text: try the ToUnicode map (CID fonts), fall back to latin-1 bytes. */
function decodeHexRun(hex: string, cidMap: Map<number, string>): string {
  const bytes: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
  if (cidMap.size > 0 && bytes.length % 2 === 0 && bytes.length >= 2) {
    let mapped = "";
    let hits = 0;
    for (let i = 0; i < bytes.length; i += 2) {
      const glyph = cidMap.get((bytes[i] << 8) | bytes[i + 1]);
      if (glyph !== undefined) {
        mapped += glyph;
        hits++;
      } else mapped += "\uFFFD";
    }
    if (hits >= bytes.length / 4) return mapped.replace(/\uFFFD/g, "");
  }
  const text = cp1252.decode(Uint8Array.from(bytes));
  return text.replace(/\u0000/g, "");
}

function decodePdfLiteral(raw: string): string {
  return raw.replace(/\\(?:([nrtbf()\\])|([0-7]{1,3}))/g, (_, named: string | undefined, octal: string | undefined) => {
    if (named) return PDF_STRING_ESCAPES[named] ?? named;
    return octal ? cp1252.decode(new Uint8Array([parseInt(octal, 8)])) : "";
  });
}

/**
 * One content stream: pull text-showing operators in order, keeping the text
 * position (Td, TD, Tm, TL, T*) so layout rules can see columns and grids.
 */
export function segmentsFromContentStream(content: string, cidMap: Map<number, string>): Segment[] {
  const segments: Segment[] = [];
  let x = 0;
  let y = 0;
  let leading = 0;
  const pattern =
    /((?:\((?:\\.|[^\\()])*\))+)\s*(Tj|TJ|'|")|<([0-9A-Fa-f\s]+)>\s*(Tj|TJ)|([-.\d]+)\s+([-.\d]+)\s+([-.\d]+)\s+([-.\d]+)\s+([-.\d]+)\s+([-.\d]+)\s+Tm|([-.\d]+)\s+([-.\d]+)\s+T[dD]|([-.\d]+)\s+TL|T\*/g;
  for (const match of content.matchAll(pattern)) {
    if (match[1] !== undefined) {
      const parts = [...match[1].matchAll(/\(((?:\\.|[^\\()])*)\)/g)].map((part) => decodePdfLiteral(part[1]));
      const text = parts.join("").replace(/\u0000/g, "");
      if (text.trim()) segments.push({ x, y, text });
      if (match[2] === "'" || match[2] === '"') y -= leading;
    } else if (match[3] !== undefined) {
      const text = decodeHexRun(match[3].replace(/\s+/g, ""), cidMap);
      if (text.trim()) segments.push({ x, y, text });
    } else if (match[5] !== undefined) {
      // Tm: a, b, c, d, e, f — e/f are the text position.
      x = parseFloat(match[9]!);
      y = parseFloat(match[10]!);
    } else if (match[11] !== undefined) {
      x += parseFloat(match[11]!);
      y += parseFloat(match[12]!);
    } else if (match[13] !== undefined) {
      leading = parseFloat(match[13]!);
    } else {
      y -= leading;
    }
  }
  return segments;
}

/** Position rows: group segments by baseline, order each row left-to-right. */
function rowsFromSegments(segments: Segment[]): Array<Segment[]> {
  const sorted = [...segments].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<Segment[]> = [];
  for (const segment of sorted) {
    const row = rows.find((candidates) => Math.abs(candidates[0].y - segment.y) <= 3);
    if (row) row.push(segment);
    else rows.push([segment]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

function layoutFacts(rows: Array<Segment[]>): { columnRows: number; tableColumns: number } {
  let columnRows = 0;
  for (const row of rows) {
    for (let i = 1; i < row.length; i++) {
      const previous = row[i - 1];
      const estimatedWidth = previous.text.length * 4.5; // ~4.5pt per glyph at body sizes
      if (row[i].x - (previous.x + estimatedWidth) > 40) {
        columnRows++;
        break;
      }
    }
  }
  const starts = new Map<number, number>();
  for (const row of rows) for (const segment of row) {
    const key = Math.round(segment.x / 6);
    starts.set(key, (starts.get(key) ?? 0) + 1);
  }
  const aligned = [...starts.values()].filter((count) => count >= 3).length;
  return { columnRows, tableColumns: aligned };
}

/** Degenerate PDFs (no stream objects at all): recover the literal text a writer left in the file. */
function fallbackPdfText(raw: string): string {
  const kept: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (/^%PDF-/.test(line)) continue;
    if (/^(?:%%|xref\b|trailer\b|startxref\b|endstream\b|endobj\b|\d+\s+\d+\s+obj\b)/.test(line)) continue;
    const structural = line.match(/^%\s*(Page[s]?\s+(?:\d+\s+of\s+\d+\s*\.)?)/i);
    if (structural) {
      const rest = line.slice(structural[0].length).trim();
      if (rest.length >= 8 && /[a-z]/i.test(rest)) kept.push(rest);
      continue;
    }
    if (line.trimStart().startsWith("%")) continue; // a free-form comment carries no page text
    kept.push(line);
  }
  return kept.join("\n");
}

type PdfObject = { body: string; dict: string; data?: Uint8Array };

/** Every `N G obj … endobj` in the file; stream bounds come from the declared /Length. */
export function collectPdfObjects(raw: string, bytes: Uint8Array): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>();
  for (const match of raw.matchAll(/(?:^|[\s>\]])(\d+)\s+\d+\s+obj\b/g)) {
    const num = Number(match[1]);
    if (objects.has(num)) continue;
    const bodyStart = match.index! + match[0].length;
    const bodyEnd = raw.indexOf("endobj", bodyStart);
    if (bodyEnd < 0) continue;
    const body = raw.slice(bodyStart, bodyEnd);
    const streamKeyword = body.match(/\nstream\r?\n/) ?? body.match(/^stream\r?\n/) ?? body.match(/\rstream\r?\n/);
    if (!streamKeyword || streamKeyword.index === undefined) {
      objects.set(num, { body, dict: body });
      continue;
    }
    const dict = body.slice(0, streamKeyword.index);
    const dataStart = bodyStart + streamKeyword.index + streamKeyword[0].length;
    let dataEnd = dataStart;
    const declared = dict.match(/\/Length\s+(\d+)/);
    if (declared) dataEnd = dataStart + Number(declared[1]);
    if (!/endstream/.test(raw.slice(dataEnd, dataEnd + 16))) {
      const found = raw.indexOf("endstream", dataStart);
      if (found < 0) continue;
      dataEnd = found;
    }
    objects.set(num, { body, dict, data: bytes.slice(dataStart, dataEnd) });
  }
  return objects;
}

/** Object streams (modern writers: Word, LaTeX, pdf-lib): expand their held objects into the map. */
export async function expandObjectStreams(objects: Map<number, PdfObject>): Promise<void> {
  for (const object of [...objects.values()]) {
    if (!object.data || !/\/Type\s*\/ObjStm\b/.test(object.dict)) continue;
    let text: string;
    try {
      text = latin1(await inflateFlate(object.data));
    } catch {
      continue;
    }
    const count = Number(object.dict.match(/\/N\s+(\d+)/)?.[1] ?? 0);
    const first = Number(object.dict.match(/\/First\s+(\d+)/)?.[1] ?? 0);
    const pairs = [...text.slice(0, first).matchAll(/(\d+)\s+(\d+)/g)];
    for (let i = 0; i < count && i < pairs.length; i++) {
      const at = first + Number(pairs[i][2]);
      const next = i + 1 < count && i + 1 < pairs.length ? first + Number(pairs[i + 1][2]) : text.length;
      const body = text.slice(at, next);
      const streamKeyword = body.match(/\nstream\r?\n/);
      const num = Number(pairs[i][1]);
      if (streamKeyword && streamKeyword.index !== undefined) {
        objects.set(num, { body, dict: body.slice(0, streamKeyword.index) });
      } else {
        objects.set(num, { body, dict: body });
      }
    }
  }
}

/** A stream object's bytes as text: FlateDecode through inflate, plain otherwise, other filters not text. */
export async function decodeStream(object: PdfObject | undefined): Promise<string | null> {
  if (!object?.data) return null;
  if (/\/Filter\s*(?:\[[^\]]*\])?\s*\/FlateDecode/.test(object.dict)) {
    try {
      return cp1252.decode(await inflateFlate(object.data));
    } catch {
      return null;
    }
  }
  if (/\/Filter/.test(object.dict)) return null;
  return cp1252.decode(object.data);
}

export async function parsePdf(bytes: Uint8Array): Promise<ParsedDocument | null> {
  const raw = latin1(bytes);
  if (!/%PDF-\d/.test(raw.slice(0, 1024))) return null;

  const objects = collectPdfObjects(raw, bytes);
  await expandObjectStreams(objects);
  const resolve = (ref: string | undefined): PdfObject | undefined => {
    const num = ref?.match(/(\d+)\s+\d+\s+R/)?.[1];
    return num === undefined ? undefined : objects.get(Number(num));
  };
  const allDicts = [...objects.values()].map((object) => object.dict).join("\n") + (raw.match(/trailer[\s\S]*?>>/)?.[0] ?? "\n");

  // Document graph: trailer /Root → catalog → pages → kids, in page order.
  const catalog = resolve(allDicts.match(/\/Root\s+(\d+)\s+\d+\s+R/)?.[0])
    ?? [...objects.values()].find((object) => /\/Type\s*\/Catalog\b/.test(object.body));
  const pagesNode = resolve(catalog?.body.match(/\/Pages\s+(\d+)\s+\d+\s+R/)?.[0])
    ?? [...objects.values()].find((object) => /\/Type\s*\/Pages\b/.test(object.body));
  const kidRefs = [...(pagesNode?.body.match(/\/Kids\s*\[([^\]]*)\]/)?.[1] ?? "").matchAll(/(\d+\s+\d+\s+R)/g)].map((match) => match[0]);
  const kidPages = kidRefs.map(resolve).filter((object): object is PdfObject => !!object && /\/Type\s*\/Page\b/.test(object.body));
  const pageList = kidPages.length ? kidPages : [...objects.values()].filter((object) => /\/Type\s*\/Page\b/.test(object.body));

  // ToUnicode CMaps first: CID-keyed fonts (most Word exports) need them to
  // turn glyph ids back into readable text.
  const cidMap = new Map<number, string>();
  for (const object of objects.values()) {
    if (!/\/Type\s*\/Font\b/.test(object.body)) continue;
    const map = await decodeStream(resolve(object.body.match(/\/ToUnicode\s+(\d+\s+\d+\s+R)/)?.[0]));
    if (map && /begin(?:bfchar|bfrange)/.test(map)) parseCmap(map, cidMap);
  }

  const contents: string[] = [];
  for (const page of pageList) {
    const single = page.body.match(/\/Contents\s+(\d+\s+\d+\s+R)/)?.[1];
    const array = page.body.match(/\/Contents\s*\[([^\]]*)\]/)?.[1];
    const refs = single ? [single] : array ? [...array.matchAll(/(\d+\s+\d+\s+R)/g)].map((match) => match[0]) : [];
    for (const ref of refs) {
      const text = await decodeStream(resolve(ref));
      if (text) contents.push(text);
    }
  }
  if (!contents.length) {
    // An unusual writer the object walk could not read: sweep every Flate stream for page text or CMaps.
    for (const match of raw.matchAll(/stream\r?\n/g)) {
      const start = match.index! + match[0].length;
      const end = raw.indexOf("endstream", start);
      if (end < 0) break;
      try {
        const text = cp1252.decode(await inflateFlate(bytes.slice(start, end)));
        if (/\b(?:Tj|TJ)\b/.test(text) || /begin(?:bfchar|bfrange)/.test(text)) contents.push(text);
      } catch {
        /* not page text — skip */
      }
    }
  }

  const segments: Segment[] = [];
  for (const content of contents) if (/\b(?:Tj|TJ)\b/.test(content)) segments.push(...segmentsFromContentStream(content, cidMap));

  const rows = segments.length ? rowsFromSegments(segments) : [];
  const { columnRows, tableColumns } = layoutFacts(rows);
  // A page whose content streams carry no text operators at all is an
  // image-only scan: there is no text to recover, and sweeping the raw bytes
  // would only read the file's own dictionary syntax back as words.
  const imageOnly =
    segments.length === 0 && contents.length > 0 && contents.every((content) => !/\b(?:Tj|TJ)\b/.test(content));
  const text = segments.length
    ? rows.map((row) => row.map((segment) => segment.text.trim()).join("  ")).join("\n")
    : imageOnly
      ? ""
      : fallbackPdfText(raw);

  const declaredCount = Math.max(0, ...[...raw.matchAll(/\/Count\s+(\d+)/g)].map((match) => Number(match[1])));
  const pages = pageList.length || (declaredCount ? Math.min(declaredCount, 500) : text.trim() ? 1 : 0);
  const images = (allDicts.match(/\/Subtype\s*\/Image/g) ?? []).length || (raw.match(/\/Subtype\s*\/Image/g) ?? []).length;
  const fonts = [...new Set([...(allDicts + raw).matchAll(/\/BaseFont\s*\/([^\s/<>[\](){}/%]+)/g)].map((match) => match[1]))];

  const lines = text.split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).filter(Boolean);
  return {
    kind: "pdf",
    text: lines.join("\n"),
    lines,
    words: lines.join(" ").split(/\s+/).filter(Boolean).length,
    pages,
    hasCoordinates: segments.length > 0,
    columnRows,
    tableColumns,
    images,
    fonts,
    docxTables: 0,
    docxTextBoxes: 0,
    docxColumns: 0,
    docxBullets: 0,
    headerFooterText: "",
  };
}
