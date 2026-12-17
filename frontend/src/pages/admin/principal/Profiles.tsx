import { HEADER_URL } from '@/utils/collegeHeader';
// One student's and one faculty member's profile
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { downloadTablePdf } from '@/utils/pdfReport';
import { normalizeImageUrl } from '@/utils/imageUrl';
import { DataTable, Faculty, Loading, Panel, Student, button, shownDate, useData } from './shared';
import { Soon } from './ComingSoon';

type Pairs = [string, unknown][];

const label = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Turns a stored object or list into "label: value" lines. */
const flatten = (value: unknown, prefix = ''): Pairs => {
  let v = value;
  if (typeof v === 'string' && /^\s*[[{]/.test(v)) { try { v = JSON.parse(v); } catch { /* plain text */ } }
  if (v === null || v === undefined || v === '') return [];
  if (typeof v !== 'object') return [[prefix || 'Value', v]];
  return Object.entries(v as object).flatMap(([k, inner]) => flatten(inner, [prefix, Array.isArray(v) ? `${Number(k) + 1}` : label(k)].filter(Boolean).join(' – ')));
};

const day = (value?: string | null) => (value ? shownDate(String(value).slice(0, 10)) : null);

const Fields = ({ title, rows }: { title: string; rows: Pairs }) => (
  <Panel title={title}>
    {!rows.length ? <p className="text-sm text-gray-500">Nothing is recorded yet.</p> : (
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4 border-b py-1.5">
            <dt className="text-gray-500">{name}</dt>
            <dd className="break-all text-right font-medium">{value === null || value === undefined || value === '' ? '-' : String(value)}</dd>
          </div>
        ))}
      </dl>
    )}
  </Panel>
);

const Header = ({ photo, name, code, line, extra, onPdf }: { photo?: string | null; name: string; code: string; line: string; extra: string; onPdf: () => void }) => {
  const navigate = useNavigate();
  const [broken, setBroken] = useState(false);
  const src = photo ? normalizeImageUrl(photo) : null;
  return (
    <>
    <img src={HEADER_URL} alt="" className="mx-auto hidden w-full max-w-3xl print:block" />
    <section className="flex flex-wrap items-center gap-4 rounded-xl border bg-white p-4 shadow-sm">
      {src && !broken
        ? <img src={src} alt="" onError={() => setBroken(true)} className="h-20 w-20 rounded-full object-cover" />
        : <div aria-hidden className="flex h-20 w-20 items-center justify-center rounded-full bg-rose-100 text-2xl font-bold text-[#511414]">{name.replace(/^(Dr|Mrs|Mr|Ms)\.?\s*/i, '').charAt(0)}</div>}
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold">{name} <span className="font-normal text-gray-500">| {code}</span></h1>
        <p className="text-sm text-gray-600">{line}</p>
        <p className="text-sm text-gray-500">{extra}</p>
      </div>
      <div className="flex gap-2 print:hidden">
        <button className={button} onClick={() => navigate(-1)}>Back</button>
        <button className={button} onClick={() => window.print()}>Print profile</button>
        <button className={button} onClick={onPdf}>Download PDF</button>
      </div>
    </section>
    </>
  );
};

type StudentDetail = Student & {
  photo?: string; admissionDate?: string; admissionType?: string; emisNo?: string;
  bio: Record<string, any>;
  attendance: { code: string; subject: string; semester: number; total: number; present: string; absent: string; od: string; medical: string }[];
};

const TABS = ['Personal', 'Parent', 'Admission', 'Academic', 'Attendance', 'Internal Assessment', 'Semester Results', 'Arrear'];

