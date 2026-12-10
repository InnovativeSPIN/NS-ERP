import { useState, useEffect } from 'react';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { DataTable } from '@/pages/admin/superadmin/components/dashboard/DataTable';
import { DepartmentFormModal } from '@/pages/admin/superadmin/components/modals/DepartmentFormModal';
import { Department } from '@/types/auth';
import { toast } from '@/components/ui/sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/pages/admin/superadmin/components/ui/alert-dialog';
import { BulkUpload } from "@/components/common/BulkUpload";
import { StaffPickerDialog, StaffOption } from '@/pages/admin/superadmin/components/modals/StaffPickerDialog';

export default function SuperAdminDepartments() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [formModal, setFormModal] = useState<{ open: boolean; mode: 'add' | 'edit'; data?: Department }>({
    open: false,
    mode: 'add',
  });
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; data: Department | null }>({
    open: false,
    data: null,
  });

  const fetchDepartments = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/v1/departments');
      const result = await response.json();
      if (result.success) {
        setDepartments(result.data.map((d: any) => ({
          ...d,
          id: d.id || d._id,
          code: d.short_name || d.code || '',
          name: d.full_name || d.name || '',
          headOfDepartment: d.headOfDepartment || d.head_of_department || 'N/A',
          facultyCount: d.facultyCount || 0,
          studentCount: d.studentCount || 0
        })));
      }
    } catch (error) {
      console.error('Error fetching departments:', error);
      toast.error('Failed to fetch departments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDepartments();
  }, []);

  const [hodDialog, setHodDialog] = useState<{ department: any; staff: StaffOption[] } | null>(null);

  const openHodDialog = async (department: any) => {
    try {
      const response = await fetch('/api/v1/faculty?limit=1000');
      const result = await response.json();
      if (!result.success) throw new Error(result.error);
      const staff = result.data.filter((f: StaffOption) =>
        Number(f.department_id) === Number(department.id) && f.status === 'active');
      setHodDialog({ department, staff });
    } catch (error) {
      console.error('Error loading staff:', error);
      toast.error('Could not load the staff of this department');
    }
  };

  const saveHod = async (facultyId: number | null) => {
    const response = await fetch(`/api/v1/departments/${hodDialog!.department.id}/hod`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faculty_id: facultyId })
    });
    const result = await response.json();
    if (!result.success) {
      toast.error(result.error || 'Could not change the head of department');
      return;
    }
    toast.success(facultyId ? `${result.data.headOfDepartment} is now the head of department` : 'The post of head is now vacant');
    setHodDialog(null);
    fetchDepartments();
  };

  const columns = [
    { key: 'code', label: 'Code' },
    { key: 'name', label: 'Department Name' },
    {
      key: 'headOfDepartment',
      label: 'Head of Department',
      render: (item: any) => item.parent_id ? `${item.headOfDepartment} (${item.parentName})` : (
        <span className="flex items-center gap-2">
          <span>{item.headOfDepartment}</span>
          <button type="button" onClick={() => openHodDialog(item)} className="text-xs font-medium text-primary underline">
            Change
          </button>
        </span>
      )
    },
    { key: 'facultyCount', label: 'Faculty', render: (item: any) => item.parent_id ? `${item.facultyCount} (${item.parentName} staff)` : item.facultyCount },
    { key: 'studentCount', label: 'Students' },
  ];

  const handleAdd = () => {
    setFormModal({ open: true, mode: 'add' });
  };

  const handleEdit = (item: Department) => {
    setFormModal({ open: true, mode: 'edit', data: item });
  };

  const handleDelete = (item: Department) => {
    setDeleteDialog({ open: true, data: item });
  };

  const confirmDelete = async () => {
    if (deleteDialog.data) {
      try {
        const response = await fetch(`/api/v1/departments/${deleteDialog.data.id}`, {
          method: 'DELETE'
        });
        const result = await response.json();
        if (result.success) {
          toast.success('Department deleted successfully');
          fetchDepartments();
        } else {
          toast.error(result.error || 'Failed to delete department');
        }
      } catch (error) {
        console.error('Error deleting department:', error);
        toast.error('Error deleting department');
      }
    }
    setDeleteDialog({ open: false, data: null });
  };

  const handleSave = async (data: Partial<Department>) => {
    try {
      const url = formModal.mode === 'add' ? '/api/v1/departments' : `/api/v1/departments/${formModal.data?.id}`;
      const method = formModal.mode === 'add' ? 'POST' : 'PUT';

      const payload = {
        short_name: (data.code || '').trim(),
        full_name: (data.name || '').trim(),
      };

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();
      if (result.success) {
        toast.success(`Department ${formModal.mode === 'add' ? 'created' : 'updated'} successfully`);
        setFormModal({ open: false, mode: 'add' });
        fetchDepartments();
      } else {
        toast.error(result.error || `Failed to ${formModal.mode === 'add' ? 'create' : 'update'} department`);
      }
    } catch (error) {
      console.error('Error saving department:', error);
      toast.error('Error saving department');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Department Management</h1>
            <p className="text-muted-foreground">Create and manage departments</p>
          </div>
          <BulkUpload entity="departments" label="departments" onDone={fetchDepartments} />
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
          </div>
        ) : (
          <DataTable
            data={departments}
            columns={columns}
            title="All Departments"
            searchPlaceholder="Search departments..."
            onAdd={handleAdd}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
        )}

        <DepartmentFormModal
          open={formModal.open}
          onClose={() => setFormModal({ open: false, mode: 'add' })}
          onSave={handleSave}
          initialData={formModal.data}
          mode={formModal.mode}
        />

        <StaffPickerDialog
          open={!!hodDialog}
          title={`Head of ${hodDialog?.department.code || ''}`}
          description="The new head gets department access. The previous head stays on as staff. Both are signed out and must sign in again."
          label="Head of department"
          noneLabel="Nobody (leave the post vacant)"
          confirmLabel="Save"
          staff={hodDialog?.staff || []}
          current={hodDialog?.department.hodId}
          onClose={() => setHodDialog(null)}
          onConfirm={saveHod}
        />

        <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ open, data: null })}>
          <AlertDialogContent className="bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Department</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete {deleteDialog.data?.name}? This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmDelete} className="bg-destructive hover:bg-destructive/90">
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AdminLayout>
  );
}
