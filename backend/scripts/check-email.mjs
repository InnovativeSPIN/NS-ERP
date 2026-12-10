// Checks that the ERP mailbox in .env can sign in. Sends nothing.
import dotenv from 'dotenv';
import { createTransport, isEmailConfigured } from '../utils/sendEmail.js';

dotenv.config();

if (!isEmailConfigured()) {
  console.error('Email is not set up: fill SMTP_HOST, SMTP_EMAIL and SMTP_PASSWORD in backend/.env');
  process.exit(1);
}
try {
  await createTransport().verify();
  console.log(`Mailbox sign-in works: ${process.env.SMTP_EMAIL}`);
} catch (error) {
  console.error('Mailbox sign-in failed:', error.message);
  process.exit(1);
}