export function StudentProfilePage() {
  const { id } = useParams();
  const [s] = useData<StudentDetail>(`/principal/students/${id}`);
  const [tab, setTab] = useState('Personal');
  if (!s) return <Loading />;
  const bio = s.bio || {};
  const personal: Pairs = [
    ['Date of birth', day(bio.dateOfBirth)], ['Gender', s.gender], ['Email', s.email], ['Mobile', s.phone], ['Alternate mobile', bio.alternatePhone],
    ['Blood group', bio.bloodGroup], ['Nationality', bio.nationality], ['Religion', bio.religion], ['Community', bio.category],
    ['Mother tongue', bio.motherTongue], ['Residence', bio.residenceType], ['Student status', s.status],
    ...flatten(bio.address, 'Address'), ...flatten(bio.permanentAddress, 'Permanent address'),
  ];
  const admission: Pairs = [
    ['Register No.', s.regNo], ['Roll No.', s.rollNo], ['Admission No.', s.admissionNo], ['EMIS No.', s.emisNo],
    ['Admission date', day(s.admissionDate)], ['Admission type', s.admissionType], ['Batch', s.batch],
  ];
  const programme = `${s.programme} ${s.branch || s.department}`;
  const pdf = () => downloadTablePdf(`${s.name} (${s.regNo})`, `student-${s.regNo}.pdf`, [
    { heading: 'Personal', head: ['Field', 'Details'], rows: personal.map(([k, v]) => [k, String(v ?? '-')]) },
    { heading: 'Admission', head: ['Field', 'Details'], rows: admission.map(([k, v]) => [k, String(v ?? '-')]) },
  ]);

  return (
    <div className="space-y-4">
      <Header
        photo={s.photo} name={s.name} code={`Register No: ${s.regNo}`} onPdf={pdf}
        line={`${programme} • ${s.year} Year${s.section !== '-' ? ` – ${s.section} Section` : ''} • ${s.status}`}
        extra={`Admission batch: ${s.batch}${s.department === 'S&H' ? ' | First year, under Science and Humanities' : ''}`}
      />
      <div className="flex flex-wrap gap-1 print:hidden" role="tablist">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={tab === t ? 'rounded-md bg-[#511414] px-3 py-2 text-sm text-white' : 'rounded-md border bg-white px-3 py-2 text-sm'}>{t}</button>)}
      </div>
      {tab === 'Personal' && <Fields title="Personal information" rows={personal} />}
      {tab === 'Parent' && <Fields title="Parent and guardian" rows={flatten(bio.parentinfo)} />}
      {tab === 'Admission' && <Fields title="Admission" rows={admission} />}
      {tab === 'Academic' && (
        <>
          <Fields title="Current study" rows={[['Programme', programme], ['Department', s.department], ['Year', s.year], ['Semester', s.semester], ['Section', s.section]]} />
          <Fields title="Previous education" rows={flatten(bio.previousEducation)} />
          <Fields title="Scholarship" rows={flatten(bio.scholarshipDetails)} />
        </>
      )}
      {tab === 'Attendance' && (
        <Panel title="Attendance – hours by subject">
          <DataTable name={`Attendance ${s.regNo}`} rows={s.attendance} empty="No attendance is recorded." columns={[['semester', 'Semester'], ['code', 'Code'], ['subject', 'Subject'], ['total', 'Hours marked'], ['present', 'Present'], ['absent', 'Absent'], ['od', 'OD'], ['medical', 'Medical leave']]} />
        </Panel>
      )}
      {['Internal Assessment', 'Semester Results', 'Arrear'].includes(tab) && <Soon what={tab} />}
    </div>
  );
}

type FacultyDetail = Faculty & {
  phd?: string; dateOfBirth?: string; dateOfJoining?: string; bloodGroup?: string; permanentAddress?: string; currentAddress?: string;
  aicte?: string; annaUniversity?: string; photo?: string;
  subjects: { code: string; subject: string; className: string; semester: number; academicYear: string; status: string }[];
};

export function FacultyProfilePage() {
  const { id } = useParams();
  const [f] = useData<FacultyDetail>(`/principal/faculty/${id}`);
  if (!f) return <Loading />;
  const work: Pairs = [
    ['Staff code', f.code], ['Department', f.department], ['Designation', f.designation], ['Type', f.type], ['Status', f.status],
    ['Qualification', f.qualification], ['PhD', f.phd], ['Date of joining', day(f.dateOfJoining)], ['AICTE ID', f.aicte], ['Anna University ID', f.annaUniversity],
  ];
  const personal: Pairs = [
    ['Gender', f.gender], ['Date of birth', day(f.dateOfBirth)], ['Blood group', f.bloodGroup], ['Mobile', f.phone], ['Email', f.email],
    ['Current address', f.currentAddress], ['Permanent address', f.permanentAddress],
  ];
  const pdf = () => downloadTablePdf(f.name, `faculty-${f.code || f.id}.pdf`, [
    { heading: 'Work', head: ['Field', 'Details'], rows: work.map(([k, v]) => [k, String(v ?? '-')]) },
    { heading: 'Personal', head: ['Field', 'Details'], rows: personal.map(([k, v]) => [k, String(v ?? '-')]) },
  ]);
  return (
    <div className="space-y-4">
      <Header photo={f.photo} name={f.name} code={f.code || '-'} line={`${f.designation || f.type} • ${f.department || '-'} • ${f.status}`} extra={f.qualification || ''} onPdf={pdf} />
      <Fields title="Work" rows={work} />
      <Fields title="Personal information" rows={personal} />
      <Panel title="Subjects allocated">
        <DataTable name={`Subjects ${f.code || f.id}`} rows={f.subjects} empty="No subjects are allocated." columns={[['academicYear', 'Academic year'], ['semester', 'Semester'], ['className', 'Class'], ['code', 'Code'], ['subject', 'Subject'], ['status', 'Status']]} />
      </Panel>
    </div>
  );
}
