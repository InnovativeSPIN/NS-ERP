import dotenv from 'dotenv';
dotenv.config();

import { sequelize } from '../config/db.js';
import bcrypt from 'bcryptjs';

// `--seed-only` resets just the test accounts the setup scripts create
const SEED_ACCOUNTS = ['nscetadmin', 'superadmin', 'executiveadmin', 'academicadmin', 'timetableincharge', 'examcell', 'drmathalai.raj', 'faculty', 'student']
  .map((name) => `${name}@nscet.org`);
const seedOnly = process.argv.includes('--seed-only');
const where = seedOnly ? ' WHERE email IN (:emails)' : '';

async function resetPasswords() {
  try {
    await sequelize.authenticate();
    console.log('Connected to MySQL...');

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash('password', salt);

    await sequelize.query('UPDATE users SET password = :hash' + where, {
      replacements: { hash, emails: SEED_ACCOUNTS }
    });
    console.log('Updated users table');

    await sequelize.query('UPDATE faculty_profiles SET password = :hash' + where, {
      replacements: { hash, emails: SEED_ACCOUNTS }
    });
    console.log('Updated faculty_profiles table');

    await sequelize.query('UPDATE student_profile SET password = :hash' + where, {
      replacements: { hash, emails: SEED_ACCOUNTS }
    });
    console.log('Updated student_profile table');

    console.log(`${seedOnly ? 'Test account' : 'All'} passwords successfully reset to "password"!`);
    process.exit(0);
  } catch (error) {
    console.error('Error resetting passwords:', error);
    process.exit(1);
  }
}

resetPasswords();
