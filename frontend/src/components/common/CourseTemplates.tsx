import { useEffect, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { toast } from '@/components/ui/sonner';

interface Template { key: string; label: string; available: boolean; uploaded?: boolean; updatedAt: string | null }

const auth = (): Record<string, string> => {
  const token = localStorage.getItem('authToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Download buttons for the three course files; with canReplace, the super admin can upload new ones
export function CourseTemplates({ canReplace = false }: { canReplace?: boolean }) {
  const [templates, setTemplates] = useState<Template[]>([]);

  useEffect(() => {
    fetch('/api/v1/course-templates', { headers: auth() })
      .then((response) => response.json())
      .then((result) => result.success && setTemplates(result.data))
      .catch(() => { /* the buttons simply do not show */ });
  }, []);

  const download = async (template: Template) => {
    try {
      const response = await fetch(`/api/v1/course-templates/${template.key}`, { headers: auth() });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        toast.error(result.error || 'Could not download the template');
        return;
      }
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] || `${template.label}.doc`;
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not download the template');
    }
  };

  const replace = async (template: Template, file: File) => {
    const body = new FormData();
    body.append('file', file);
    const response = await fetch(`/api/v1/course-templates/${template.key}`, { method: 'PUT', headers: auth(), body });
    const result = await response.json().catch(() => ({}));
    if (result.success) {
      setTemplates(result.data);
      toast.success(`${template.label} template replaced`);
    } else {
      toast.error(result.error || 'Could not upload the template');
    }
  };

  if (!templates.length) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm">
      <span className="font-medium">Course file templates:</span>
      {templates.map((template) => (
        <span key={template.key} className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => download(template)}
            disabled={!template.available}
            className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 hover:bg-muted disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> {template.label}
          </button>
          {canReplace && (
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-primary hover:bg-muted">
              <Upload className="h-4 w-4" /> {template.uploaded ? 'Replace' : 'Upload college file'}
              <input
                type="file"
                accept=".doc,.docx,.pdf"
                className="sr-only"
                aria-label={`Upload the ${template.label} template`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) replace(template, file);
                }}
              />
            </label>
          )}
        </span>
      ))}
    </div>
  );
}
