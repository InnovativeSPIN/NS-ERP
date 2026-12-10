import React, { useState } from 'react';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';
import { Download, FileText, Loader2 } from 'lucide-react';
import { toast } from '@/components/ui/sonner';
import { executiveReports } from '@/utils/executiveReports';

export default function Reports() {
  const [busy, setBusy] = useState<string | null>(null);

  const download = async (report: (typeof executiveReports)[number]) => {
    setBusy(report.name);
    try {
      if (await report.run!()) toast.success(`${report.name} downloaded`);
      else toast.error('There is no data for this report yet.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Download failed. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Reports</h1>
          <p className="text-muted-foreground">Download college reports as PDF.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {executiveReports.map((report) => (
            <div key={report.name} className="bg-white border rounded-xl p-5 flex flex-col gap-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 shrink-0 bg-blue-50 text-blue-500 rounded-lg flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-gray-800">{report.name}</h2>
                  <p className="text-sm text-gray-500 mt-1">{report.desc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => download(report)}
                disabled={!report.run || busy !== null}
                className="mt-auto flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
              >
                {busy === report.name ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {!report.run ? 'Not available' : busy === report.name ? 'Preparing…' : 'Download PDF'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </AdminLayout>
  );
}
