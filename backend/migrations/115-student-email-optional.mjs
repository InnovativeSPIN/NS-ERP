// Students may have no email until they add one in their profile. The made-up "<register no>@nscet.org"
// addresses were never real mailboxes, so they are cleared (sign-in with the register number is unchanged).
import 'dotenv/config';
import { sequelize } from '../config/db.js';

await sequelize.query('ALTER TABLE student_profile MODIFY email VARCHAR(150) NULL');
const [result] = await sequelize.query("UPDATE student_profile SET email = NULL WHERE email REGEXP '^[0-9]{12}@nscet\\.org$'");
console.log('student_profile: email optional; placeholders cleared:', result.affectedRows ?? result.info);
await sequelize.close();
