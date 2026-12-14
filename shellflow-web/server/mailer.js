// Sends email through SMTP (Zoho for now). All of it is set in the environment, so the sending
// address can change (MAIL_FROM) without touching the code:
//   SMTP_HOST, SMTP_PORT (465 = SSL), SMTP_USER, SMTP_PASS, MAIL_FROM
//   MAIL_ALLOW_ONLY  comma-separated addresses: only these really get email, the rest are only logged
// A Vercel preview never sends (previews share the live database and could email real staff).
const nodemailer = require('nodemailer');

function createMailer(env = process.env) {
  const preview = env.VERCEL_ENV === 'preview';
  const configured = !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  const allowOnly = String(env.MAIL_ALLOW_ONLY || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const from = env.MAIL_FROM || env.SMTP_USER || '';
  // off: nothing is sent or recorded (so a later real send still happens); on: sends, or skips a
  // person not on the allow-list (recorded as done, so removing the list does not flood people)
  const mode = preview || !configured ? 'off' : 'on';
  let transport = null;
  const transporter = () => {
    if (!transport) {
      const port = Number(env.SMTP_PORT) || 465;
      transport = nodemailer.createTransport({
        host: env.SMTP_HOST, port, secure: port === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
        connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000
      });
    }
    return transport;
  };
  return {
    mode,
    why: preview ? 'this is a Vercel preview' : !configured ? 'SMTP is not set up' : '',
    allowed: to => !allowOnly.length || allowOnly.includes(String(to).toLowerCase()),
    async send({ to, subject, text, html }) {
      if (mode === 'off') { console.log(`[shellflow] Email not sent (${this.why}): "${subject}" to ${to}`); return 'off'; }
      if (!this.allowed(to)) { console.log(`[shellflow] Email skipped (not on MAIL_ALLOW_ONLY): "${subject}" to ${to}`); return 'skipped'; }
      await transporter().sendMail({ from, to, subject, text, html });
      return 'sent';
    }
  };
}

module.exports = { createMailer };
