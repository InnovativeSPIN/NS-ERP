// Modules that wait for another system: marks from MarkHub, and fees later
import { Title } from './shared';
import SemesterResults from './SemesterResults';

// Switch to true when MarkHub marks are flowing into student_marks; the semester page then shows the real analysis.
export const RESULTS_LIVE = false;

export const Soon = ({ what, text = 'This will be filled in later.' }: { what: string; text?: string }) => (
  <section className="rounded-xl border border-dashed bg-white p-10 text-center shadow-sm">
    <p className="text-lg font-bold text-[#511414]">{what}: coming soon</p>
    <p className="mt-2 text-sm text-gray-500">{text}</p>
  </section>
);

const PAGES = {
  ia: {
    title: 'IA1 / IA2 Result Analysis',
    text: 'Each student’s internal marks with percentage, filtered by department, year, section and gender, will appear here after MarkHub is connected.',
  },
  semester: {
    title: 'End-Semester Result Analysis',
    text: 'Semester results, department analysis and arrears, with the same filters, will appear here after MarkHub is connected.',
  },
  fees: { title: 'Fees Pending', text: 'The department-wise fee view is not part of this release.' },
};

export default function ComingSoon({ page }: { page: keyof typeof PAGES }) {
  if (page === 'semester' && RESULTS_LIVE) return <SemesterResults />;
  const { title, text } = PAGES[page];
  return (
    <div className="space-y-5">
      <Title title={title} />
      <Soon what={title} text={text} />
    </div>
  );
}
