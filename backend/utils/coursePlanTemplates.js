// The college course plan formats (NAC/TLP-07a, 07a.2, 08a, 09), one per subject type.
// The same definition drives the entry form, the document view and the checks on the server.
//
// `details`  - the course details. Nothing is mandatory.
// `progress` - the course plan itself, added bit by bit as the course goes on.

const BLOOMS = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'];
export const PO_COLUMNS = [...Array.from({ length: 12 }, (_, i) => `PO${i + 1}`), 'PSO1', 'PSO2', 'PSO3'];

export const SUBJECT_TYPES = { Theory: 'theory', 'Theory+Practical': 'theorylab', Practical: 'lab', Project: 'project' };
export const SUBJECT_TYPE_LABELS = { Theory: 'Theory', 'Theory+Practical': 'Theory cum Lab', Practical: 'Lab', Project: 'Project' };

const text = (key, label, extra = {}) => ({ key, label, kind: 'text', required: false, ...extra });
const area = (key, label, extra = {}) => ({ key, label, kind: 'textarea', required: false, ...extra });
const list = (key, label, extra = {}) => ({ key, label, kind: 'list', required: false, ...extra });
const col = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const table = (key, label, columns, extra = {}) => ({ key, label, kind: 'table', columns, required: false, ...extra });

const courseCode = text('course_code', 'Course code (as in the course file, e.g. C304)');
const choice = text('choice', 'Choice / category (e.g. Core, ES (PC))');

const outcomes = (label) => table('outcomes', label, [
  col('code', 'CO'),
  col('outcome', 'Outcome', 'textarea'),
  col('bloom', "Bloom's taxonomy level", 'text', { suggestions: BLOOMS }),
]);

const mapping = (label) => ({ key: 'mapping', label, kind: 'matrix', required: false, columns: PO_COLUMNS, rowsFrom: 'outcomes', help: "3 = Strong, 2 = Moderate, 1 = Low, '-' = not mapped" });

const evaluation = (key, label, items, extra = {}) => ({ key, label, kind: 'choices', required: false, items, options: ['Yes', 'No', 'NA'], ...extra });

const direct = (withLab) => evaluation('evaluation_direct', 'CO assessment - direct', [
  'Internal / Model test', 'Unit test / CAT', 'Case study', 'Assignment / Seminar', 'Quiz',
  'Group discussion', 'Role play', withLab ? 'Project / Lab' : 'Project', 'University exam (external)',
]);
const indirect = evaluation('evaluation_indirect', 'CO assessment - indirect', ['Course exit survey']);

// The attainment rules printed on the format. Pre-filled, and editable because they vary by subject.
const attainment = (key, label, rows) => ({
  key, label, kind: 'table', required: false, columns: [col('item', 'Particular'), col('rule', 'Rule', 'textarea')],
  defaults: rows.map(([item, rule]) => ({ item, rule })), help: 'Taken from the format. Change only if your subject or department uses different values.',
});

const LEVELS = [
  ['Attainment level 3', '70% of students got more than the target competence level'],
  ['Attainment level 2', '60% of students got more than the target competence level'],
  ['Attainment level 1', '50% of students got more than the target competence level'],
  ['Not met', 'Students below 50% of target'],
];
const CALCULATIONS = [
  ['Direct attainment of COs', '0.8 x CO attainment (Direct) + 0.2 x CO attainment (Indirect)'],
  ['Overall attainment of CO', '0.5 x CO attainment (Internal overall) + 0.5 x CO attainment (University)'],
  ['PO individual attainment', 'Overall attainment of CO x (Average of CO-PO mapping score of individual POs / 3)'],
  ['PSO individual attainment', 'Overall attainment of CO x (Average of CO-PSO mapping score of individual PSOs / 3)'],
];
const THEORY_ATTAINMENT = [
  ['Internal exam threshold', 'Class average below 60%: threshold 50%. Class average 60% and above: threshold 60%'],
  ['University exam threshold', 'Class average below 70%: threshold 50%. Class average 70% and above: threshold 70%'],
  ['Assignment and other benchmarks', 'Common assignment 20%, Group / Seminar 40%, Case study 50%, Mini project 50%, Quiz / GD / RP / Lab 30%'],
  ...LEVELS, ...CALCULATIONS,
];

