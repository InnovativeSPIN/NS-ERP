// Bulk entry: a CSV template per record type, and an upload that saves each row through
// the same controller as the single-entry form, so the same rules apply.
import { Op } from 'sequelize';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models } from '../models/index.js';
import { parseCsv, toCsv } from '../utils/csv.js';
import { passwordProblem } from '../utils/passwordPolicy.js';
import { createDepartment } from './admin/department.controller.js';
import { createClass } from './admin/class.controller.js';
import { createUser } from './admin/user.controller.js';
import { allocateSubjectToFaculty } from './department-admin/faculty-allocation.controller.js';
import { assignMentor } from './department-admin/mentorship.controller.js';
import { createPlacementDrive, checkPlacementCoordinator } from './faculty/placement-coordinator.controller.js';
import { addResearch } from './faculty/research.controller.js';
import { addPeriod, masterOf, facultyBusy } from './timetable/admin-entry.controller.js';
import { periodOfHour, usualBreakIds } from '../utils/hourLabels.js';
import { loose, findLoose, choices, normalYear } from '../utils/looseMatch.js';

const { Department, Class, User, Faculty, Student, Subject, FacultySubjectAssignment, MentorAllocation, PlacementDrive, TimetableMasterSlots, FacultyResearch } = models;

const MAX_ROWS = 500;
const SUPER = ['superadmin', 'super-admin'];

// Value is the role id the account screen's controller expects (7 = head of department)
const ADMIN_ROLES = { superadmin: 2, executiveadmin: 3, academicadmin: 4, 'exam-cell-admin': 8, hod: 7 };

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

