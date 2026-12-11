import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';

let transporter: Transporter | null = null;

function resolveSmtpHost(): string {
  const host = env.smtpHost.trim();
  if (host) return host;
  if (env.smtpUser.trim().toLowerCase().endsWith('@gmail.com')) {
    return 'smtp.gmail.com';
  }
  return '';
}

export function isSmtpConfigured(): boolean {
  return Boolean(resolveSmtpHost() && env.smtpUser.trim() && env.smtpPass.trim());
}

export function getEmailNotificationStatus(): { configured: boolean; message: string } {
  if (isSmtpConfigured()) {
    return {
      configured: true,
      message: 'Email notifications are active.',
    };
  }
  return {
    configured: false,
    message: 'Email notifications are not configured.',
  };
}

function getTransporter(): Transporter | null {
  const host = resolveSmtpHost();
  if (!host || !env.smtpUser.trim() || !env.smtpPass.trim()) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: {
        user: env.smtpUser.trim(),
        pass: env.smtpPass.trim(),
      },
    });
  }
  return transporter;
}

export async function sendReminderEmail(to: string, subject: string, body: string): Promise<boolean> {
  const client = getTransporter();
  if (!client) {
    return false;
  }

  try {
    await client.sendMail({
      from: env.emailFrom || env.smtpUser.trim(),
      to,
      subject,
      text: body,
    });
    return true;
  } catch (err) {
    console.error('[EmailService] Failed to send email:', err instanceof Error ? err.message : err);
    return false;
  }
}
