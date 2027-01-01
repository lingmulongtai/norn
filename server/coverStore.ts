import { get as blobGet, put as blobPut } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COVER_DIR = path.resolve(process.cwd(), 'data', 'covers');
const MAX_COVER_BYTES = 2.5 * 1024 * 1024; // 2.5 MB after client compression

const ALLOWED_MIME: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/jpeg': {
    ext: 'jpg',
    magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: 'png',
    magic: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47,
  },
  'image/webp': {
    ext: 'webp',
    magic: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
};

function useVercelBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function isValidCoverId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{8,36}\.(jpg|png|webp)$/.test(id);
}

export function mimeForCoverId(id: string): string {
  if (id.endsWith('.png')) return 'image/png';
  if (id.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function saveCoverImage(
  buffer: Buffer,
  contentType: string,
): Promise<{ url: string; id: string } | { error: string; status: number }> {
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const spec = ALLOWED_MIME[mime];
  if (!spec) {
    return { error: 'JPEG / PNG / WebP 形式の画像を指定してください', status: 400 };
  }
  if (buffer.length === 0 || buffer.length > MAX_COVER_BYTES) {
    return { error: '画像サイズは 2.5MB 以内にしてください', status: 413 };
  }
  if (!spec.magic(buffer)) {
    return { error: '画像データの形式が正しくありません', status: 400 };
  }

  const id = `${crypto.randomBytes(10).toString('base64url')}.${spec.ext}`;
  const blobPath = `norn/covers/${id}`;

  if (useVercelBlob()) {
    await blobPut(blobPath, buffer, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: mime,
    });
    return { id, url: `/api/covers/${id}` };
  }

  fs.mkdirSync(COVER_DIR, { recursive: true });
  fs.writeFileSync(path.join(COVER_DIR, id), buffer);
  return { id, url: `/api/covers/${id}` };
}

export async function readCoverImage(
  id: string,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!isValidCoverId(id)) return null;
  const contentType = mimeForCoverId(id);

  if (useVercelBlob()) {
    try {
      const result = await blobGet(`norn/covers/${id}`, {
        access: 'private',
        useCache: true,
      });
      if (result && result.statusCode === 200) {
        const ab = await new Response(result.stream).arrayBuffer();
        return { buffer: Buffer.from(ab), contentType };
      }
    } catch {
      return null;
    }
    return null;
  }

  const filePath = path.join(COVER_DIR, id);
  if (!fs.existsSync(filePath)) return null;
  return { buffer: fs.readFileSync(filePath), contentType };
}
