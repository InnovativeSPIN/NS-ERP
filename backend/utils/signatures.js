// The saved digital signatures of the people who approve: HOD, Vice Principal and Principal.
import { Signature } from '../models/StaffLeaveForm.model.js';
import { sequelize } from '../models/index.js';

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const imageOf = async (owner_type, owner_id) => (owner_id ? (await Signature.findOne({ where: { owner_type, owner_id } }))?.image || null : null);

export const hodSignature = (facultyId) => imageOf('faculty', facultyId);

/** `seat`: 'vice' or 'principal'. Saved under their office login, or under their own staff record. */
export async function officerSignature(seat) {
  // the Principal signs in as "executiveadmin"; the Vice Principal has a login of their own
  const [login] = await select(
    `SELECT s.image FROM e_signatures s JOIN users u ON s.owner_type = 'user' AND s.owner_id = u.id JOIN roles r ON r.role_id = u.role_id
      WHERE REPLACE(r.role_name, '-', '') = :role ORDER BY s.updated_at DESC LIMIT 1`, { role: seat === 'vice' ? 'viceprincipal' : 'executiveadmin' });
  if (login) return login.image;
  const [staff] = await select(
    seat === 'vice' ? "SELECT faculty_id id FROM faculty_profiles WHERE email = 'sathya@nscet.org'"
      : "SELECT faculty_id id FROM faculty_profiles WHERE role_id = 4 AND status = 'active' LIMIT 1");
  return imageOf('faculty', staff?.id);
}
