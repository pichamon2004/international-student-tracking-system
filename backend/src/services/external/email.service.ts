import { Resend } from 'resend';

let resend: Resend | null = null;

const getClient = (): Resend => {
  if (!resend) {
    resend = new Resend(process.env.RESEND_API_KEY);
  }
  return resend;
};

export type SendEmailResult = { ok: true } | { ok: false; reason: string };

// Resend reports most failures in `error` rather than throwing, so both paths
// are checked. Only the recipient, subject and Resend's error are logged.
export const sendEmail = async (
  to: string,
  subject: string,
  html: string,
  text?: string
): Promise<SendEmailResult> => {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not configured — email not sent to:', to);
    return { ok: false, reason: 'Email service is not configured' };
  }
  try {
    const from = process.env.EMAIL_FROM || 'IST System <noreply@ist.kku.ac.th>';
    const { error } = await getClient().emails.send({ from, to, subject, html, ...(text && { text }) });
    if (error) {
      console.error(`[Email] Resend rejected email to ${to} (subject: "${subject}"): ${error.name} — ${error.message}`);
      return { ok: false, reason: error.message };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[Email] Failed to send email to ${to} (subject: "${subject}"): ${message}`);
    return { ok: false, reason: message };
  }
};

// For actions where the user pressed "send" — the short message reaches the
// page, the details stay in the log written by sendEmail.
export const sendEmailOrThrow = async (to: string, subject: string, html: string, text?: string) => {
  const result = await sendEmail(to, subject, html, text);
  if (!result.ok) {
    throw Object.assign(new Error('The email could not be sent. Please try again later.'), { statusCode: 502 });
  }
};

// Absolute link into the frontend for emails; null when FRONTEND_URL is not set.
export const frontendLink = (path: string): string | null => {
  const base = (process.env.FRONTEND_URL ?? '').replace(/\/$/, '');
  if (!base) {
    console.warn('[Email] FRONTEND_URL not configured — email sent without a link to', path);
    return null;
  }
  return `${base}${path}`;
};

export const applyTemplateVariables = (
  text: string,
  variables: Record<string, string>
): string => {
  let result = text;
  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
  }
  return result;
};