const books = list('books', 'Books to be referred (available in library)', { placeholder: 'Author, "Title", Publisher, Year (Unit)' });
const elearning = list('elearning', 'E-learning resources', { placeholder: 'https://...' });

const batches = table('batches', 'Students / batches', [
  col('register_numbers', 'Student register numbers'), col('total', 'Total no. of students', 'number'), col('batch', 'Batch number'),
]);

const beyondSyllabus = table('beyond_syllabus', 'Content beyond syllabus', [
  col('course', 'Course code & title'), col('content', 'Syllabus of content beyond syllabus', 'textarea'),
  col('lecture', 'L (hrs)', 'number'), col('tutorial', 'T (hrs)', 'number'), col('practical', 'P (hrs)', 'number'), col('total', 'Total hrs', 'number'),
  col('cos', 'Contributing COs'), col('pos', 'Contributing POs & PSOs'), col('source', 'Source (DAC / Placement cell / Alumni)'),
], { required: false });

const schedule = table('lesson_schedule', 'Lesson schedule (planned with timetable)', [
  col('unit', 'Unit no. / description'), col('from', 'From', 'date'), col('to', 'To', 'date'),
  col('periods', 'Total periods', 'number'), col('co', 'Course outcome'), col('remarks', 'Remarks (if any deviation)'),
], { required: false });

const unitTests = (label) => table('unit_tests', label, [col('date', 'Date', 'date'), col('portion', 'Unit / CAT portion')], { required: false });

const internalTests = (label) => table('internal_tests', label, [
  col('date', 'Tentative date', 'date'), col('portion', 'Portion'), col('appeared', 'Total appeared', 'number'), col('pass', 'Pass %', 'number'),
], { required: false });

const activities = (label) => table('activities', label, [
  col('phase', 'Internal phase'), col('type', 'Type of activity'), col('co', 'Course outcome'), col('topic', 'Topic', 'textarea'),
  col('marks', 'Marks allotted', 'number'), col('announced', 'Announced date', 'date'), col('submitted', 'Submitted date', 'date'),
], { required: false });

const tutorials = table('tutorials', 'Tutorial (if applicable)', [
  col('unit', 'Unit no.'), col('topic', 'Topic (questions / problems / exercises)', 'textarea'), col('co', 'Course outcome'),
  col('count', 'Question count', 'number'), col('discussed', 'Discussed date', 'date'), col('completed', 'Completed date', 'date'),
], { required: false });

const contents = (items) => ({ key: 'file_contents', label: 'Course file leaf - contents available in the file', kind: 'checklist', required: false, items });

const THEORY_CONTENTS = [
  'Syllabus', 'Course plan', 'Students name list', 'Individual time table', 'Course materials - Unit I', 'Course materials - Unit II',
  'Course materials - Unit III', 'Course materials - Unit IV', 'Course materials - Unit V', 'Content beyond syllabus with materials & source',
  'Tutorial sheet (if applicable)', 'Exam cell question bank (Part A, B & C)', 'Question bank (two marks with answers)',
  'University question bank with answer keys', 'Performance assessment documents - assignments, tutorials, quiz, mini projects, case study etc. with samples',
  'CAT / unit test questions', 'CAT / unit test mark statement & analysis', 'Internal test questions and answer key',
  'Internal test answer papers (best, average, poor)', 'Internal mark statement & result analysis report',
  'Action taken / impact analysis on slow learners & bright students list', 'Internal assessment consolidated report',
  'Previous CO attainment analysis report, current semester CO attainment & analysis report with proof', 'Course exit survey (indirect attainment)',
  'University feedback summary, mark statement & result analysis', 'POs and COs attainment (after publishing university results with indirect)',
];
const LAB_CONTENTS = THEORY_CONTENTS.map((item) => item
  .replace('Course materials - Unit V', 'Course materials - Unit V & lab manual')
  .replace('Internal test questions and answer key', 'Internal test & practical questions and answer key')
  .replace('Internal test answer papers (best, average, poor)', 'Internal test & practical answer papers (best, average, poor)')
  .replace('Internal mark statement & result analysis report', 'Internal mark statement & result analysis report, sample records'));
