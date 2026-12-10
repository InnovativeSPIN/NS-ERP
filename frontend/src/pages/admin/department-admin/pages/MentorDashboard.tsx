import { MainLayout } from "@/pages/admin/department-admin/components/layout/MainLayout";
import { useMentor } from "@/pages/admin/department-admin/context";
import { useNavigate } from "react-router-dom";
import { ArrowRight, GraduationCap, Users } from "lucide-react";
import { NotificationBell } from "@/pages/admin/department-admin/components/notifications/NotificationBell";

type Year = "1st" | "2nd" | "3rd" | "Final";
const YEARS: Array<{ id: Year; label: string }> = [
  { id: "1st", label: "1st Year" },
  { id: "2nd", label: "2nd Year" },
  { id: "3rd", label: "3rd Year" },
  { id: "Final", label: "Final Year" },
];

export function MentorDashboard() {
  const { setSelectedYear, getStudentsByYear } = useMentor();
  const navigate = useNavigate();

  const open = (year: Year) => {
    setSelectedYear(year);
    navigate(`/admin/department-admin/mentor/${year.toLowerCase()}`);
  };
  const total = YEARS.reduce((n, y) => n + getStudentsByYear(y.id).length, 0);

  return (
    <MainLayout hideHeader={true}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="page-header font-serif">Mentor Dashboard</h1>
            <p className="text-muted-foreground mt-1">
              Guide your mentees through their academic journey · {total} mentee{total === 1 ? "" : "s"} assigned
            </p>
          </div>
          <div className="flex items-center gap-4">
            <NotificationBell />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {YEARS.map((year) => {
            const count = getStudentsByYear(year.id).length;
            return (
              <button
                key={year.id}
                type="button"
                onClick={() => open(year.id)}
                className="widget-card text-left p-6 hover:shadow-md hover:border-[#e6d5b8]/50 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e6d5b8]"
              >
                <div className="flex items-center justify-between">
                  <span className="w-11 h-11 rounded-lg bg-[#511414]/10 text-[#511414] flex items-center justify-center">
                    <GraduationCap size={22} />
                  </span>
                  <span className="flex items-center gap-1 text-sm text-muted-foreground">
                    <Users size={15} /> {count}
                  </span>
                </div>
                <h2 className="section-title mt-4">{year.label}</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  {count} Mentee{count === 1 ? "" : "s"}
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#e6d5b8]">
                  View Mentees <ArrowRight size={16} />
                </span>
              </button>
            );
          })}
        </div>

        {total === 0 && (
          <div className="widget-card p-8 text-center text-muted-foreground">
            No mentees are assigned to you yet. The HOD assigns mentees from Mentorship Allocation.
          </div>
        )}
      </div>
    </MainLayout>
  );
}
