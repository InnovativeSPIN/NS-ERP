import { MainLayout } from "@/pages/admin/department-admin/components/layout/MainLayout";
import { Fragment } from "react";
import { motion } from "framer-motion";
import { Button } from "@/pages/admin/department-admin/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/pages/admin/department-admin/components/ui/tabs";
import { Input } from "@/pages/admin/department-admin/components/ui/input";
import {
  FileText,
  Calendar,
  Eye,
  MapPin,
  Clock,
  Users,
  Shield,
  CheckCircle2,
  ClipboardList,
} from "lucide-react";
import { useLiveData } from '@/hooks/useLiveData';
import { QuestionPapers, Paper } from '@/components/common/QuestionPapers';

interface InvigilationDuty {
  id: string;
  date: string;
  time: string;
  hall: string;
  exam: string;
  department: string;
}

export default function Assessments() {
  const [{ duties: invigilationDuties, papers: questionPapers }, reload] = useLiveData<{ duties: InvigilationDuty[]; papers: Paper[] }>('/insights/assessments', { duties: [], papers: [] });
  return (
    <MainLayout>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h1 className="page-header font-serif">Assessments & Exams</h1>
        <p className="text-muted-foreground -mt-4">
          Manage invigilation duties and question papers
        </p>
      </motion.div>

      <Tabs defaultValue="invigilation" className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="invigilation" className="flex items-center gap-2">
            <Eye className="w-4 h-4" />
            Invigilation Schedule
          </TabsTrigger>
          <TabsTrigger value="papers" className="flex items-center gap-2">
            <FileText className="w-4 h-4" />
            Question Papers
          </TabsTrigger>
          <TabsTrigger value="marks" className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4" />
            Internal Marks
          </TabsTrigger>
          <TabsTrigger value="evaluation" className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Evaluation
          </TabsTrigger>
        </TabsList>

        <TabsContent value="invigilation">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            {invigilationDuties.map((duty, index) => (
              <motion.div
                key={duty.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.1 }}
                className="widget-card hover:shadow-lg transition-shadow"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="p-3 bg-primary/10 rounded-xl">
                      <Calendar className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-foreground text-lg">
                        {duty.exam}
                      </h4>
                      <p className="text-sm text-muted-foreground mb-2">
                        {duty.department} Department
                      </p>
                      <div className="flex flex-wrap gap-4 text-sm">
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <Calendar className="w-4 h-4 text-secondary" />
                          {duty.date}
                        </span>
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <Clock className="w-4 h-4 text-secondary" />
                          {duty.time}
                        </span>
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <MapPin className="w-4 h-4 text-secondary" />
                          {duty.hall}
                        </span>
                      </div>
                    </div>
                  </div>
                  <details className="text-sm">
                    <summary className="cursor-pointer rounded-md border border-border px-4 py-2 font-medium">View Details</summary>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                      {Object.entries({ Exam: duty.exam, Department: duty.department, Date: new Date(duty.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), Time: duty.time, Hall: duty.hall }).map(([k, v]) => (
                        <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="text-foreground">{v}</dd></Fragment>
                      ))}
                    </dl>
                  </details>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </TabsContent>

        <TabsContent value="papers">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="widget-card mb-6"
          >
            <div className="flex items-center gap-3 p-4 bg-secondary/5 rounded-lg border border-secondary/20">
              <Shield className="w-6 h-6 text-secondary" />
              <div>
                <p className="font-medium text-foreground">Secure Upload Portal</p>
                <p className="text-sm text-muted-foreground">
                  PDF only, up to 10 MB. Only the faculty member and their HOD can open a paper.
                </p>
              </div>
            </div>
          </motion.div>

          <QuestionPapers papers={questionPapers} reload={reload} hod />
        </TabsContent>

        <TabsContent value="marks">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="widget-card"
          >
            <h3 className="section-title flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-primary" />
              Internal Assessment Marks Entry
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="space-y-2">
                <label className="text-sm font-medium">Subject</label>
                <Input placeholder="Select subject" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Internal category</label>
                <Input placeholder="select Internal I (or) II" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Department</label>
                <Input placeholder="CSE-" />
              </div>
               <div className="space-y-2">
                <label className="text-sm font-medium">Select Year</label>
                <Input placeholder="2025-2026" />
              </div>
            </div>

            <div className="border-2 border-dashed border-border rounded-xl p-12 text-center">
              <Users className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
              <p className="font-medium text-foreground mb-2">
                Select subject and section to load students
              </p>
              <p className="text-sm text-muted-foreground">
                Internal assessment marks can be entered for continuous evaluation
              </p>
            </div>
          </motion.div>
        </TabsContent>

        <TabsContent value="evaluation">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="widget-card"
          >
            <h3 className="section-title flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-primary" />
              External Exam Marks Entry
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="space-y-2">
                <label className="text-sm font-medium">Subject</label>
                <Input placeholder="Select subject" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Exam Type</label>
                <Input placeholder="End Semester" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Section</label>
                <Input placeholder="CSE-A" />
              </div>
            </div>

            <div className="border-2 border-dashed border-border rounded-xl p-12 text-center">
              <Users className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
              <p className="font-medium text-foreground mb-2">
                Select subject and section to load students
              </p>
              <p className="text-sm text-muted-foreground">
                External exam marks can be entered after the evaluation period begins
              </p>
            </div>
          </motion.div>
        </TabsContent>
      </Tabs>
    </MainLayout>
  );
}