const wholeNumber = (value, label, min, max) => {
  if (!value) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${label} must be a whole number from ${min} to ${max}`);
  return number;
};

// Excel often rewrites dates as DD-MM-YYYY, so both orders are accepted
const dateValue = (value, label) => {
  if (!value) return null;
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const local = value.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : [];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (!y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== Number(d)) throw new Error(`${label} must be a date such as 2026-06-30`);
  return date.toISOString().slice(0, 10);
};

const academicYear = (value) => {
  const year = normalYear(value);
  if (!year) throw new Error('Academic year must look like 2026-2027');
  return year;
};

const departmentByCode = async (code) => {
  const all = await Department.findAll();
  const department = findLoose(all, ['short_name', 'full_name'], code);
  if (!department) throw new Error(`Department "${code}" does not exist. Use one of: ${choices(all, 'short_name')}`);
  return department;
};

const ownClass = async (name, user) => {
  const all = await Class.findAll({ where: { department_id: user.department_id } });
  const record = findLoose(all, ['name'], name);
  if (!record) throw new Error(`Class "${name}" is not in your department. Your classes: ${choices(all, 'name')}`);
  return record;
};

const departmentSubject = async (code, departmentId) => {
  const all = await Subject.findAll({ where: { [Op.or]: [{ department_id: departmentId }, { available_to_all_departments: true }] } });
  const subject = findLoose(all.filter((x) => x.status !== 'archived'), ['subject_code', 'subject_name'], code) || findLoose(all, ['subject_code', 'subject_name'], code);
  if (!subject) throw new Error(`Subject "${code}" is not available to this department. Use one of: ${choices(all, 'subject_code')}`);
  return subject;
};

const facultyByEmail = async (email, where = {}) => {
  const faculty = await Faculty.findOne({ where: { email, ...where } });
  if (!faculty) throw new Error(`No faculty member with email "${email}"${where.department_id ? ' in your department' : ''}`);
  return faculty;
};

const departmentCodes = async () => (await Department.findAll({ order: [['short_name', 'ASC']] })).map((d) => d.short_name).join(' | ');
const classNames = async (user) => (await Class.findAll({ where: { department_id: user.department_id }, order: [['name', 'ASC']] })).map((c) => c.name).join(' | ');

/**
 * columns: [key, header, required, hint]
 * prepare(row, user) checks one row and returns { key, body } or { key, skip };
 * key identifies the record, to refuse the same one twice in a file; `also` lists
 * further values that must not repeat.
 */
export const ENTITIES = {
  departments: {
    example: ['CSE', 'Computer Science and Engineering'],
    title: 'Departments',
    roles: [...SUPER, 'academicadmin'],
    handler: createDepartment,
    columns: [
      ['code', 'Department code', true, 'Short code, e.g. CSE'],
      ['name', 'Department name', true, 'Full name'],
    ],
    prepare: async (row) => {
      const existing = await Department.findOne({ where: { [Op.or]: [{ short_name: row.code }, { full_name: row.name }] } });
      if (existing) throw new Error(`Department "${existing.short_name}" already exists`);
      return { key: ['code', row.code], also: [['name', row.name]], body: { code: row.code, name: row.name } };
    },
  },

  classes: {
    example: ['II CSE B', 'CSE', '3', 'B', '2025-2029', '2026-2027'],
    title: 'Classes',
    roles: [...SUPER, 'academicadmin'],
    handler: createClass,
    columns: [
      ['name', 'Class name', true, 'Must be new, e.g. II CSE B'],
      ['department', 'Department code', true, 'See the list below'],
      ['semester', 'Semester', false, '1 to 8'],
      ['section', 'Section', false, 'e.g. B'],
      ['batch', 'Batch', false, 'e.g. 2025-2029'],
      ['year', 'Academic year', false, 'e.g. 2026-2027'],
      ['room', 'Room', false, ''],
      ['capacity', 'Capacity', false, 'Number of seats'],
    ],
    reference: async () => [['Department codes', await departmentCodes()]],
    prepare: async (row) => {
      const department = await departmentByCode(row.department);
      if (await Class.findOne({ where: { name: row.name } })) throw new Error(`Class "${row.name}" already exists`);
      return {
        key: [row.name],
        body: {
          name: row.name,
          department_id: department.id,
          semester: wholeNumber(row.semester, 'Semester', 1, 8),
          section: row.section || null,
          batch: row.batch || null,
          academic_year: row.year ? academicYear(row.year) : null,
          room: row.room || null,
          capacity: wholeNumber(row.capacity, 'Capacity', 1, 500),
        },
      };
    },
  },

  admins: {
    example: ['A. Kumar', 'kumar@nscet.org', 'hod', 'choose-a-password', 'CSE', 'NS001', '9876543210'],
    title: 'Admin accounts',
    roles: SUPER,
    handler: createUser,
    columns: [
      ['name', 'Name', true, ''],
      ['email', 'Email', true, 'Used to sign in'],
      ['role', 'Role', true, Object.keys(ADMIN_ROLES).join(' | ')],
      ['password', 'Initial password', true, 'At least 4 characters'],
      ['department', 'Department code', false, 'Required for hod'],
      ['staffCode', 'Staff code', false, 'Required for hod'],
      ['phone', 'Phone', false, '10 digits'],
    ],
    reference: async () => [['Department codes', await departmentCodes()]],
    prepare: async (row) => {
      const role = row.role.toLowerCase();
      if (!ADMIN_ROLES[role]) throw new Error(`Role must be one of: ${Object.keys(ADMIN_ROLES).join(', ')}`);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) throw new Error('Email is not valid');
      const problem = passwordProblem(row.password);
      if (problem) throw new Error(problem.replace('The new password', 'The password'));
      if (row.phone && !/^\d{10}$/.test(row.phone)) throw new Error('Phone must be 10 digits');
      if (role === 'hod' && (!row.department || !row.staffCode)) throw new Error('Department code and staff code are required for hod');
      const department = row.department ? await departmentByCode(row.department) : null;
      const taken = await Promise.all([User, Faculty, Student].map((m) => m.findOne({ where: { email: row.email } })));
      if (taken.some(Boolean)) throw new Error(`An account with email "${row.email}" already exists`);
      if (role === 'hod' && await Faculty.findOne({ where: { faculty_college_code: row.staffCode } })) throw new Error(`Staff code "${row.staffCode}" is already used`);
      if (role === 'hod') {
        const head = await Faculty.findOne({ where: { department_id: department.id, role_id: 7, status: 'active' } });
        if (head) throw new Error(`${department.short_name} already has a head (${head.Name}). Change the HOD from the Admins screen`);
      }
      return {
        key: ['email', row.email],
        also: role === 'hod' ? [['staff code', row.staffCode], ['head of', department.id]] : [],
        body: {
          name: row.name,
          email: row.email,
          password: row.password,
          role_id: ADMIN_ROLES[role],
          department_id: department?.id,
          faculty_college_code: row.staffCode || undefined,
          phone: row.phone || undefined,
          phone_number: row.phone || undefined,
          isActive: true,
        },
      };
    },
  },

  'subject-allocations': {
    example: ['kumar@nscet.org', 'CS3301', 'II CSE', '2026-2027', '3', '45', '4'],
    title: 'Subject allocations',
    roles: ['department-admin'],
    handler: allocateSubjectToFaculty,
    columns: [
      ['facultyEmail', 'Faculty email', true, ''],
      ['subject', 'Subject code', true, 'See the list below'],
      ['class', 'Class name', true, 'See the list below'],
      ['year', 'Academic year', true, 'e.g. 2026-2027'],
      ['semester', 'Semester', false, '1 to 8; blank uses the class semester'],
      ['hours', 'Total hours', false, ''],
      ['periods', 'Periods per week', false, ''],
    ],
    reference: async (user) => [
      ['Your classes', await classNames(user)],
      ['Your subject codes', (await Subject.findAll({ where: { department_id: user.department_id }, order: [['subject_code', 'ASC']] })).map((s) => s.subject_code).join(' | ')],
    ],
    prepare: async (row, user) => {
      const cls = await ownClass(row.class, user);
      const faculty = await facultyByEmail(row.facultyEmail);
      const subject = await departmentSubject(row.subject, user.department_id);
      const semester = wholeNumber(row.semester, 'Semester', 1, 8) || cls.semester;
      if (!semester) throw new Error('Semester is required because the class has none');
      const year = academicYear(row.year);
      const existing = await FacultySubjectAssignment.findOne({
        where: { faculty_id: faculty.faculty_id, subject_id: subject.id, class_id: cls.id, academic_year: year },
      });
      return {
        key: [row.facultyEmail, row.subject, row.class, year],
        updates: Boolean(existing),
        body: {
          faculty_id: faculty.faculty_id,
          subject_id: subject.id,
          class_id: cls.id,
          academic_year: year,
          semester,
          total_hours: wholeNumber(row.hours, 'Total hours', 0, 500) ?? undefined,
          no_of_periods: wholeNumber(row.periods, 'Periods per week', 0, 40) ?? undefined,
        },
      };
    },
  },

  mentorship: {
    example: ['921023104001', 'kumar@nscet.org', '2026-2027'],
    title: 'Mentor allocations',
    roles: ['department-admin'],
    handler: assignMentor,
    columns: [
      ['rollNumber', 'Student roll number', true, 'Student of your department'],
      ['facultyEmail', 'Mentor email', true, 'Faculty of your department'],
      ['year', 'Academic year', true, 'e.g. 2026-2027'],
    ],
    prepare: async (row, user) => {
      const faculty = await facultyByEmail(row.facultyEmail, { department_id: user.department_id });
      const student = await Student.findOne({ where: { rollNumber: row.rollNumber, departmentId: user.department_id } });
      if (!student) throw new Error(`No student with roll number "${row.rollNumber}" in your department`);
      const year = academicYear(row.year);
      const current = await MentorAllocation.findOne({
        where: { student_id: student.id, faculty_id: faculty.faculty_id, academic_year: year, status: 'active' },
      });
      // a student has one mentor, so the roll number alone must be unique in the file
      if (current) return { key: [row.rollNumber], skip: 'already has this mentor' };
      return { key: [row.rollNumber], body: { faculty_id: faculty.faculty_id, student_ids: [student.id], academic_year: year } };
    },
  },

  timetable: {
    example: ['II CSE', 'Monday', '1', 'CS3301', 'kumar@nscet.org', '', 'theory'],
    title: 'Timetable periods',
    roles: SUPER,
    handler: addPeriod,
    columns: [
      ['class', 'Class name', true, 'See the list below'],
      ['day', 'Day', true, 'Monday to Saturday'],
      ['period', 'Hour', true, '1 to 7; intervals and lunch are not counted'],
      ['subject', 'Subject code', true, 'See the list below'],
      ['facultyEmail', 'Faculty email', true, ''],
      ['room', 'Room', false, ''],
      ['type', 'Type', false, 'theory or lab; blank is theory'],
      ['year', 'Academic year', false, 'Needed only for a class with no timetable yet, e.g. 2026-2027'],
    ],
    reference: async () => [
      ['Classes', (await Class.findAll({ order: [['name', 'ASC']] })).map((c) => c.name).join(' | ')],
      ['Subject codes', (await Subject.findAll({ order: [['subject_code', 'ASC']] })).map((s) => s.subject_code).join(' | ')],
    ],
    prepare: async (row) => {
      const classes = await Class.findAll({ where: { status: 'active' } });
      const cls = findLoose(classes, ['name'], row.class);
      if (!cls) throw new Error(`Class "${row.class}" does not exist. Use one of: ${choices(classes, 'name')}`);
      const day = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].find((d) => same(d, row.day));
      if (!day) throw new Error('Day must be Monday to Saturday');
      const hour = wholeNumber(row.period, 'Hour', 1, 7);
      const type = (row.type || 'theory').toLowerCase();
      if (!['theory', 'lab'].includes(type)) throw new Error('Type must be theory or lab');
      const master = await masterOf(cls.id);
      const period = periodOfHour(master ? master.break_period_ids : usualBreakIds(cls.semester), hour);
      const key = [row.class, day, hour];
      // a filled period is never overwritten
      if (master && await TimetableMasterSlots.findOne({ where: { master_id: master.id, day, period_slot_id: period } })) {
        return { key, skip: `${day} hour ${hour} is already filled` };
      }
      if (!master) {
        if (!row.year) throw new Error(`${row.class} has no timetable yet: fill in Academic year`);
        academicYear(row.year);
        if (!cls.semester || !cls.batch) throw new Error(`${row.class} needs a semester and batch first`);
      }
      const subject = await departmentSubject(row.subject, cls.department_id);
      const faculty = await facultyByEmail(row.facultyEmail);
      const busy = await facultyBusy(faculty.faculty_id, day, period, cls.id, cls.semester);
      if (busy) throw new Error(`${row.facultyEmail} already has ${busy} on ${day} hour ${hour}`);
      return {
        key,
        also: [['faculty', row.facultyEmail, day, period]],
        body: {
          class_id: cls.id, academic_year: row.year ? academicYear(row.year) : row.year, day, period_slot_id: period, subject_id: subject.id, faculty_id: faculty.faculty_id,
          room: row.room || null, session_type: type, is_lab_session: type === 'lab',
        },
      };
    },
  },

  'placement-drives': {
    example: ['Zoho', 'Developer', '6.5', '2026-12-20'],
    title: 'Placement drives',
    roles: ['faculty'],
    middleware: checkPlacementCoordinator,
    handler: createPlacementDrive,
    columns: [
      ['company', 'Company name', true, ''],
      ['position', 'Position', true, ''],
      ['package', 'Package (LPA)', true, 'e.g. 6.5'],
      ['date', 'Drive date', false, 'e.g. 2026-12-20'],
      ['description', 'Description', false, ''],
    ],
    prepare: async (row, user) => {
      const date = dateValue(row.date, 'Drive date');
      const existing = await PlacementDrive.findOne({
        where: { company_name: row.company, position: row.position, date, department_id: user.department_id },
      });
      if (existing) return { key: [row.company, row.position, date], skip: 'already entered' };
      return {
        key: [row.company, row.position, date],
        body: { company_name: row.company, position: row.position, package: row.package, date, description: row.description || null },
      };
    },
  },

  research: {
    example: ['Journal', 'A study of smart grids', '2026-06-30', '', 'A. Kumar'],
    title: 'Research publications',
    roles: ['faculty', 'department-admin', 'executiveadmin'],
    handler: addResearch,
    columns: [
      ['category', 'Category', true, 'Conference | Journal | Patent | Book Chapter'],
      ['title', 'Title', true, ''],
      ['from', 'From date', false, 'e.g. 2026-06-30'],
      ['to', 'To date', false, 'e.g. 2026-07-02'],
      ['authors', 'Author names', false, ''],
      ['publisher', 'Publisher / organizer', false, ''],
      ['status', 'Status', false, 'Published | Under Review | Accepted | Rejected (blank: Published)'],
      ['level', 'Type', false, 'International | National (blank: International)'],
      ['issn', 'ISSN / ISBN', false, ''],
      ['volume', 'Volume / issue', false, ''],
      ['pages', 'Pages', false, ''],
      ['indexed', 'Indexed in', false, 'e.g. Scopus, Web of Science'],
      ['impact', 'Impact factor', false, 'a number'],
      ['url', 'Link', false, ''],
      ['keywords', 'Keywords', false, ''],
    ],
    prepare: async (row, user) => {
      const pick = (value, options, label, fallback) => {
        if (!value) return fallback;
        const found = options.find((o) => same(o, value));
        if (!found) throw new Error(`${label} must be one of: ${options.join(', ')}`);
        return found;
      };
      const category = pick(row.category, ['Conference', 'Journal', 'Patent', 'Book Chapter'], 'Category');
      const from = dateValue(row.from, 'From date');
      const to = dateValue(row.to, 'To date');
      if (from && to && to < from) throw new Error('To date cannot be before From date');
      if (row.impact && Number.isNaN(Number(row.impact))) throw new Error('Impact factor must be a number');
      const existing = await FacultyResearch.findOne({ where: { faculty_id: user.faculty_id, title: row.title, category } });
      if (existing) return { key: [category, row.title], skip: 'already entered' };
      return {
        key: [category, row.title],
        body: {
          category, title: row.title, publication_date: from, end_date: to, author_names: row.authors || null,
          publisher_organizer: row.publisher || null, status: pick(row.status, ['Published', 'Under Review', 'Accepted', 'Rejected'], 'Status', 'Published'),
          type: pick(row.level, ['International', 'National'], 'Type', 'International'), issn_isbn: row.issn || null,
          volume_issue: row.volume || null, pages: row.pages || null, indexed_in: row.indexed || null,
          impact_factor: row.impact || null, url: row.url || null, keywords: row.keywords || null,
        },
      };
    },
  },
};

const entityFor = (req) => {
  const entity = Object.hasOwn(ENTITIES, req.params.entity) ? ENTITIES[req.params.entity] : null;
  if (!entity) throw new ErrorResponse('Unknown bulk entry type', 404);
  if (!entity.roles.includes(req.user.role)) throw new ErrorResponse('Not authorized for this bulk entry', 403);
  return entity;
};

// Runs a controller or middleware as if a form had called it
const invoke = (fn, req) => new Promise((resolve) => {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { resolve({ status: this.statusCode, body }); return this; },
  };
  fn(req, res, (error) => resolve(error ? { status: error.statusCode || 500, error } : { status: 200 }));
});

const runMiddleware = async (entity, req) => {
  if (!entity.middleware) return;
  const result = await invoke(entity.middleware, req);
  if (result.error) throw result.error;
};

const saveProblem = (result) => {
  const { error, status, body } = result;
  if (error?.name === 'SequelizeUniqueConstraintError') return 'This record already exists';
  if (error?.name === 'SequelizeValidationError') return error.errors.map((e) => e.message).join('; ');
  if (status < 500) return error?.message || body?.error || body?.message || 'Could not be saved';
  if (error) console.error('Bulk entry row failed:', error);
  return 'Could not be saved because of a server error';
};

// @route GET /api/v1/bulk/:entity/template
export const downloadTemplate = asyncHandler(async (req, res) => {
  const entity = entityFor(req);
  await runMiddleware(entity, req);
  const reference = entity.reference ? await entity.reference(req.user) : [];
  const rows = [
    entity.columns.map(([, header]) => header),
    [`# ${entity.title}: type one record per row under the headings. Lines starting with # are ignored.`],
    ...entity.columns.map(([, header, required, hint]) => [`# ${header} (${required ? 'required' : 'optional'}) ${hint}`.trim()]),
    ...(entity.example ? [[`# Example row: ${entity.example.join(' , ')}`]] : []),
    ...reference.map(([label, values]) => [`# ${label}: ${values || 'none yet'}`]),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.entity}-template.csv"`);
  res.send(toCsv(rows));
});

