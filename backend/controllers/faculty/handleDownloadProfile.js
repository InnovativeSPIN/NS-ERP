// Downloads the signed-in staff member's whole profile as a Word résumé, built from the database
// (so it is never older than what they saved).
import {
    Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, WidthType, AlignmentType,
    BorderStyle, ShadingType,
} from 'docx';
import { models } from '../../models/index.js';
import { headerParagraph } from '../../utils/collegeHeader.js';
import { loadSubjectsHandled } from './faculty.controller.js';

const INK = '511414'; // the college maroon
const GREY = '555555';
const day = (value) => {
    if (!value) return '';
    const text = String(value);
    const date = /^\d{4}-\d{2}-\d{2}/.test(text) ? new Date(`${text.slice(0, 10)}T00:00:00`) : new Date(value);
    return Number.isNaN(date.getTime()) ? text : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const range = (from, to) => [day(from), to ? day(to) : ''].filter(Boolean).join(' to ');

const run = (text, options = {}) => new TextRun({ text: String(text ?? ''), font: 'Calibri', size: 21, ...options });
const line = (children, options = {}) => new Paragraph({ spacing: { after: 60 }, ...options, children: Array.isArray(children) ? children : [run(children)] });
const section = (title) => new Paragraph({
    spacing: { before: 280, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: INK, space: 2 } },
    children: [run(title.toUpperCase(), { bold: true, size: 24, color: INK })],
});
const cell = (text, options = {}) => new TableCell({
    width: options.width ? { size: options.width, type: WidthType.PERCENTAGE } : undefined,
    shading: options.head ? { type: ShadingType.CLEAR, fill: 'F3E9E9' } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ children: [run(text || '-', { bold: options.head, size: 19 })] })],
});
const table = (head, rows, widths) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
        new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { head: true, width: widths?.[i] })) }),
        ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, { width: widths?.[i] })) })),
    ],
});
const none = (text) => line([run(text, { italics: true, color: GREY })]);
const pair = (label, value) => value ? line([run(`${label}: `, { bold: true }), run(value)]) : null;

