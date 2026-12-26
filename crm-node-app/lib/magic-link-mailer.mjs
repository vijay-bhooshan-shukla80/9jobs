import nodemailer from 'nodemailer';

export const AUTHORIZED_CRM_EMAIL = 'info@9jobs.co';

export function createMagicLinkMailer(env = process.env, createTransport = nodemailer.createTransport) {
  const password = env.CRM_MAGIC_LINK_SMTP_PASSWORD;
  if (!password) throw new Error('MAGIC_LINK_EMAIL_CONFIGURATION_REQUIRED');

  const transport = createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: AUTHORIZED_CRM_EMAIL, pass: password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  return async function sendMagicLink({ url }) {
    if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('MAGIC_LINK_URL_INVALID');
    await transport.sendMail({
      from: { name: '9Jobs CRM', address: AUTHORIZED_CRM_EMAIL },
      to: AUTHORIZED_CRM_EMAIL,
      subject: 'Your 9Jobs CRM sign-in link',
      text: `Use this one-time link to sign in to the 9Jobs CRM. It expires in 10 minutes.\n\n${url}\n\nIf you did not request this, ignore this email.`,
      html: `<p>Use this one-time link to sign in to the 9Jobs CRM. It expires in 10 minutes.</p><p><a href="${url}">Sign in to 9Jobs CRM</a></p><p>If you did not request this, ignore this email.</p>`,
    });
  };
}
