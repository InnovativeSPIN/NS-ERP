import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";

type Row = { row: number; message: string };
type Result = { ok: boolean; title: string; errors: Row[]; skipped: Row[] };

const auth = (): Record<string, string> => ({ Authorization: `Bearer ${localStorage.getItem("authToken")}` });
const button = "inline-flex items-center gap-2 h-9 px-3 rounded-md border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap";

/** "Download template" and "Bulk upload" for one record type (see backend bulk.controller). */
export function BulkUpload({ entity, label, onDone }: { entity: string; label: string; onDone?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const fail = (title: string, errors: Row[] = []) => setResult({ ok: false, title, errors, skipped: [] });

  const download = async () => {
    try {
      const response = await fetch(`/api/v1/bulk/${entity}/template`, { headers: auth() });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        return fail(body?.error || body?.message || "Could not download the template");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${entity}-template.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      fail("Could not download the template");
    }
  };

  const upload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".csv")) return fail("Choose a .csv file. In Excel use Save As and pick CSV.");
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/bulk/${entity}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth() },
        body: JSON.stringify({ csv: await file.text() }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) return fail(body?.error || body?.message || "Upload failed", body?.errors);
      const parts = [`${body.created} added`];
      if (body.updated) parts.push(`${body.updated} updated`);
      if (body.skipped.length) parts.push(`${body.skipped.length} left as they were`);
      if (body.errors.length) parts.push(`${body.errors.length} not saved`);
      setResult({ ok: body.errors.length === 0, title: parts.join(", "), errors: body.errors, skipped: body.skipped });
      if (body.created || body.updated) onDone?.();
    } catch {
      fail("Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={download} aria-label={`Download ${label} template`}>
        <Download className="w-4 h-4" /> Template
      </button>
      <button type="button" className={button} disabled={busy} onClick={() => input.current?.click()} aria-label={`Bulk upload ${label}`}>
        <Upload className="w-4 h-4" /> {busy ? "Uploading..." : "Bulk upload"}
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv"
        className="hidden"
        aria-label={`${label} CSV file`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      {result && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4">
          <div role="dialog" aria-label={`Bulk upload ${label}`} className="bg-white text-gray-900 rounded-xl shadow-xl w-full max-w-lg max-h-[80vh] overflow-auto p-5 space-y-3 text-left">
            <h3 className="text-lg font-semibold">Bulk upload: {label}</h3>
            <p className={`text-sm font-medium ${result.ok ? "text-green-700" : "text-red-700"}`}>{result.title}</p>
            {[...result.errors, ...result.skipped].length > 0 && (
              <ul className="text-sm space-y-1 border-t pt-2">
                {result.errors.map((e) => <li key={`e${e.row}`}>Row {e.row}: {e.message}</li>)}
                {result.skipped.map((e) => <li key={`s${e.row}`} className="text-gray-500">Row {e.row}: {e.message}</li>)}
              </ul>
            )}
            <div className="flex justify-end">
              <button type="button" className={button} onClick={() => setResult(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
