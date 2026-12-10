import { useState } from 'react';
import { api, useLiveData } from '@/hooks/useLiveData';
import { AdminLayout } from '@/pages/admin/academic/components/layout/AdminLayout';
import { DataTable } from '@/pages/admin/academic/components/dashboard/DataTable';
import { DepartmentFormModal } from '@/pages/admin/academic/components/modals/DepartmentFormModal';
import { Department } from '@/types/auth';
import { toast } from '@/components/ui/sonner';
import { BulkUpload } from "@/components/common/BulkUpload";

// Academic Admin can create departments but not delete
export default function AcademicDepartments() {
  const [departments, reload] = useLiveData<Department[]>('/departments', []);
  const [formModal, setFormModal] = useState<{ open: boolean; mode: 'add' | 'edit'; data?: Department }>({
    open: false,
    mode: 'add',
  });

  const columns = [
    { key: 'code', label: 'Code' },
    { key: 'name', label: 'Department Name' },
    { key: 'headOfDepartment', label: 'Head of Department' },
    { key: 'facultyCount', label: 'Faculty' },
    { key: 'studentCount', label: 'Students' },
  ];

  const handleAdd = () => {
    setFormModal({ open: true, mode: 'add' });
  };

  const handleEdit = (item: Department) => {
    // the list's "name" is the short code; the form edits the full name
    setFormModal({ open: true, mode: 'edit', data: { ...item, name: (item as any).full_name || item.name } });
  };

  const handleSave = async (data: Partial<Department>) => {
    const adding = formModal.mode === 'add';
    try {
      await api(adding ? '/departments' : `/departments/${formModal.data?.id}`, {
        method: adding ? 'POST' : 'PUT',
        body: JSON.stringify({ name: data.name, code: data.code }),
      });
      toast.success(adding ? 'Department created successfully' : 'Department updated successfully');
      reload();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Department Management</h1>
            <p className="text-muted-foreground">Create and manage departments (Add & Edit only)</p>
          </div>
          <BulkUpload entity="departments" label="departments" onDone={reload} />
        </div>

        <DataTable
          data={departments}
          columns={columns}
          title="All Departments"
          searchPlaceholder="Search departments..."
          onAdd={handleAdd}
          onEdit={handleEdit}
          canDelete={false}
        />

        <DepartmentFormModal
          open={formModal.open}
          onClose={() => setFormModal({ open: false, mode: 'add' })}
          onSave={handleSave}
          initialData={formModal.data}
          mode={formModal.mode}
        />
      </div>
    </AdminLayout>
  );
}
