// Principal portal: separate Principal and Executive Admin logins, the activity planner table,
// and Vice Principal notifications. Safe to run twice.
import 'dotenv/config';
const { sequelize } = await import('../config/db.js');
const { PrincipalEvent } = await import('../services/principalEvents.js');

await PrincipalEvent.sync();

await sequelize.query(`ALTER TABLE push_notifications MODIFY recipient_type
  ENUM('faculty','department-admin','student','executiveadmin','superadmin','all','vice-principal') NOT NULL`);

// principal@ belonged to two accounts. The Principal's own staff record keeps it, with the same
// password as before; the other account becomes executiveadmin@.
const [[shared]] = await sequelize.query("SELECT id, password FROM users WHERE email = 'principal@nscet.org'");
const [[principal]] = await sequelize.query("SELECT faculty_id FROM faculty_profiles WHERE email = 'principal@nscet.org' AND role_id IN (3, 4)");
if (shared && principal) {
  await sequelize.transaction(async (transaction) => {
    await sequelize.query('UPDATE faculty_profiles SET password = :password, designation = \'Principal\' WHERE faculty_id = :id',
      { replacements: { password: shared.password, id: principal.faculty_id }, transaction });
    await sequelize.query("UPDATE users SET email = 'executiveadmin@nscet.org', name = 'Executive Admin', designation = 'Executive Admin' WHERE id = :id",
      { replacements: { id: shared.id }, transaction });
  });
  console.log('Logins split: principal@ is the Principal, executiveadmin@ is the Executive Admin');
}
console.log('Principal portal ready');
process.exit(0);
