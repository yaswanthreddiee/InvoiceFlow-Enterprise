import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env.js';
import { getPrisma } from '../../db/prisma.js';
import { sha256Hex, signFileDownloadToken } from '../../shared/crypto.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';

const ALLOWED_MIME_EXTENSIONS: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'text/csv': ['.csv'],
};

function sanitizeStorageBaseDir(): string {
  return path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
}

let s3ClientInstance: S3Client | null = null;
function getS3Client(): S3Client {
  if (s3ClientInstance) return s3ClientInstance;
  s3ClientInstance = new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    ...(env.S3_ACCESS_KEY_ID
      ? {
          credentials: {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  });
  return s3ClientInstance;
}

export const fileService = {
  async savePrivateBuffer(params: {
    entityType: string;
    entityId: string;
    fileKind: string;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
    uploadedById?: string;
    versionNumber?: number;
  }) {
    if (params.buffer.length > env.MAX_UPLOAD_BYTES) {
      throw new ValidationError(`File exceeds maximum size of ${env.MAX_UPLOAD_BYTES} bytes`);
    }

    const allowedExts = ALLOWED_MIME_EXTENSIONS[params.mimeType];
    const ext = path.extname(params.originalName).toLowerCase();
    if (!allowedExts || !allowedExts.includes(ext)) {
      throw new ValidationError(`Unsupported file type (${params.mimeType} / ${ext})`);
    }

    if (params.mimeType === 'application/pdf' && !params.buffer.subarray(0, 4).equals(Buffer.from('%PDF'))) {
      throw new ValidationError('Uploaded file content does not match PDF header');
    }
    if (params.mimeType === 'image/png' && !params.buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
      throw new ValidationError('Uploaded file content does not match PNG signature');
    }
    if (
      params.mimeType === 'image/jpeg' &&
      !(params.buffer[0] === 0xff && params.buffer[1] === 0xd8)
    ) {
      throw new ValidationError('Uploaded file content does not match JPEG signature');
    }

    const storageKey = `${params.entityType.toLowerCase()}/${params.entityId}/${crypto.randomUUID()}${ext}`;

    if (env.STORAGE_PROVIDER === 'S3') {
      await getS3Client().send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: storageKey,
          Body: params.buffer,
          ContentType: params.mimeType,
        })
      );
    } else {
      const absPath = path.join(sanitizeStorageBaseDir(), storageKey);
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, params.buffer);
    }

    const prisma = await getPrisma();
    return prisma.storedFile.create({
      data: {
        entityType: params.entityType,
        entityId: params.entityId,
        fileKind: params.fileKind,
        originalName: path.basename(params.originalName),
        mimeType: params.mimeType,
        fileSizeBytes: params.buffer.length,
        storageProvider: env.STORAGE_PROVIDER,
        storageKey,
        checksumSha256: sha256Hex(params.buffer.toString('base64')),
        versionNumber: params.versionNumber ?? 1,
        isPrivate: true,
        uploadedById: params.uploadedById ?? null,
      },
    });
  },

  async readPrivateFile(fileId: string) {
    const prisma = await getPrisma();
    const record = await prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!record) throw new NotFoundError('File not found');

    if (record.storageProvider === 'S3') {
      const res = await getS3Client().send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: record.storageKey })
      );
      const bytes = await res.Body?.transformToByteArray();
      if (!bytes) throw new NotFoundError('Object missing in S3 bucket');
      return { record, buffer: Buffer.from(bytes) };
    }

    const absPath = path.join(sanitizeStorageBaseDir(), record.storageKey);
    try {
      const buffer = await fs.readFile(absPath);
      return { record, buffer };
    } catch {
      throw new NotFoundError('Stored file missing from private storage');
    }
  },

  async fileExists(fileId: string): Promise<boolean> {
    const prisma = await getPrisma();
    const record = await prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!record) return false;

    if (record.storageProvider === 'S3') {
      try {
        await getS3Client().send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: record.storageKey }));
        return true;
      } catch {
        return false;
      }
    }

    const absPath = path.join(sanitizeStorageBaseDir(), record.storageKey);
    try {
      await fs.access(absPath);
      return true;
    } catch {
      return false;
    }
  },

  async buildSignedDownloadPath(fileId: string, userId: string): Promise<string> {
    const token = signFileDownloadToken(fileId, userId, env.SIGNED_URL_TTL_SECONDS);
    return `/api/files/${fileId}/download?token=${encodeURIComponent(token)}`;
  },

  async buildPresignedS3Url(fileId: string): Promise<string | null> {
    if (env.STORAGE_PROVIDER !== 'S3') return null;
    const prisma = await getPrisma();
    const record = await prisma.storedFile.findUnique({ where: { id: fileId } });
    if (record?.storageProvider !== 'S3') return null;
    const cmd = new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: record.storageKey });
    return getSignedUrl(getS3Client(), cmd, { expiresIn: env.SIGNED_URL_TTL_SECONDS });
  },

  async deletePhysicalObject(storageProvider: string, storageKey: string): Promise<void> {
    if (!storageKey) return;
    if (storageProvider === 'S3') {
      await getS3Client()
        .send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: storageKey }))
        .catch(() => {});
      return;
    }
    const absPath = path.join(sanitizeStorageBaseDir(), storageKey);
    await fs.unlink(absPath).catch(() => {});
  },
};