const PROJECT_CONTENTS = [
  'Syllabus', 'Project action plan', 'Students name list', 'Individual time table', 'Project guide and batch allotment', 'Project approval form',
  'List of projects approved', 'Project progress report', 'Project review report', 'Performance attainment & analysis report',
  'Course exit survey (indirect attainment)', 'University project mark statement & result analysis',
  'POs and COs attainment (after publishing university results with indirect)', 'Project report, publication, PPTs (soft copy)',
];

const DELIVERY = ['BB', 'PPT', 'VD', 'GD', 'RP', 'SEM', 'DM', 'WS', 'MPJ', 'AS', 'TUT'];

const lessons = (title, extra = {}) => ({
  title,
  groupLabel: 'Unit / chapter heading',
  topicLabel: 'Topic',
  deliveryOptions: DELIVERY,
  deliveryHelp: 'BB - Blackboard, VD - Videos, GD - Group discussion, RP - Role play, SEM - Seminar, DM - Demo/Lab, WS - Web search, MPJ - Mini project, AS - Assignment, TUT - Tutorial',
  showBtl: true,
  showReference: true,
  ...extra,
});

const LAB_FILE_CONTENTS = [
  'Syllabus', 'Course plan', 'Students name list', 'Individual time table', 'Lab manual', 'Content beyond syllabus with materials',
  'Viva question and answers', 'Internal practical exam 1, 2 question', 'Internal practical exam 1, 2 answer papers (best, average and poor)',
  'Slow learners lists and action taken / impact analysis', 'Internal practical mark statement & result analysis report, sample records',
  'Internal assessment consolidated report', 'Previous CO attainment analysis report, CO attainment analysis (current sem) & analysis report with proof',
  'Course exit survey (indirect attainment)', 'University practical mark statement & result analysis',
  'POs and COs attainment (after publishing university results with indirect)',
];

// The syllabus printed in front of the course plan. Saved with `progress`, filled on the web, in the app or from Word.
const syl = {
  ltpc: text('syllabus_ltpc', 'L T P C (e.g. 3 0 0 3)'),
  objectives: list('syllabus_objectives', 'Course objectives', { minItems: 5, placeholder: 'To understand ...' }),
  units: table('syllabus_units', 'Units', [
    col('unit', 'Unit (e.g. UNIT I)'), col('title', 'Unit title'), col('periods', 'Periods', 'number'), col('content', 'Topics', 'textarea'),
  ]),
  tools: area('syllabus_tools', 'Tools'),
  experiments: list('syllabus_experiments', 'List of experiments'),
  total: text('syllabus_total', 'Total periods', { type: 'number' }),
  outcomes: list('syllabus_outcomes', 'Course outcomes (one per line)', { minItems: 5 }),
  textbooks: list('syllabus_textbooks', 'Text books', { placeholder: 'Author, "Title", Publisher, Year' }),
  references: list('syllabus_references', 'References', { placeholder: 'Author, "Title", Publisher, Year' }),
};
const THEORY_SYLLABUS = [syl.ltpc, syl.objectives, syl.units, syl.total, syl.outcomes, syl.textbooks, syl.references];
const THEORY_LAB_SYLLABUS = [syl.ltpc, syl.objectives, syl.units, syl.tools, syl.experiments, syl.total, syl.outcomes, syl.textbooks, syl.references];
const LAB_SYLLABUS = [syl.ltpc, syl.objectives, syl.tools, syl.experiments, syl.total, syl.outcomes, syl.references];

