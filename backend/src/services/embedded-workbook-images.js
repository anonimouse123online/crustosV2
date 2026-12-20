import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import * as XLSX from 'xlsx';

const MAX_ENTRIES = 20_000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_METADATA_BYTES = 2 * 1024 * 1024;

function zipDirectory(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) return [];
  const start = Math.max(0, buffer.length - 65_557);
  let eocd = -1;
  for (let offset = buffer.length - 22; offset >= start; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) return [];
  const count = buffer.readUInt16LE(eocd + 10);
  const directorySize = buffer.readUInt32LE(eocd + 12);
  let offset = buffer.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES || offset + directorySize > eocd) return [];
  const entries = new Map();
  for (let index = 0; index < count && offset + 46 <= buffer.length; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) return [];
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8').replace(/\\/g, '/');
    if (name && !name.startsWith('/') && !name.split('/').includes('..')) entries.set(name, { method, compressedSize, size, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return [...entries].map(([name, entry]) => ({ name, ...entry }));
}

function readEntry(buffer, entry, limit) {
  if (!entry || entry.size > limit || entry.compressedSize > buffer.length || entry.localOffset + 30 > buffer.length) return null;
  if (buffer.readUInt32LE(entry.localOffset) !== 0x04034b50) return null;
  const nameLength = buffer.readUInt16LE(entry.localOffset + 26);
  const extraLength = buffer.readUInt16LE(entry.localOffset + 28);
  const start = entry.localOffset + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > buffer.length) return null;
  const data = buffer.subarray(start, end);
  try {
    if (entry.method === 0) return data.length <= limit ? data : null;
    if (entry.method === 8) return inflateRawSync(data, { maxOutputLength: limit });
  } catch { return null; }
  return null;
}

function attributes(xml) {
  return Object.fromEntries([...String(xml).matchAll(/([\w:.-]+)="([^"]*)"/g)].map(match => [match[1], match[2].replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&apos;','\'').replaceAll('&lt;','<').replaceAll('&gt;','>')]));
}

function resolveTarget(base, target) {
  const normalized = target.startsWith('/') ? target.slice(1) : path.posix.join(base, target);
  const safe = path.posix.normalize(normalized);
  return safe.startsWith('xl/') ? safe : null;
}

function relationships(xml, base) {
  const result = new Map();
  for (const match of String(xml || '').matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?\s*>/gi)) {
    const attr = attributes(match[1]);
    const target = resolveTarget(base, attr.Target || '');
    if (attr.Id && target) result.set(attr.Id, { target, type: attr.Type || '' });
  }
  return result;
}

function relationPath(fileName) {
  const directory = path.posix.dirname(fileName);
  const base = path.posix.basename(fileName);
  return path.posix.join(directory, '_rels', `${base}.rels`);
}

function imageMime(fileName, bytes) {
  const ext = path.posix.extname(fileName).toLowerCase();
  if (ext === '.png' && bytes.length >= 8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ext === '.webp' && bytes.length >= 12 && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP') return 'image/webp';
  return null;
}

function firstCell(anchor) {
  const from = anchor.match(/<(?:\w+:)?from\b[^>]*>([\s\S]*?)<\/(?:\w+:)?from\s*>/i)?.[1] || '';
  const row = Number(from.match(/<(?:\w+:)?row\b[^>]*>\s*(\d+)\s*<\/(?:\w+:)?row\s*>/i)?.[1]);
  const column = Number(from.match(/<(?:\w+:)?col\b[^>]*>\s*(\d+)\s*<\/(?:\w+:)?col\s*>/i)?.[1]);
  return Number.isInteger(row) && Number.isInteger(column) ? XLSX.utils.encode_cell({ r:row,c:column }) : null;
}

export function extractEmbeddedWorkbookImages(buffer, { fileName = 'workbook.xlsx', maxImages = 3 } = {}) {
  if (!/\.xlsx$/i.test(fileName)) return { images:[], totalCount:0, unsupportedCount:0 };
  const directory=zipDirectory(buffer);
  const files=new Map(directory.map(entry=>[entry.name,entry]));
  const readText=name=>{const data=readEntry(buffer,files.get(name),MAX_METADATA_BYTES);return data?.toString('utf8')||'';};
  const workbookXml=readText('xl/workbook.xml');
  const workbookRels=relationships(readText('xl/_rels/workbook.xml.rels'),'xl');
  const sheetTargets=[];
  for(const match of workbookXml.matchAll(/<(?:\w+:)?sheet\b([^>]*)\/?\s*>/gi)){
    const attrs=attributes(match[1]);const rel=workbookRels.get(attrs['r:id']);if(attrs.name&&rel)sheetTargets.push({name:attrs.name,file:rel.target});
  }
  const references=[];
  for(const sheet of sheetTargets){
    const xml=readText(sheet.file);const drawingId=xml.match(/<(?:\w+:)?drawing\b[^>]*\br:id="([^"]+)"/i)?.[1];if(!drawingId)continue;
    const rels=relationships(readText(relationPath(sheet.file)),path.posix.dirname(sheet.file));const drawing=rels.get(drawingId);if(!drawing)continue;
    const drawingXml=readText(drawing.target);const imageRels=relationships(readText(relationPath(drawing.target)),path.posix.dirname(drawing.target));
    for(const anchor of drawingXml.matchAll(/<(?:\w+:)?(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)\b[^>]*>[\s\S]*?<\/(?:\w+:)?(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)\s*>/gi)){
      const embed=anchor[0].match(/<(?:\w+:)?blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];const relation=imageRels.get(embed);if(!relation)continue;
      references.push({sheetName:sheet.name,cellRef:firstCell(anchor[0]),fileName:path.posix.basename(relation.target),target:relation.target});
    }
  }
  const fallback=directory.filter(entry=>/^xl\/media\//i.test(entry.name)).map(entry=>({sheetName:null,cellRef:null,fileName:path.posix.basename(entry.name),target:entry.name}));
  const refs=references.length?references:fallback;
  const images=[];let unsupportedCount=0;
  for(const reference of refs){
    const data=readEntry(buffer,files.get(reference.target),MAX_IMAGE_BYTES);const mimeType=data&&imageMime(reference.fileName,data);
    if(!data||!mimeType){unsupportedCount+=1;continue;}
    if(images.length<maxImages)images.push({...reference,mimeType,data});
    else unsupportedCount+=1;
  }
  return {images,totalCount:refs.length,unsupportedCount};
}
