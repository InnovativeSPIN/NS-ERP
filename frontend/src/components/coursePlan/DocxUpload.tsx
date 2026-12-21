import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadTemplate, uploadTemplate, type CoursePlan } from './api';
import { ask } from '@/utils/dialog';

const TEXT = {
  details: {
    title: 'Fill course details from a Word file',
    help: 'Download the Word template, type your details in it, then upload it here. No need to type them again below.',
    file: 'course details',
  },
  syllabus: {
    title: 'Fill the syllabus from a Word file',
    help: 'Download the Word template, type or paste the syllabus in it, then upload it here. You can also type it in the boxes below.',
    file: 'syllabus',
  },
  plan: {
    title: 'Fill the course plan from a Word file',
    help: 'Download the Word template, type one topic per row, then upload it here.',
    file: 'course plan',
  },
};

/** Download the Word template of this subject's type, or upload the filled one. */
export function DocxUpload({ plan, part, onUploaded }: { plan: CoursePlan; part: keyof typeof TEXT; onUploaded: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const { title, help, file: what } = TEXT[part];
  const id = plan.info.assignmentId;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const upload = (file: File) => run(async () => {
    const result = await uploadTemplate(id, part, file);
    await onUploaded();
    setMessage({
      ok: true,
      text: part !== 'plan'
        ? 'Uploaded and saved.'
        : `Uploaded: ${result.topics} topic(s)${result.sections ? ` and ${result.sections} other section(s)` : ''} saved.`,
    });
  });

  const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // the same file can be chosen again after correcting it
    if (!file) return;
    if (part === 'plan' && plan.lessons.length
      && !await ask('The topics in this file will replace your current course plan. Topics already taught are kept. Continue?')) return;
    upload(file);
  };

  return (
    <div className="bg-white rounded-xl shadow p-4 md:p-5 border border-[#511414]/20 mb-4">
      <h3 className="font-semibold text-gray-900 text-sm">{title}</h3>
      <p className="text-sm text-gray-500 mt-1">{help}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" disabled={busy} onClick={() => run(() => downloadTemplate(id, part))} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-[#511414] text-[#511414] text-sm font-semibold disabled:opacity-50">
          <Download className="w-4 h-4" /> Download {what} template
        </button>
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[#511414] text-white text-sm font-semibold disabled:opacity-50">
          <Upload className="w-4 h-4" /> {busy ? 'Please wait...' : `Upload filled ${what} (.docx)`}
        </button>
        <input ref={input} type="file" accept=".docx" className="hidden" onChange={choose} />
      </div>
      {message && <p role="status" className={`text-sm mt-2 ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>}
    </div>
  );
}
