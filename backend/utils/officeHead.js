// Logins of the heads who have no teaching department of their own, set up once at server start. Where a person was
// given a new login name it is their same staff record, so everything kept on it stays with it.
import { randomBytes } from 'crypto';
import { models, sequelize } from '../models/index.js';

const HEAD_ROLE = 7;

/** Once: Mr. Vivekrajan signs in as officehod and heads the office (ADMIN): its support staff's leave goes to him first. */
export async function ensureOfficeHead() {
  const admin = await models.Department.findOne({ where: { short_name: 'ADMIN' } });
  if (!admin) return console.warn('Office Head not set up: no ADMIN department');
  const login = 'officehod@nscet.org';
  const key = 'office_head_login_2027';
  if (!await models.SystemSetting.findByPk(key)) {
    const staff = await models.Faculty.findOne({ where: { email: 'vivekrajan@nscet.org' }, attributes: ['faculty_id', 'designation'] });
    if (!staff || await models.Faculty.count({ where: { email: login } })) {
      return console.warn(`officehod not set up: ${staff ? 'the login already exists' : 'no staff vivekrajan@nscet.org'}`);
    }
    await sequelize.query("UPDATE faculty_profiles SET email = :login, designation = 'Office Head' WHERE faculty_id = :id", { replacements: { login, id: staff.faculty_id } });
    await models.SystemSetting.create({ key, value: { faculty_id: staff.faculty_id, was_email: 'vivekrajan@nscet.org', was_designation: staff.designation } });
    console.log(`vivekrajan@nscet.org now signs in as ${login}`);
  }
  await makeHead('office_head_2027', login, admin.id);
}

/** The librarian's login. His leave also goes to the Vice Principal and then the Principal. */
export const LIBRARY_HOD = 'libraryhod@nscet.org';
const LIBRARIAN = 'sinthan@nscet.org';

/**
 * Once, at the update: Dr. Sinthan signs in as libraryhod from now on. It is his same staff record under the new login,
 * so everything kept on it (leave, attendance, profile) stays with it and nothing is copied or removed. Password unchanged.
 */
export async function ensureLibraryHod() {
  const key = 'library_hod_login_2027';
  if (await models.SystemSetting.findByPk(key)) return;
  const staff = await models.Faculty.findOne({ where: { email: LIBRARIAN }, attributes: ['faculty_id', 'designation'] });
  if (!staff || await models.Faculty.count({ where: { email: LIBRARY_HOD } })) {
    console.warn(`libraryhod not set up: ${staff ? 'the login already exists' : `no staff ${LIBRARIAN}`}`);
    return;
  }
  await sequelize.query("UPDATE faculty_profiles SET email = :email, designation = 'Library HOD' WHERE faculty_id = :id",
    { replacements: { email: LIBRARY_HOD, id: staff.faculty_id } });
  await models.SystemSetting.create({ key, value: { faculty_id: staff.faculty_id, was_email: LIBRARIAN, was_designation: staff.designation } });
  console.log(`${LIBRARIAN} now signs in as ${LIBRARY_HOD}`);
}

/** Once: makes that staff login the head of the department, so its staff's leave goes to them first. What was is kept. */
async function makeHead(key, email, departmentId) {
  if (await models.SystemSetting.findByPk(key)) return;
  const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
  const [staff] = await select("SELECT faculty_id id, department_id d, role_id r FROM faculty_profiles WHERE email = :email AND status = 'active'", { email });
  const [head] = await select("SELECT faculty_id id FROM faculty_profiles WHERE role_id = :role AND status = 'active' AND department_id = :d", { role: HEAD_ROLE, d: departmentId });
  if (!staff || (head && head.id !== staff.id)) {
    console.warn(`${email} not made head: ${staff ? 'the department already has one' : 'no such active staff'}`);
    return;
  }
  await sequelize.query('UPDATE faculty_profiles SET role_id = :role, department_id = :d WHERE faculty_id = :id', { replacements: { role: HEAD_ROLE, d: departmentId, id: staff.id } });
  await models.SystemSetting.create({ key, value: { faculty_id: staff.id, was_department: staff.d, was_role: staff.r } });
  console.log(`${email} now heads department ${departmentId}`);
}

/** Mrs. C. Geetha heads Placement: the coordinators' leave goes to her, then the Vice Principal and the Principal. */
export async function ensurePlacementHod() {
  const placement = await models.Department.findOne({ where: { short_name: 'PLACEMENT' } });
  if (!placement) return console.warn('Placement HOD not set up: no PLACEMENT department');
  await makeHead('placement_hod_2027', 'geethac@nscet.org', placement.id);
}

/** The library is a department of its own, headed by libraryhod; librarians' leave goes there first. */
export async function ensureLibraryDepartment() {
  const [library] = await models.Department.findOrCreate({ where: { short_name: 'LIBRARY' }, defaults: { full_name: 'Library' } });
  await makeHead('library_head_2027', LIBRARY_HOD, library.id);
  const key = 'library_staff_2027';
  if (await models.SystemSetting.findByPk(key)) return;
  const staff = await sequelize.query("SELECT faculty_id id, department_id d FROM faculty_profiles WHERE status = 'active' AND designation LIKE '%librar%' AND COALESCE(department_id, 0) <> :library",
    { replacements: { library: library.id }, type: sequelize.QueryTypes.SELECT });
  if (staff.length) await sequelize.query('UPDATE faculty_profiles SET department_id = :library WHERE faculty_id IN (:ids)', { replacements: { library: library.id, ids: staff.map((s) => s.id) } });
  await models.SystemSetting.create({ key, value: { moved: staff } });
}

