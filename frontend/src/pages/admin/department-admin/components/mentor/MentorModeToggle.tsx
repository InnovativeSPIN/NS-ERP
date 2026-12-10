import { useMentor } from "@/pages/admin/department-admin/context";
import { useLocation, useNavigate } from "react-router-dom";

export function MentorModeToggle() {
  const { toggleMentorMode } = useMentor();
  const navigate = useNavigate();
  // Derived from the route, so it stays right after a page reload.
  const isMentorMode = useLocation().pathname.startsWith("/admin/department-admin/mentor");

  const handleToggle = () => {
    toggleMentorMode();
    navigate(isMentorMode ? "/admin/department-admin/dashboard" : "/admin/department-admin/mentor");
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={isMentorMode}
        aria-label="Switch between Mentor mode and Faculty mode"
        onClick={handleToggle}
        className={`relative w-12 h-7 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e6d5b8] ${isMentorMode ? "bg-[#511414]" : "bg-gray-300"}`}
      >
        <span className={`absolute top-1 left-1 w-5 h-5 bg-white rounded-full shadow transition-transform ${isMentorMode ? "translate-x-5" : ""}`} />
      </button>
      <span className="text-sm font-semibold text-[#511414]">{isMentorMode ? "Mentor Mode" : "Faculty Mode"}</span>
    </div>
  );
}
