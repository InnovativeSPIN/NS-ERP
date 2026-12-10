import { Avatar } from "@/pages/faculty/components/mentor/Avatar";
import { MainLayout } from "@/pages/admin/department-admin/components/layout/MainLayout";
import { useMentor } from "@/pages/admin/department-admin/context";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

type Year = "1st" | "2nd" | "3rd" | "Final";
const VALID: Year[] = ["1st", "2nd", "3rd", "Final"];

export function MenteesList() {
  const { setSelectedStudent, getStudentsByYear } = useMentor();
  const { year } = useParams<{ year: string }>();
  const navigate = useNavigate();

  const raw = (year || "").charAt(0).toUpperCase() + (year || "").slice(1);
  const yearValue = VALID.find((y) => y === raw);
  const students = yearValue ? getStudentsByYear(yearValue) : [];

  const openStudent = (id: string) => {
    const s = students.find((x) => x.id === id);
    if (!s) return;
    setSelectedStudent(s);
    navigate(`/admin/department-admin/mentor/student/${id}`);
  };

  return (
    <MainLayout hideHeader={true}>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/admin/department-admin/mentor")}
            aria-label="Back to Mentor Dashboard"
            className="p-2 rounded-lg border bg-card hover:bg-muted transition-colors"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="page-header font-serif">{yearValue ? `${yearValue} Year Students` : "Students"}</h1>
            <p className="text-muted-foreground text-sm">{students.length} mentee{students.length === 1 ? "" : "s"}</p>
          </div>
        </div>

        {students.length === 0 ? (
          <div className="widget-card p-10 text-center text-muted-foreground">No students found for this year.</div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {students.map((s) => (
              <div key={s.id} className="widget-card p-5 relative">
                {s.pendingChanges.length > 0 && (
                  <span className="absolute top-3 right-3 bg-amber-100 text-amber-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                    {s.pendingChanges.length} Pending
                  </span>
                )}
                <div className="flex items-center gap-4">
                  <Avatar src={s.photos.studentPhoto} name={s.basicInfo.name} className="w-16 h-16" />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-foreground truncate">{s.basicInfo.name}</h3>
                    <p className="text-sm text-muted-foreground truncate">{s.basicInfo.rollNumber || s.id}</p>
                  </div>
                </div>
                <dl className="mt-4 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Department</dt>
                    <dd className="font-medium text-right">{s.basicInfo.department || "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Semester</dt>
                    <dd className="font-medium">{s.basicInfo.semester || "—"}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => openStudent(s.id)}
                  className="mt-4 w-full rounded-lg bg-[#511414] hover:bg-[#511414] text-white font-semibold py-2 transition-colors"
                >
                  View Profile
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
