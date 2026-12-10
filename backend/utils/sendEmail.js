import nodemailer from 'nodemailer';

// A mailbox that needs a sign-in is not usable until its password is filled in
export const isEmailConfigured = () =>
  Boolean(process.env.SMTP_HOST) && (!process.env.SMTP_EMAIL || Boolean(process.env.SMTP_PASSWORD));

export const createTransport = () => {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    ...(process.env.SMTP_EMAIL
      // Google shows app passwords in groups of four: the spaces are not part of it
      ? { auth: { user: process.env.SMTP_EMAIL, pass: process.env.SMTP_PASSWORD.replace(/\s+/g, '') } }
      : {}),
  });
};

const sendEmail = async (options) => {
  const info = await createTransport().sendMail({
    from: `${process.env.FROM_NAME || 'NS-ERP'} <${process.env.FROM_EMAIL || process.env.SMTP_EMAIL}>`,
    to: options.email,
    subject: options.subject,
    text: options.message,
    html: options.html
  });
  console.log('Message sent: %s', info.messageId);
};

export default sendEmail;