// @route POST /api/v1/bulk/:entity   body: { csv }
export const uploadBulk = asyncHandler(async (req, res) => {
  const entity = entityFor(req);
  await runMiddleware(entity, req);

  const table = parseCsv(req.body?.csv)
    .map((cells, index) => ({ cells: cells.map((c) => c.trim()), line: index + 1 }))
    .filter(({ cells }) => cells.some(Boolean) && !cells[0].startsWith('#'));
  if (!table.length) throw new ErrorResponse('The file is empty. Download the template and fill it in.', 400);

  const [heading, ...data] = table;
  const positions = entity.columns.map(([, header]) => heading.cells.findIndex((h) => loose(h) === loose(header)));
  const missing = entity.columns.filter(([, , required], i) => required && positions[i] < 0).map(([, header]) => header);
  if (missing.length) throw new ErrorResponse(`Missing column(s): ${missing.join(', ')}. Use the downloaded template.`, 400);
  if (!data.length) throw new ErrorResponse('There are no rows under the headings.', 400);
  if (data.length > MAX_ROWS) throw new ErrorResponse(`Upload at most ${MAX_ROWS} rows at a time.`, 400);

  // Check every row first: if any is wrong, nothing is saved
  const errors = [];
  const ready = [];
  const seen = new Map();
  for (const { cells, line } of data) {
    try {
      const row = {};
      entity.columns.forEach(([key, header, required], i) => {
        row[key] = positions[i] < 0 ? '' : (cells[positions[i]] || '');
        if (required && !row[key]) throw new Error(`${header} is empty`);
      });
      const prepared = await entity.prepare(row, req.user);
      const keys = [prepared.key, ...(prepared.also || [])].map((parts) => parts.map((p) => String(p ?? '').toLowerCase()).join('|'));
      const repeated = keys.find((k) => seen.has(k));
      if (repeated !== undefined) throw new Error(`Same record as row ${seen.get(repeated)}`);
      keys.forEach((k) => seen.set(k, line));
      ready.push({ line, ...prepared });
    } catch (error) {
      if (error.name?.startsWith('Sequelize')) throw error;
      errors.push({ row: line, message: error.message });
    }
  }
  if (errors.length) {
    return res.status(400).json({ success: false, error: 'Nothing was saved. Correct these rows and upload again.', errors });
  }

  let created = 0;
  let updated = 0;
  const skipped = [];
  for (const item of ready) {
    if (item.skip) { skipped.push({ row: item.line, message: item.skip }); continue; }
    const result = await invoke(entity.handler, {
      user: req.user, body: { ...item.body }, params: {}, query: {}, headers: req.headers, ip: req.ip,
    });
    if (result.error || result.status >= 400) errors.push({ row: item.line, message: saveProblem(result) });
    else if (item.updates) updated += 1;
    else created += 1;
  }
  res.status(200).json({ success: true, created, updated, skipped, errors });
});