export const TEMPLATES = {
  // Laboratory subjects. The experiment plan is the list of lessons, so it goes to the HOD and is ticked off as taught.
  lab: {
    key: 'lab', title: 'Course Plan (Lab)', leafTitle: 'Course File Leaf (Lab)', format: 'NAC/TLP-08a', revision: '06',
    codeLabel: 'Course Code / Laboratory Code', nameLabel: 'Laboratory Name',
    details: [
      text('course_code', 'Course code (as in the course file, e.g. AD408)'),
      list('objectives', 'Instructional objectives', { minItems: 5, placeholder: 'To develop ...' }),
      text('prerequisites', 'Pre-requisites'),
      outcomes('Course outcomes - at the end of the course, the student should be able to'),
      mapping('CO-PO, PSO correlation matrix (3 - Strong, 2 - Moderate, 1 - Low)'),
      elearning,
      { ...batches, label: 'No. of students / batch' },
      text('lab_location', 'Lab location'),
      { ...evaluation('evaluation_direct', 'Method of evaluation - CO assessment direct', [
        'Int 1,2 / Mod 1,2', 'Unit / CAT', 'Case study', 'Assignment', 'Seminar', 'Quiz', 'GD', 'RP', 'Project / Lab', 'University (external)',
      ]), unnumbered: true },
      { ...evaluation('evaluation_indirect', 'CO assessment indirect', ['Course exit survey']), unnumbered: true },
      attainment('attainment', 'CO attainment analysis', [
        ['Weightage', 'Model exam 25%, Lab experiments 75%'],
        ['Internal exam threshold', 'Class average less than 75%: threshold is 50%. Class average 75% and above: threshold is 75%'],
        ['University exam threshold', 'Class average less than 70%: threshold is 50%. Class average 70% and above: threshold is 70%'],
        ...LEVELS, ...CALCULATIONS,
      ]),
    ],
    syllabus: LAB_SYLLABUS,
    lessons: lessons('Experiment plan', { experiment: true, showReference: false, deliveryHelp: '' }),
    progress: [
      { ...evaluation('cyclic_order', 'Experiments in cyclic order', ['Cyclic order'], { options: ['Yes', 'No'] }), unnumbered: true },
      { ...beyondSyllabus, columns: beyondSyllabus.columns.filter((c) => c.key !== 'source') },
      table('internal_tests', 'Model practical test', [
        col('date', 'Tentative date', 'date'), col('portion', 'Portion'), col('total', 'Total', 'number'),
        col('appeared', 'Appear', 'number'), col('passed', 'Pass', 'number'), col('pass', '%', 'number'),
      ]),
      { ...contents(LAB_FILE_CONTENTS), twoColumns: true },
    ],
    signatures: ['Staff In Charge', 'Head of the Department', 'Vice-Principal', 'Principal'],
    leafSignatures: ['Staff In Charge', 'Head of the Department', 'Principal'],
  },
  theory: {
    key: 'theory', title: 'Course Plan (Theory)', leafTitle: 'Course File Leaf (Theory)', format: 'NAC/TLP-08a', revision: '06',
    details: [
      courseCode, choice,
      list('objectives', 'Objectives - the student should be made to', { minItems: 5, placeholder: 'To understand ...' }),
      text('prerequisites', 'Pre-requisites'),
      text('guidelines', "Guidelines (paper's nature), e.g. Theory cum problematical"),
      outcomes('Course outcomes - at the end of this course, the students will be able to'),
      mapping('CO - PO, PSO mapping'),
      books, elearning, direct(false), indirect,
      attainment('attainment', 'CO attainment analysis', THEORY_ATTAINMENT),
    ],
    syllabus: THEORY_SYLLABUS,
    lessons: lessons('Lesson plan'),
    progress: [
      beyondSyllabus, schedule, unitTests('CAT / slip test'), internalTests('Internal / model test'),
      activities('Activity based learning'), tutorials, contents(THEORY_CONTENTS),
    ],
    signatures: ['Staff In Charge', 'Head of the Department', 'Vice-Principal', 'Principal'],
  },
  theorylab: {
    key: 'theorylab', title: 'Course Plan (Theory Course with Lab)', leafTitle: 'Course File Leaf (Theory Course with Lab)', format: 'NAC/TLP-07a', revision: '06',
    details: [
      courseCode, choice,
      list('objectives', 'Objectives - the student should be made to', { placeholder: 'To impart ...' }),
      text('prerequisites', 'Pre-requisites'),
      text('guidelines', "Guidelines (paper's nature)"),
      outcomes('Course outcomes - at the end of this course, the students will be able to'),
      mapping('CO - PO, PSO mapping'),
      books, elearning, batches, text('lab_location', 'Lab location'), direct(true), indirect,
      attainment('attainment', 'CO attainment analysis', [
        ...THEORY_ATTAINMENT.slice(0, 3),
        ['Practical weightage', 'Model exam 25%, Lab experiments 75%'],
        ['Practical internal threshold', 'Class average below 75%: threshold 50%. Class average 75% and above: threshold 75%'],
        ['Practical university threshold', 'Class average below 70%: threshold 50%. Class average 70% and above: threshold 70%'],
        ...LEVELS, ...CALCULATIONS,
      ]),
    ],
    syllabus: THEORY_LAB_SYLLABUS,
    lessons: lessons('Lesson plan'),
    progress: [
      table('experiments', 'Experiment plan', [
        col('date', 'Tentative date', 'date'), col('topic', 'Topic', 'textarea'), col('co', 'Course outcome'), col('btl', 'BTL'),
        col('periods', 'Cumulative periods', 'number'), col('cyclic', 'Cyclic order (Yes/No)'),
      ], { required: false }),
      table('experiment_batches', 'Lab batches and venue', [
        col('register_numbers', 'Student register numbers'), col('total', 'Total no. of students', 'number'), col('batch', 'Batch number'), col('venue', 'Venue'),
      ], { required: false }),
      beyondSyllabus, schedule, unitTests('Unit test / CAT test'), internalTests('Internal / model test (theory & lab)'),
      activities('Innovative teaching methodology / activity based learning'), tutorials, contents(LAB_CONTENTS),
    ],
    signatures: ['Staff In Charge', 'Head of the Department', 'Principal'],
  },
  project: {
    key: 'project', title: 'Action Plan (Project)', leafTitle: 'Project File Leaf', format: 'NAC/TLP-09.2', revision: '04',
    codeLabel: 'Course Code / Subject Code / Choice',
    // the project format has its own numbers on the header: one set for the file leaf, one for the action plan
    formats: {
      leaf: { number: 'NAC/TLP-09', revision: '05', date: '10-03-2026', pages: '01' },
      plan: { number: 'NAC/TLP-09.2', revision: '04', date: '10-03-2026', pages: '05' },
    },
    details: [
      courseCode, choice,
      list('objectives', 'Instructional objectives - the student should be made to', { minItems: 5 }),
      list('prerequisites', 'Pre-requisites'),
      list('guidelines', 'Guidelines (for base paper selections)'),
      outcomes('Course outcomes - at the end of this course, the students will be able to'),
      mapping('PO - CO correlation matrix (3 - Strong, 2 - Moderate, 1 - Low)'),
      { ...batches, label: 'No. of students / batch' },
      text('internal_count', 'No. of students - internal', { type: 'number', unnumbered: true }),
      text('external_count', 'No. of students - external', { type: 'number', unnumbered: true }),
      text('lab_location', 'Project - lab location'),
      area('assessment', 'Project assessment', { default: 'As per University for Internal and External Examination.' }),
      table('assessment_marks', 'Assessment marks', [
        col('review1', 'Review I'), col('review2', 'Review II'), col('review3', 'Review III'),
        col('report_internal', 'Project report - Internal'), col('report_external', 'Project report - External'),
        col('viva_internal', 'Viva-voce - Internal'), col('viva_external', 'Viva-voce - External'), col('supervisor', 'Viva-voce - Supervisor'),
      ], {
        unnumbered: true,
        defaults: [{ review1: '10', review2: '15', review3: '15', report_internal: '10', report_external: '10', viva_internal: '10', viva_external: '20', supervisor: '10' }],
      }),
      evaluation('evaluation_direct', 'Method of evaluation - CO assessment direct (attach reports)', [
        '0th review', '1st review', '2nd review', '3rd review', 'Thesis submission', 'Viva voce', 'University exam (external)',
      ], { default: { '0th review': 'Yes', '1st review': 'No', '2nd review': 'No', '3rd review': 'No', 'Thesis submission': 'Yes', 'Viva voce': 'Yes', 'University exam (external)': 'Yes' } }),
      { ...indirect, label: 'CO assessment indirect', unnumbered: true, default: { 'Course exit survey': 'Yes' } },
      attainment('attainment', 'Attainment levels & calculation', [
        ['Target competence threshold (50%)', 'Internal: 50 marks and above. Others: 50% marks. University: equivalent to B / E or higher'],
        ...LEVELS,
        ['Direct attainment of COs', '0.8 x CO attainment (University) + 0.2 x CO attainment (Internal overall)'],
        ['Overall attainment of CO', '0.8 x CO attainment (Direct) + 0.2 x CO attainment (In-direct)'],
        ...CALCULATIONS.slice(2),
      ]),
    ],
    lessons: lessons('Action plan project', {
      groupLabel: 'Month', topicLabel: 'Action plan (project periods)', showBtl: false, showReference: false,
      deliveryOptions: ['BB', 'VD', 'GD', 'RP', 'SEM', 'DM', 'WS', 'PJ', 'CG', 'NA'],
      deliveryHelp: 'BB - Blackboard, VD - Videos, GD - Group discussion, RP - Role play, SEM - Seminar, DM - Demo/Lab, WS - Web search, PJ - Project, CG - GAP, NA - Others',
    }),
    progress: [
      table('reviewers', 'Reviewer details', [
        col('name', 'Staff name'), col('designation', 'Designation'), col('department', 'Dept.'), col('expertise', 'Area of expertise'), col('experience', 'Years of experience', 'number'),
      ], { required: false }),
      table('reviews', 'Project review report', [
        col('date', 'Review date', 'date'), col('particulars', 'Review particulars', 'text', { suggestions: ['Zeroth review', 'First review', 'Second review', 'Third review'] }),
        col('total', 'Total batch', 'number'), col('attended', 'Attended batch', 'number'), col('absent', 'Absent batch', 'number'), col('progress', 'Progress in %', 'number'),
      ], { required: false }),
      { ...contents(PROJECT_CONTENTS), twoColumns: true },
    ],
    signatures: ['Staff In Charge', 'Head of the Department', 'Principal'],
  },
};

