import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env.js';
import { requireAuth, type AuthedRequest } from '../../middleware/auth.js';
import { verifyFileDownloadToken } from '../../shared/crypto.js';
import { UnauthorizedError, ValidationError } from '../../shared/errors.js';
import { fileService } from './file.service.js';

export const fileRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_BYTES },
});

fileRouter.post('/upload', requireAuth, upload.single('file'), async (req: AuthedRequest, res, next) => {
  try {
    if (!req.file) {
      next(new ValidationError('No file uploaded'));
      return;
    }
    const entityType = (req.body.entityType as string) || 'ATTACHMENT';
    const entityId = (req.body.entityId as string) || crypto.randomUUID();
    const fileKind = (req.body.fileKind as string) || 'DOCUMENT';

    const record = await fileService.savePrivateBuffer({
      entityType,
      entityId,
      fileKind,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      buffer: req.file.buffer,
      uploadedById: req.user!.id,
    });

    const downloadPath = await fileService.buildSignedDownloadPath(record.id, req.user!.id);

    res.status(201).json({
      success: true,
      data: {
        id: record.id,
        originalName: record.originalName,
        mimeType: record.mimeType,
        fileSizeBytes: record.fileSizeBytes,
        downloadPath,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

fileRouter.get('/:id/download', async (req, res, next) => {
  try {
    const token = req.query.token as string | undefined;
    if (!token) {
      next(new UnauthorizedError('Signed download token required'));
      return;
    }
    const check = verifyFileDownloadToken(token, String(req.params.id));
    if (!check.valid) {
      next(new UnauthorizedError('Invalid or expired signed download token'));
      return;
    }

    const { record, buffer } = await fileService.readPrivateFile(String(req.params.id));
    const asAttachment = req.query.download === '1' || req.query.download === 'true';
    const disposition = asAttachment ? 'attachment' : 'inline';
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${record.originalName.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
