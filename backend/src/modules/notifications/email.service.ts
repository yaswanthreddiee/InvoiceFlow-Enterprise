import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors.js';
import { logger } from '../../shared/logger.js';

export const emailService = {
  isConfigured(): boolean {
    return Boolean(env.SMTP_ENABLED && env.SMTP_HOST);
  },

  async sendInvoiceEmail(params: {
    to: string;
    subject: string;
    htmlBody: string;
    pdfBuffer: Buffer;
    pdfFilename: string;
  }): Promise<{ messageId: string }> {
    if (!this.isConfigured()) {
      throw new AppError(
        'Email delivery is not configured (SMTP_ENABLED=false or SMTP_HOST missing). Configure SMTP or Mailpit to send emails.',
        503,
        'SMTP_NOT_CONFIGURED'
      );
    }

    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    });

    const info = await transporter.sendMail({
      from: env.SMTP_FROM,
      to: params.to,
      subject: params.subject,
      html: params.htmlBody,
      attachments: [
        {
          filename: params.pdfFilename,
          content: params.pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    logger.info({ to: params.to, messageId: info.messageId }, 'Sent invoice email via SMTP');
    return { messageId: info.messageId };
  },
};

export const whatsappService = {
  isEnabled(): boolean {
    return Boolean(env.WHATSAPP_ENABLED && env.WHATSAPP_API_URL && env.WHATSAPP_ACCESS_TOKEN);
  },
};