// ---------------------------------------------------------------------------------------------
// Cleaning and checking what the browser sends

const MAX_ROWS = 150;
const clip = (value, length = 1000) => (value === null || value === undefined ? '' : String(value).slice(0, length).trim());
const asArray = (value) => (Array.isArray(value) ? value.slice(0, MAX_ROWS) : []);
const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

const cleanRows = (field, value) => asArray(value)
  .map((row) => Object.fromEntries(field.columns.map((c) => [c.key, clip(asObject(row)[c.key], c.type === 'textarea' ? 4000 : 1000)])))
  .filter((row) => Object.values(row).some(Boolean));

/** Keeps only what the template knows about, in the shape it expects. */
export function cleanField(field, value, data = {}) {
  switch (field.kind) {
    case 'list': return asArray(value).map((item) => clip(item)).filter(Boolean);
    case 'table': return cleanRows(field, value);
    case 'matrix': {
      const rows = (data[field.rowsFrom] || []).length;
      return Array.from({ length: rows }, (_, i) => Object.fromEntries(field.columns.map((c) => {
        const cell = clip(asObject(asArray(value)[i])[c], 1);
        return [c, ['1', '2', '3', '-'].includes(cell) ? cell : ''];
      })));
    }
    case 'choices': return Object.fromEntries(field.items.map((item) => {
      const answer = asObject(value)[item];
      return [item, field.options.includes(answer) ? answer : ''];
    }));
    case 'checklist': return field.items.filter((item) => asArray(value).includes(item));
    default: return clip(value, 4000);
  }
}

export function cleanDetails(template, input) {
  const data = {};
  for (const field of template.details) data[field.key] = cleanField(field, asObject(input)[field.key], data);
  return data;
}
