import nodemailer from 'nodemailer';
import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  readonly kind: 'smtp' | 'dev-console';
  send(msg: MailMessage): Promise<void>;
}

/** Real SMTP delivery. */
export function smtpMailer(env: Env): Mailer {
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return {
    kind: 'smtp',
    async send(msg) {
      await transport.sendMail({ from: env.MAIL_FROM, ...msg });
    },
  };
}

/**
 * DEV FALLBACK (no SMTP_HOST): mail is written to the log and kept in memory instead of sent.
 * Tests read `outbox`; developers read the API log for links and codes.
 */
export function devMailer(log?: FastifyBaseLogger): Mailer & { outbox: MailMessage[] } {
  const outbox: MailMessage[] = [];
  return {
    kind: 'dev-console',
    outbox,
    async send(msg) {
      outbox.push(msg);
      if (outbox.length > 100) outbox.shift();
      log?.warn({ to: msg.to, subject: msg.subject }, `[DEV MAIL - not sent]\n${msg.text}`);
    },
  };
}

export function createMailer(env: Env, log?: FastifyBaseLogger): Mailer {
  if (env.SMTP_HOST) return smtpMailer(env);
  if (env.NODE_ENV === 'production') log?.error('SMTP_HOST is not set: emails are only logged');
  return devMailer(log);
}
