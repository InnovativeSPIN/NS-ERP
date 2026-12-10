// End-semester result analysis in the Anna University table layout: department x year, first year,
// UG / PG / college totals. Shown in place of the "coming soon" panel once RESULTS_LIVE is switched on.
import { Loading, Title, useData } from './shared';

type Row = { programme: string; department: string; year: number; registered: number; received: number; passed: number };
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const pct = (passed: number, received: number) => (received ? Math.round((100 * passed) / received) : 0);
const sum = (rows: Row[]) => rows.reduce((t, r) => ({ registered: t.registered + r.registered, received: t.received + r.received, passed: t.passed + r.passed }), { registered: 0, received: 0, passed: 0 });
const label = (r: Row) => `${r.programme === 'B.Tech' ? 'B.Tech.,' : r.programme === 'M.E.' ? 'M.E.,' : 'B.E.,'} (${r.department})`;
const td = 'border border-gray-400 px-2 py-1 text-center';

const Total = ({ name, rows, over }: { name: string; rows: Row[]; over?: number }) => {
  const t = sum(rows);
  return (
    <tr className="bg-gray-50 font-bold">
      <td className={td} colSpan={2}>{name}</td><td className={td}>{t.registered}</td><td className={td}>{t.received}</td><td className={td}>{t.passed}</td>
      <td className={td} colSpan={2}>{(over ?? (t.received ? (100 * t.passed) / t.received : 0)).toFixed(over === undefined ? 2 : 0)}</td>
    </tr>
  );
};

function Block({ rows }: { rows: Row[] }) {
  const depts = [...new Set(rows.map((r) => label(r)))];
  return (
    <>
      {depts.map((name) => {
        const mine = rows.filter((r) => label(r) === name);
        const overall = sum(mine);
        return mine.map((r, i) => (
          <tr key={name + r.year}>
            {i === 0 && <td className={td} rowSpan={mine.length}>{name}</td>}
            <td className={td}>{ROMAN[r.year]}</td><td className={td}>{r.registered}</td><td className={td}>{r.received}</td><td className={td}>{r.passed}</td>
            <td className={`${td} font-bold`}>{pct(r.passed, r.received)}</td>
            {i === 0 && <td className={td} rowSpan={mine.length}>{(overall.received ? (100 * overall.passed) / overall.received : 0).toFixed(2)}</td>}
          </tr>
        ));
      })}
    </>
  );
}

export default function SemesterResults() {
  const [data] = useData<Row[]>('/principal/results');
  if (!data) return <Loading />;
  const ug = data.filter((r) => r.programme !== 'M.E.');
  const later = ug.filter((r) => r.year > 1), first = ug.filter((r) => r.year === 1), pg = data.filter((r) => r.programme === 'M.E.');
  return (
    <div className="space-y-5">
      <Title title="End-Semester Result Analysis" about="Pass counts by department and year, from the marks in MarkHub." />
      {!data.length ? <p className="text-sm text-gray-500">No results have been loaded yet.</p> : (
        <table className="w-full border-collapse bg-white text-sm shadow-sm">
          <thead><tr className="bg-gray-100">{['Department', 'Year', 'Registered', 'Result Received', 'Passed', 'Percentage', 'Percentage (Over all)'].map((h) => <th key={h} className={td}>{h}</th>)}</tr></thead>
          <tbody>
            <Block rows={later} />
            <Total name="Pass Percentage Without First Year" rows={later} over={pct(sum(later).passed, sum(later).received)} />
            <Block rows={first} />
            <Total name="UG Overall Pass Percentage" rows={ug} over={pct(sum(ug).passed, sum(ug).received)} />
            {pg.length > 0 && <><Block rows={pg} /><Total name="PG Overall Pass Percentage" rows={pg} /></>}
            <Total name="College Overall Pass Percentage" rows={data} />
          </tbody>
        </table>
      )}
    </div>
  );
}