/**
 * Mr. Ponnaiah is the Physical Education head and signs in as physicalhod from now on: the same staff record under the
 * new login, so all that is on it stays with it. The head takes the leave of Mr. Vayalsamy and Mrs. Pandiyammal first, then
 * the Vice Principal and the Principal. Others join when their department is set to PHYSICAL. Password unchanged.
 */
export async function ensurePhysicalHod() {
  const [physical] = await models.Department.findOrCreate({ where: { short_name: 'PHYSICAL' }, defaults: { full_name: 'Physical Education' } });
  const login = 'physicalhod@nscet.org';
  if (!await models.SystemSetting.findByPk('physical_head_login_2027')) {
    const staff = await models.Faculty.findOne({ where: { email: 'ponnaiah@nscet.org' }, attributes: ['faculty_id'] });
    if (!staff || await models.Faculty.count({ where: { email: login } })) {
      return console.warn(`physicalhod not set up: ${staff ? 'the login already exists' : 'no staff ponnaiah@nscet.org'}`);
    }
    await sequelize.query('UPDATE faculty_profiles SET email = :login WHERE faculty_id = :id', { replacements: { login, id: staff.faculty_id } });
    await models.SystemSetting.create({ key: 'physical_head_login_2027', value: { faculty_id: staff.faculty_id, was_email: 'ponnaiah@nscet.org' } });
    console.log(`ponnaiah@nscet.org now signs in as ${login}`);
  }
  await makeHead('physical_head_2027', login, physical.id);
  const key = 'physical_staff_2027';
  if (await models.SystemSetting.findByPk(key)) return;
  const staff = await sequelize.query("SELECT faculty_id id, department_id d FROM faculty_profiles WHERE status = 'active' AND email IN ('vayalsamy@nscet.org', 'pandsports19@gmail.com')",
    { type: sequelize.QueryTypes.SELECT });
  await moveTo(physical.id, key, staff);
}

/** Moves those staff into the department, keeping where each one was. */
async function moveTo(departmentId, key, staff) {
  if (staff.length) await sequelize.query('UPDATE faculty_profiles SET department_id = :d WHERE faculty_id IN (:ids)', { replacements: { d: departmentId, ids: staff.map((x) => x.id) } });
  await models.SystemSetting.create({ key, value: { moved: staff.map(({ id, d }) => ({ id, d })) } });
}

/**
 * "examcell": the exam cell's own login, looked after by Mr. K. Ganesh and separate from his personal one. It is the
 * head of the exam cell, so Santhosh Pandian's and Shalini's leave goes to it first, then the Vice Principal and the
 * Principal. The older exam cell account with the same address is switched off, not deleted.
 */
export async function ensureExamCell() {
  const [cell] = await models.Department.findOrCreate({ where: { short_name: 'EXAMCELL' }, defaults: { full_name: 'Exam Cell' } });
  const login = 'examcell@nscet.org';
  if (!await models.SystemSetting.findByPk('examcell_login_2027')) {
    if (await models.Faculty.count({ where: { email: login } })) return console.warn('Exam cell not set up: the login already exists');
    await sequelize.transaction(async (transaction) => {
      // a random password nobody knows: the Super Admin resets it (Faculty page) and hands the new one to Mr. Ganesh
      await models.Faculty.create({
        faculty_college_code: 'examcell', Name: 'examcell', email: login, password: randomBytes(24).toString('hex'),
        role_id: HEAD_ROLE, department_id: cell.id, designation: 'Exam Cell Head', staff_type: 'teaching', status: 'active',
      }, { transaction });
      await sequelize.query('UPDATE users SET isActive = 0 WHERE email = :login', { replacements: { login }, transaction });
      await models.SystemSetting.create({ key: 'examcell_login_2027', value: { login } }, { transaction });
    });
    console.log(`${login} added: reset its password in Super Admin > Faculty before first use`);
  }
  const key = 'examcell_staff_2027';
  if (await models.SystemSetting.findByPk(key)) return;
  const select = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
  const santhosh = await select("SELECT faculty_id id, department_id d FROM faculty_profiles WHERE status = 'active' AND email = 'santhoshpandian@nscet.org'");
  // Shalini's login is not known: moved when exactly one staff member has the name, so that no namesake is taken
  const shalini = await select("SELECT faculty_id id, department_id d FROM faculty_profiles WHERE status = 'active' AND (Name = 'Shalini' OR Name LIKE '% Shalini%' OR Name LIKE '%.Shalini%')");
  if (shalini.length !== 1) console.warn(`EXAMCELL: ${shalini.length} staff named Shalini; set her department to EXAMCELL in Super Admin`);
  await moveTo(cell.id, key, [...santhosh, ...(shalini.length === 1 ? shalini : [])]);
}
