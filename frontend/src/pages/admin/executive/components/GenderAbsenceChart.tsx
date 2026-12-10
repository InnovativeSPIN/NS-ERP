import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Users } from "lucide-react";

type Counts = { strength: number; marked: number; absent: number };
export type GenderCounts = { male: Counts; female: Counts; other: Counts };

// Two fixed colours, checked for colour-blind readers: boys are always blue, girls always orange
const BOYS = "#2a78d6";
const GIRLS = "#eb6834";
const COLLEGE = "ALL";

export type LeavePerson = { facultyId: number; name: string; gender: keyof GenderCounts; reason: string };

// The same graph serves students and faculty; only the wording differs
const WORDS = {
  students: {
    heading: "Boys and girls on leave", male: "Boys", female: "Girls", people: "students", marked: "marked", select: "Leave chart: department or whole college",
    empty: "No attendance is marked for this day yet.",
    rule: '"On leave" means the student attended less than half of the hours marked that day, the same rule as Daily Absent.',
  },
  faculty: {
    heading: "Faculty on leave: men and women", male: "Men", female: "Women", people: "faculty", marked: "recorded", select: "Faculty leave chart: department or whole college",
    empty: "No faculty attendance or approved leave is recorded for this day yet.",
    rule: '"On leave" means marked Absent or On-Leave, or holding an approved leave request for the day. On duty is not counted.',
  },
};

interface Props {
  date: string;
  audience?: keyof typeof WORDS;
  college?: GenderCounts;
  departments: { departmentId: number; shortName: string; fullName: string; gender: GenderCounts; onLeave?: LeavePerson[] }[];
  classes?: { classId: number; departmentId: number; className: string; strength: number; gender: GenderCounts }[];
}

const Tile = ({ label, colour, counts, marked }: { label: string; colour: string; counts?: Counts; marked: string }) => (
  <div className="p-3 rounded-xl border bg-muted/20">
    <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: colour }} /> {label}
    </p>
    <p className="text-xl font-bold mt-1">{counts?.absent ?? 0}</p>
    <p className="text-[10px] text-muted-foreground">
      of {counts?.marked ?? 0} {marked} ({counts?.strength ?? 0} in total)
    </p>
  </div>
);

const headCount = (g: GenderCounts) => g.male.strength + g.female.strength + g.other.strength;

/** How many men and women are on leave (absent) on the chosen day: whole college or one department. */
export function GenderAbsenceChart({ date, audience = "students", college, departments, classes }: Props) {
  const words = WORDS[audience];
  const [selected, setSelected] = useState(COLLEGE);
  const [asTable, setAsTable] = useState(false);

  const withPeople = departments.filter((d) => headCount(d.gender) > 0);
  const department = withPeople.find((d) => String(d.departmentId) === selected);
  const totals = department ? department.gender : college;

  // Whole college compares departments; one department compares its classes (faculty have none)
  const rows = (department && classes
    ? classes.filter((c) => c.departmentId === department.departmentId && c.strength > 0).map((c) => ({ name: c.className, gender: c.gender }))
    : (department ? [department] : withPeople).map((d) => ({ name: d.shortName, gender: d.gender }))
  ).map(({ name, gender }) => ({
    name,
    male: gender.male.absent,
    female: gender.female.absent,
    maleCounts: gender.male,
    femaleCounts: gender.female,
  }));

  const notMarked = totals
    ? (["male", "female", "other"] as const).reduce((sum, g) => sum + totals[g].strength - totals[g].marked, 0)
    : 0;
  const title = department ? department.fullName : "Whole college";

  return (
    <div className="border rounded-lg p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-primary" /> {words.heading}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">{title}, {date.split("-").reverse().join("-")}</p>
        </div>
        <div className="flex gap-2">
          <select
            aria-label={words.select}
            value={department ? selected : COLLEGE}
            onChange={(e) => setSelected(e.target.value)}
            className="h-8 rounded border border-border bg-card px-2 text-xs"
          >
            <option value={COLLEGE}>Whole college</option>
            {withPeople.map((d) => <option key={d.departmentId} value={d.departmentId}>{d.shortName}</option>)}
          </select>
          <button type="button" onClick={() => setAsTable((v) => !v)} className="h-8 rounded border border-border bg-card px-2.5 text-xs font-semibold">
            {asTable ? "Show graph" : "Show table"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Tile label={`${words.male} on leave`} colour={BOYS} counts={totals?.male} marked={words.marked} />
        <Tile label={`${words.female} on leave`} colour={GIRLS} counts={totals?.female} marked={words.marked} />
        <div className="p-3 rounded-xl border bg-muted/20 col-span-2 sm:col-span-1">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase">Total on leave</p>
          <p className="text-xl font-bold mt-1">{totals ? totals.male.absent + totals.female.absent + totals.other.absent : 0}</p>
          <p className="text-[10px] text-muted-foreground">{notMarked} {words.people} not {words.marked} yet</p>
        </div>
      </div>

      {!totals || totals.male.marked + totals.female.marked + totals.other.marked === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-8">{words.empty}</p>
      ) : asTable ? (
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className="text-left p-2 font-semibold">{department && classes ? "Class" : "Department"}</th>
                <th className="text-center p-2 font-semibold">{words.male} on leave / {words.marked}</th>
                <th className="text-center p-2 font-semibold">{words.female} on leave / {words.marked}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.name}>
                  <td className="p-2 font-semibold">{r.name}</td>
                  <td className="p-2 text-center">{r.maleCounts.absent} / {r.maleCounts.marked}</td>
                  <td className="p-2 text-center">{r.femaleCounts.absent} / {r.femaleCounts.marked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64" role="img" aria-label={`Graph: ${words.heading}, ${title}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 18, right: 8, left: -20, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} interval={0} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip
                cursor={{ fill: "rgba(0,0,0,0.04)" }}
                formatter={(value: number, name: string, item: any) =>
                  [`${value} of ${item.payload[`${item.dataKey}Counts`].marked} ${words.marked}`, name]}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span className="text-foreground">{v}</span>} />
              {([["male", BOYS], ["female", GIRLS]] as const).map(([key, colour]) => (
                <Bar key={key} dataKey={key} name={words[key]} fill={colour} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
                  <LabelList dataKey={key} position="top" fontSize={11} fill="#374151" />
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {department?.onLeave && department.onLeave.length > 0 && (
        <ul className="text-xs border rounded-lg divide-y">
          {department.onLeave.map((person) => (
            <li key={person.facultyId} className="flex justify-between gap-3 p-2">
              <span className="font-semibold">{person.name}</span>
              <span className="text-muted-foreground">{person.reason}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-muted-foreground">
        {words.rule}
        {totals && totals.other.strength > 0
          ? ` ${totals.other.strength} ${words.people} have no male or female gender recorded; ${totals.other.absent} of them on leave (counted in the total).`
          : ""}
      </p>
    </div>
  );
}