export const handleDownloadProfile = async (req, res) => {
    try {
        const facultyId = req.user?.faculty_id;
        if (!facultyId) return res.status(400).json({ success: false, message: 'No staff profile found for this login' });

        const { Faculty, Department, FacultyEduQualification, FacultyExperience, FacultyIndustryExperience, FacultyPhd, FacultyResearch, FacultyEvents } = models;
        const where = { where: { faculty_id: facultyId } };
        const [person, education, experience, industry, phd, research, events, subjects] = await Promise.all([
            Faculty.findByPk(facultyId, { include: [{ model: Department, as: 'department', attributes: ['full_name', 'short_name'] }] }),
            FacultyEduQualification.findAll(where),
            FacultyExperience.findAll({ ...where, order: [['from_date', 'DESC']] }),
            FacultyIndustryExperience.findAll({ ...where, order: [['from_date', 'DESC']] }),
            FacultyPhd.findAll(where),
            FacultyResearch.findAll({ ...where, order: [['publication_date', 'DESC']] }),
            FacultyEvents.findAll({ ...where, order: [['event_date', 'DESC']] }),
            loadSubjectsHandled(facultyId),
        ]);
        if (!person) return res.status(404).json({ success: false, message: 'Staff profile not found' });
        const p = person.get({ plain: true });
        const rows = (list) => list.map((r) => r.get({ plain: true }));
        const memberships = rows(education).filter((r) => r.society_name);
        const degrees = rows(education).filter((r) => !r.society_name);
        const department = p.department?.full_name || p.department?.short_name || '';

        const contact = [p.email, p.phone_number, p.linkedin_url].filter(Boolean).join('   |   ');
        const children = [
            headerParagraph(),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [run(p.Name || '', { bold: true, size: 40, color: INK })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [run([p.designation, department].filter(Boolean).join(', '), { size: 23, color: GREY })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [run(contact, { size: 19, color: GREY })] }),

            section('Personal details'),
            ...[
                pair('Employee ID', p.faculty_college_code), pair('AICTE ID', p.AICTE_ID), pair('Anna University ID', p.Anna_University_ID),
                pair('Date of birth', day(p.date_of_birth)), pair('Date of joining', day(p.date_of_joining)),
                pair('Qualification', p.educational_qualification), pair('Address', p.curr_address),
            ].filter(Boolean),

            section('Educational qualifications'),
            degrees.length ? table(['Degree', 'Branch', 'College / University', 'Year', 'Percentage'],
                degrees.map((d) => [d.degree, d.branch, [d.college, d.university].filter(Boolean).join(', '), d.year, d.percentage]), [18, 20, 34, 12, 16]) : none('Not entered'),
        ];

        const phdRows = rows(phd);
        children.push(section('PhD'));
        if (phdRows.length) {
            phdRows.forEach((r) => children.push(...[pair('Status', r.status), pair('Thesis title', r.thesis_title), pair('Register no.', r.register_no), pair('Guide', r.guide_name), pair('ORCID', r.orcid_id)].filter(Boolean), line('')));
        } else children.push(none(p.phd_status && p.phd_status !== 'No' ? `Status: ${p.phd_status}` : 'Not entered'));

        children.push(section('Teaching experience'));
        children.push(rows(experience).length ? table(['Designation', 'Institution', 'Department', 'Period'],
            rows(experience).map((r) => [r.designation, [r.institution_name, r.university].filter(Boolean).join(', '), r.department, r.is_current ? `${day(r.from_date)} to date` : (r.period || range(r.from_date, r.to_date))]), [24, 36, 18, 22]) : none('Not entered'));

        children.push(section('Industry experience'));
        children.push(rows(industry).length ? table(['Job title', 'Company', 'Location', 'Period'],
            rows(industry).map((r) => [r.job_title, r.company, r.location, r.is_current ? `${day(r.from_date)} to date` : (r.period || range(r.from_date, r.to_date))]), [26, 34, 18, 22]) : none('Not entered'));

        children.push(section('Subjects handled and results'));
        children.push(subjects.length ? table(['Subject', 'Class', 'Semester', 'Year', 'Type', 'Result'],
            subjects.map((s) => [s.subject, s.program, s.semester, s.academicYear || 'Current', s.category, s.result]), [30, 18, 10, 14, 8, 20]) : none('None yet'));

        children.push(section('Research publications'));
        const papers = rows(research);
        if (papers.length) {
            for (const category of ['Journal', 'Conference', 'Patent', 'Book Chapter']) {
                const list = papers.filter((r) => r.category === category);
                if (!list.length) continue;
                children.push(line([run(`${category} (${list.length})`, { bold: true, color: INK })], { spacing: { before: 100, after: 60 } }));
                list.forEach((r, i) => {
                    const detail = [
                        r.author_names, r.publisher_organizer, range(r.publication_date, r.end_date), r.type, r.status,
                        r.issn_isbn && `ISSN/ISBN ${r.issn_isbn}`, r.indexed_in && `Indexed in ${r.indexed_in}`, r.impact_factor && `Impact factor ${r.impact_factor}`,
                    ].filter(Boolean).join(' | ');
                    children.push(new Paragraph({
                        spacing: { after: 70 },
                        children: [run(`${i + 1}. ${r.title}`, { bold: true }), run(detail ? `  ${detail}` : '', { color: GREY, size: 19 })],
                    }));
                });
            }
        } else children.push(none('Not entered'));

        children.push(section('FDP, workshops, seminars and resource person'));
        const eventRows = rows(events);
        children.push(eventRows.length ? table(['Programme', 'Category', 'Organizer', 'Date'],
            eventRows.map((r) => [r.event_name, r.category, r.organizer, range(r.event_date, r.end_date)]), [38, 16, 26, 20]) : none('Not entered'));

        if (memberships.length) {
            children.push(section('Professional memberships'));
            children.push(table(['Society', 'Status'], memberships.map((m) => [m.society_name, m.status]), [70, 30]));
        }

        const doc = new Document({
            creator: 'NS-ERP',
            title: `${p.Name} - Resume`,
            sections: [{
                properties: { page: { margin: { top: 720, bottom: 720, left: 850, right: 850 } } },
                children,
            }],
        });
        const buffer = await Packer.toBuffer(doc);
        const fileName = `${String(p.Name || 'Faculty').replace(/[^a-zA-Z0-9]+/g, '_')}_Resume.docx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.send(buffer);
    } catch (error) {
        console.error('[DOWNLOAD PROFILE]', error);
        res.status(500).json({ success: false, message: 'Failed to generate document' });
    }
};
