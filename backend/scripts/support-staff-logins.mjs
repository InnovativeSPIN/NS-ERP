// Support staff sign in as <name>@nscet.org. Only the login email changes (never the password).
// Run from backend/:  node scripts/support-staff-logins.mjs          shows what would change
//                     node scripts/support-staff-logins.mjs --apply  changes it
import 'dotenv/config';
const { sequelize } = await import('../config/db.js');
const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const apply = process.argv.includes('--apply');

// "Mrs. S. Kavitha" -> "kavitha": no title, no initials, the way most of them already are
const slug = (name) => String(name).replace(/^\s*((mr|mrs|ms|miss|dr|prof)\b\.?\s*)+/i, '').split(/[\s.]+/).filter((w) => w.length > 1)
  .join('').toLowerCase().replace(/[^a-z]/g, '') || 'staff';

const staff = await select(
  `SELECT f.faculty_id id, f.Name name, f.email, s.id supportId FROM support_staff s
     JOIN faculty_profiles f ON f.faculty_id = s.faculty_id WHERE s.status = 'active' ORDER BY f.faculty_id`);
const mine = new Set(staff.map((s) => s.id));
// every login already in use by someone else
const taken = new Set([
  ...(await select('SELECT faculty_id id, LOWER(email) email FROM faculty_profiles WHERE email IS NOT NULL')).filter((r) => !mine.has(r.id)).map((r) => r.email),
  ...(await select('SELECT LOWER(email) email FROM users')).map((r) => r.email),
]);

const changes = staff.map((s) => {
  const base = slug(s.name);
  let email = `${base}@nscet.org`;
  for (let n = 2; taken.has(email); n += 1) email = `${base}${n}@nscet.org`;
  taken.add(email);
  return { ...s, to: email };
});

const changed = changes.filter((c) => c.to !== String(c.email || '').toLowerCase());
for (const c of changed) console.log(`${c.name}\t${c.email || '-'}\t->\t${c.to}`);
if (apply) {
  await sequelize.transaction(async (transaction) => {
    for (const c of changed) {
      const run = (sql) => sequelize.query(sql, { replacements: c, transaction });
      await run('UPDATE faculty_profiles SET email = :to WHERE faculty_id = :id');
      await run('UPDATE support_staff SET email = :to WHERE id = :supportId');
    }
  });
}
console.log(apply ? `${changed.length} logins changed.` : `${changed.length} logins would change. Add --apply to change them.`);
process.exit(0);
