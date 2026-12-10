import { BranchSelect, useBranches } from '@/components/BranchSelect';
import { useState, useEffect } from 'react';
import { AdminLayout } from '@/pages/admin/academic/components/layout/AdminLayout';
import { DataTable } from '@/pages/admin/academic/components/dashboard/DataTable';
import { UserFormModal } from '@/pages/admin/academic/components/modals/UserFormModal';
import { ProfileModal } from '@/pages/admin/academic/components/modals/ProfileModal';
import { Student } from '@/types/auth';
import { Badge } from '@/pages/admin/academic/components/ui/badge';
import { toast } from '@/components/ui/sonner';
import { api } from '@/hooks/useLiveData';
import { StudentBulkUploadModal } from '@/pages/admin/superadmin/components/modals/StudentBulkUploadModal';
import { showTemporaryPassword } from '@/utils/temporaryPasswords';

// Academic Admin has semi-CRUD (can add and edit, but not delete)
export default function AcademicStudents() {
  const [students, setStudents] = useState<Student[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [branch, setBranch] = useState('all');
  const { shId, branchName } = useBranches();
  const [formModal, setFormModal] = useState<{ open: boolean; mode: 'add' | 'edit'; data?: Student }>({
    open: false,
    mode: 'add',
  });
  const [profileModal, setProfileModal] = useState<{ open: boolean; data: Student | null }>({
    open: false,
    data: null,
  });

  const columns = [
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Email' },
    { key: 'department', label: 'Department', render: (s: any) => s.departmentId === shId && branchName(s.branch_department_id) ? `S&H (${branchName(s.branch_department_id)})` : s.department },
    { key: 'enrollmentYear', label: 'Year' },
    {
      key: 'status',
      label: 'Status',
      render: (student: Student) => (
        <Badge
          variant={student.status === 'active' ? 'default' : 'secondary'}
          className={
            student.status === 'active' ? 'bg-success' :
            student.status === 'graduated' ? 'bg-secondary' : ''
          }
        >
          {student.status}
        </Badge>
      ),
    },
  ];

  const handleAdd = () => {
    setFormModal({ open: true, mode: 'add' });
  };

  const handleView = (student: Student) => {
    setProfileModal({ open: true, data: student });
  };

  const handleEdit = (student: Student) => {
    setFormModal({ open: true, mode: 'edit', data: student });
  };

  const handleSave = async (data: any) => {
    const adding = formModal.mode === 'add';
    const before: any = formModal.data || {};
    if (!data.departmentId) return toast.error('Select a department');
    const [firstName, ...rest] = String(data.name || '').trim().split(/\s+/);
    const payload: Record<string, unknown> = {
      firstName, lastName: rest.join(' ') || '.', email: data.email, phone: data.phone,
      departmentId: data.departmentId, status: data.status || 'active',
      ...(data.departmentId === shId && { branch_department_id: data.branch_department_id }),
    };
    // only rewrite the batch when the year changes, so an existing course length is kept
    if (adding || data.enrollmentYear !== before.enrollmentYear) {
      payload.batch = `${data.enrollmentYear}-${Number(data.enrollmentYear) + 4}`;
    }
    try {
      const saved = await api(adding ? '/students' : `/students/${before.id}`, { method: adding ? 'POST' : 'PUT', body: JSON.stringify(payload) });
      toast.success(adding ? 'Student added successfully' : 'Student updated successfully');
      showTemporaryPassword(saved.temporaryPassword);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // load real student data from backend
  const load = async () => {
    try {
      const json = await api('/students?limit=0');
      setStudents(json.data.map((s: any) => ({
        ...s,
        name: `${s.firstName || ''} ${s.lastName === '.' ? '' : s.lastName || ''}`.trim(),
        department: s.department?.short_name || s.department?.name || '',
        enrollmentYear: s.batch ? parseInt(s.batch.split('-')[0], 10) : undefined,
        status: s.status || 'active',
      })) as Student[]);
    } catch (err) {
      console.error('Failed to load students', err);
    }
  };
  useEffect(() => { load(); }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Student Management</h1>
            <p className="text-muted-foreground">Manage student records (Add & Edit only)</p>
          </div>
          <button type="button" onClick={() => setBulkOpen(true)} className="h-9 px-3 rounded-md border border-border bg-card text-sm font-medium">
            Bulk upload / template
          </button>
        </div>
        <StudentBulkUploadModal open={bulkOpen} onOpenChange={setBulkOpen} onSuccess={load} />

        <BranchSelect value={branch} onChange={setBranch} allLabel="All students (pick an S&H branch)" />

        <DataTable
          data={students.filter((s: any) => branch === 'all' || (s.departmentId === shId && String(s.branch_department_id) === branch))}
          columns={columns}
          title="All Students"
          searchPlaceholder="Search students..."
          onAdd={handleAdd}
          onView={handleView}
          onEdit={handleEdit}
          canDelete={false}
        />

        <UserFormModal
          open={formModal.open}
          onClose={() => setFormModal({ open: false, mode: 'add' })}
          onSave={handleSave}
          type="student"
          initialData={formModal.data}
          mode={formModal.mode}
        />

        <ProfileModal
          open={profileModal.open}
          onClose={() => setProfileModal({ open: false, data: null })}
          data={profileModal.data}
          type="student"
        />
      </div>
    </AdminLayout>
  );
}
