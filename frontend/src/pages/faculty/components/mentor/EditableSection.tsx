import { useEffect, useState } from "react";
import { Edit2, Check, X } from "lucide-react";

export interface EditableField {
  key: string;
  label: string;
  value: string;
  type?: "text" | "email" | "tel" | "number" | "date" | "select";
  options?: string[];
  readOnly?: boolean;
}

interface EditableSectionProps {
  title: string;
  fields: EditableField[];
  isMentorMode: boolean;
  /** Return an error message to keep the form open, or nothing when saved. */
  onSave: (updatedFields: Record<string, string>) => Promise<string | void> | string | void;
}

const initial = (fields: EditableField[]) => Object.fromEntries(fields.map((f) => [f.key, f.value ?? ""]));

export function EditableSection({ title, fields, isMentorMode, onSave }: EditableSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [values, setValues] = useState<Record<string, string>>(initial(fields));

  // Show fresh server values whenever the student data is reloaded.
  const signature = JSON.stringify(fields.map((f) => [f.key, f.value]));
  useEffect(() => {
    if (!isEditing) setValues(initial(fields));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, isEditing]);

  const editable = fields.some((f) => !f.readOnly);

  const handleSave = async () => {
    const changed: Record<string, string> = {};
    for (const f of fields) {
      if (!f.readOnly && (values[f.key] ?? "") !== (f.value ?? "")) changed[f.key] = values[f.key] ?? "";
    }
    if (Object.keys(changed).length === 0) {
      setIsEditing(false);
      return;
    }
    setSaving(true);
    setError("");
    const msg = await onSave(changed);
    setSaving(false);
    if (msg) setError(msg);
    else setIsEditing(false);
  };

  const handleCancel = () => {
    setValues(initial(fields));
    setError("");
    setIsEditing(false);
  };

  return (
    <div className="widget-card p-6 mb-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="section-title">{title}</h2>
        {isMentorMode && editable && !isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="flex items-center gap-2 px-3.5 py-1.5 text-sm font-semibold border border-[#e6d5b8] text-[#e6d5b8] rounded-lg hover:bg-[#e6d5b8]/10 transition-colors"
          >
            <Edit2 size={15} /> Edit
          </button>
        )}
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {fields.map((field) => (
          <div key={field.key} className="rounded-lg border bg-background/60 p-3.5">
            <label htmlFor={`f-${title}-${field.key}`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1">
              {field.label}
            </label>
            {isEditing && !field.readOnly ? (
              field.type === "select" ? (
                <select
                  id={`f-${title}-${field.key}`}
                  value={values[field.key] ?? ""}
                  onChange={(e) => setValues((p) => ({ ...p, [field.key]: e.target.value }))}
                  className="w-full px-3 py-2 border border-input rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-[#e6d5b8]"
                >
                  <option value="">Select…</option>
                  {(field.options || []).map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  id={`f-${title}-${field.key}`}
                  type={field.type || "text"}
                  value={values[field.key] ?? ""}
                  onChange={(e) => setValues((p) => ({ ...p, [field.key]: e.target.value }))}
                  className="w-full px-3 py-2 border border-input rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-[#e6d5b8]"
                />
              )
            ) : (
              <p className="text-foreground font-medium break-words">{values[field.key] || "—"}</p>
            )}
          </div>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      {isEditing && (
        <div className="flex gap-3 mt-5 pt-5 border-t">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex items-center gap-2 px-5 py-2 bg-[#511414] text-white font-semibold rounded-lg hover:bg-[#511414] disabled:opacity-60 transition-colors"
          >
            <Check size={17} /> {saving ? "Saving…" : "Save Changes"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="flex items-center gap-2 px-5 py-2 border rounded-lg hover:bg-muted transition-colors"
          >
            <X size={17} /> Cancel
          </button>
        </div>
      )}
    </div>
  );
}
