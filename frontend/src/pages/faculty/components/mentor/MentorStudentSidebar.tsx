import { User, BookOpen, FileText, Trophy } from "lucide-react";

interface MentorStudentSidebarProps {
  activeSection: string;
  onSectionChange: (section: string) => void;
}

const MENU = [
  { id: "profile", label: "Profile", icon: User },
  { id: "academics", label: "Academics", icon: BookOpen },
  { id: "records", label: "Records", icon: FileText },
  { id: "activities", label: "Extra Curricular", icon: Trophy },
];

export function MentorStudentSidebar({ activeSection, onSectionChange }: MentorStudentSidebarProps) {
  return (
    <nav aria-label="Student profile sections" className="widget-card p-2 flex lg:flex-col gap-1 overflow-x-auto lg:w-56 shrink-0 self-start">
      {MENU.map(({ id, label, icon: Icon }) => {
        const active = activeSection === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSectionChange(id)}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              active ? "bg-gradient-to-r from-[#5f1111] to-[#5f1111]/80 text-white shadow-lg shadow-black/20 border-l-4 border-[#e6d5b8]" : "text-foreground hover:bg-muted"
            }`}
          >
            <Icon size={18} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
