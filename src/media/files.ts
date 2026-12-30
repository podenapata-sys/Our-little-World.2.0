import { MAX_FILE_BYTES, USE_STORAGE } from '@/config';

const DOCS: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', ...DOCS,
};

export const IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp';
export const MEDIA_ACCEPT = `${IMAGE_ACCEPT},.mp4,.webm`;
export const DOC_ACCEPT = ['mp3', 'm4a', ...Object.keys(DOCS)].map((e) => `.${e}`).join(',');

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const matches: Record<string, (b: Uint8Array) => boolean> = {
  'image/jpeg': (b) => starts(b, [0xff, 0xd8, 0xff]),
  'image/png': (b) => starts(b, [0x89, 0x50, 0x4e, 0x47]),
  'image/webp': (b) => starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8),
  'video/mp4': (b) => starts(b, [0x66, 0x74, 0x79, 0x70], 4),
  'audio/mp4': (b) => starts(b, [0x66, 0x74, 0x79, 0x70], 4),
  'video/webm': (b) => starts(b, [0x1a, 0x45, 0xdf, 0xa3]),
  'application/pdf': (b) => starts(b, [0x25, 0x50, 0x44, 0x46]),
};

/** Checks size, extension and, for common types, that the contents match. */
export async function readFile(file: File, only?: 'image') {
  const mime = TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!mime || (only && !mime.startsWith(only))) {
    throw new Error(only ? 'Please choose a JPG, PNG or WEBP photo.' : 'That file type is not supported.');
  }
  const shrinks = !USE_STORAGE && mime.startsWith('image/');
  const limit = shrinks ? 40 * 1024 * 1024 : MAX_FILE_BYTES;
  if (file.size > limit) throw new Error(`That file is too big. The limit is ${limit / 1024 / 1024} MB.`);
  if (!file.size) throw new Error('That file is empty.');
  const data = new Uint8Array(await file.arrayBuffer());
  if (matches[mime] && !matches[mime](data)) throw new Error('That file is damaged or is not what its name says.');
  const name = file.name.slice(0, 200);
  const small = shrinks ? await shrinkPhoto(file) : null;
  if (small && small.length < data.length) return { data: small, name, mime: 'image/jpeg' };
  if (data.length > MAX_FILE_BYTES) throw new Error('That photo is too big to send.');
  return { data, name, mime };
}

/** Makes a photo screen-sized. A phone photo of several MB becomes a few hundred KB. */
async function shrinkPhoto(file: File, longest = 1600) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  const scale = Math.min(1, longest / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
  return blob && new Uint8Array(await blob.arrayBuffer());
}

/** Shrinks a photo to a small square for profile pictures. */
export async function squareImage(file: File, size = 320) {
  await readFile(file, 'image');
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error('That photo could not be read.');
  return { data: new Uint8Array(await blob.arrayBuffer()), name: 'avatar.jpg', mime: 'image/jpeg' };
}

export const formatSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export const formatDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
