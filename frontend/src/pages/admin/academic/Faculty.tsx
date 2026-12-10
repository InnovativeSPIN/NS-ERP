import { useState, useEffect } from 'react';
import { AdminLayout } from '@/pages/admin/academic/components/layout/AdminLayout';
import { DataTable } from '@/pages/admin/academic/components/dashboard/DataTable';
import { UserFormModal } from '@/pages/admin/academic/components/modals/UserFormModal';
import { ProfileModal } from '@/pages/admin/academic/components/modals/ProfileModal';
import { Faculty } from '@/types/auth';
import { Badge } from '@/pages/admin/academic/components/ui/badge';
import { toast } from '@/components/ui/sonner';
import { api } from '@/hooks/useLiveData';
import { FacultyUploadModal } from '@/pages/admin/superadmin/components/modals/FacultyUploadModal';
import { showTemporaryPassword } from '@/utils/temporaryPasswords';

// Academic Admin has semi-CRUD (can add and edit, but not delete)
export default function AcademicFaculty() {
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [formModal, setFormModal] = useState<{ open: boolean; mode: 'add' | 'edit'; data?: Faculty }>({
    open: false,
    mode: 'add',
  });
  const [profileModal, setProfileModal] = useState<{ open: boolean; data: Faculty | null }>({
    open: false,
    data: null,
  });

  const columns = [
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Email' },
    { key: 'department', label: 'Department' },
    { key: 'designation', label: 'Designation' },
    {
      key: 'status',
      label: 'Status',
      render: (item: Faculty) => (
        <Badge
          variant={item.status === 'active' ? 'default' : 'secondary'}
          className={item.status === 'active' ? 'bg-success' : ''}
        >
          {item.status}
        </Badge>
      ),
    },
  ];

  const handleAdd = () => {
    setFormModal({ open: true, mode: 'add' });
  };

  const handleView = (item: Faculty) => {
    setProfileModal({ open: true, data: item });
  };

  const handleEdit = (item: Faculty) => {
    setFormModal({ open: true, mode: 'edit', data: item });
  };

  const handleSave = async (data: any) => {
    const adding = formModal.mode === 'add';
    if (!data.departmentId) return toast.error('Select a department');
    const payload = {
      Name: data.name, email: data.email, phone_number: data.phone, department_id: data.departmentId,
      designation: data.designation, faculty_college_code: data.employeeId,
    };
    try {
      const saved = await api(adding ? '/faculty' : `/faculty/${formModal.data?.id}`, { method: adding ? 'POST' : 'PUT', body: JSON.stringify(payload) });
      toast.success(adding ? 'Faculty member added successfully' : 'Faculty member updated successfully');
      showTemporaryPassword(saved.temporaryPassword);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // load faculty from backend
  const load = async () => {
    try {
      const json = await api('/faculty?limit=0');
      setFaculty(json.data.map((f: any) => ({
        ...f,
        id: String(f.faculty_id),
        name: f.Name,
        phone: f.phone_number,
        employeeId: f.faculty_college_code,
        departmentId: f.department_id,
        department: f.department?.short_name || '',
        joinDate: f.date_of_joining?.slice(0, 10),
      })));
    } catch (err) {
      console.error('Failed to load faculty', err);
    }
  };
  useEffect(() => { load(); }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Faculty Management</h1>
            <p className="text-muted-foreground">Manage faculty records (Add & Edit only)</p>
          </div>
          <button type="button" onClick={() => setBulkOpen(true)} className="h-9 px-3 rounded-md border border-border bg-card text-sm font-medium">
            Bulk upload / template
          </button>
        </div>
        <FacultyUploadModal open={bulkOpen} onOpenChange={setBulkOpen} onSuccess={load} />

        <DataTable
          data={faculty}
          columns={columns}
          title="All Faculty"
          searchPlaceholder="Search faculty..."
          onAdd={handleAdd}
          onView={handleView}
          onEdit={handleEdit}
          canDelete={false}
        />

        <UserFormModal
          open={formModal.open}
          onClose={() => setFormModal({ open: false, mode: 'add' })}
          onSave={handleSave}
          type="faculty"
          initialData={formModal.data}
          mode={formModal.mode}
        />

        <ProfileModal
          open={profileModal.open}
          onClose={() => setProfileModal({ open: false, data: null })}
          data={profileModal.data}
          type="faculty"
        />
      </div>
    </AdminLayout>
  );
}
