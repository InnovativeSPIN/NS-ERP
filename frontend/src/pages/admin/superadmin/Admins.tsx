import { useState, useEffect } from 'react';
import { normalizeImageUrl } from '@/utils/imageUrl';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { DataTable } from '@/pages/admin/superadmin/components/dashboard/DataTable';
import { AdminFormModal } from '@/pages/admin/superadmin/components/modals/AdminFormModal';
import { Admin } from '@/types/auth';
import { Badge } from '@/pages/admin/superadmin/components/ui/badge';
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

export default function SuperAdminAdmins() {
    const [admins, setAdmins] = useState<Admin[]>([]);
    const [loading, setLoading] = useState(true);
    const [formModal, setFormModal] = useState<{ open: boolean; mode: 'add' | 'edit'; data?: Admin }>({
        open: false,
        mode: 'add',
    });
    const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; data: Admin | null }>({
        open: false,
        data: null,
    });

    const fetchAdmins = async () => {
        try {
            setLoading(true);
            const response = await fetch('/api/v1/users?limit=1000');
            const result = await response.json();
            if (result.success) {
                // Filter users to keep administrative roles
                const adminUsers = result.data
                    .filter((user: any) => {
                        const r = (user.role || '').toLowerCase();
                        return r.includes('admin') || r === 'secretary' || r === 'timetable-incharge';
                    })
                    .map((user: any) => ({
                        id: user._id || user.id,
                        name: user.name || user.admin_name || 'N/A',
                        email: user.email,
                        role: user.role,
                        role_id: user.role_id,
                        designation: user.designation || '',
                        department_id: user.department_id,
                        // normalize department: prefer short_name when department is an object
                        department: (user.department && typeof user.department === 'object')
                            ? (user.department.short_name || user.department.full_name || user.department.name)
                            : (user.department || null),
                        avatar: normalizeImageUrl(user.avatar) || undefined,
                        status: user.isActive ? 'active' : 'inactive',
                    }));
                // Also fetch faculty list and include department-admins (role_id === 7), avoiding email duplicates
                try {
                    const existingEmails = new Set(adminUsers.map((u: any) => (u.email || '').toLowerCase()));
                    const fResp = await fetch('/api/v1/faculty?limit=1000');
                    const fRes = await fResp.json();
                    if (fRes.success) {
                        const deptAdmins = fRes.data
                            .filter((f: any) => (parseInt(f.role_id, 10) === 7 || f.role_id === 7) && !existingEmails.has((f.email || '').toLowerCase()))
                            .map((f: any) => ({
                                id: `faculty-${f.faculty_id || f.id}`,
                                name: f.Name || f.name || f.firstName || 'N/A',
                                email: f.email,
                                role: 'department-admin',
                                role_id: 7,
                                department_id: f.department_id,
                                department: (f.department && typeof f.department === 'object')
                                    ? (f.department.short_name || f.department.full_name || f.department.name)
                                    : (f.department || null),
                                avatar: normalizeImageUrl(f.profile_image_url || f.avatar) || undefined,
                                status: f.status === 'inactive' ? 'inactive' : 'active',
                            }));

                        setAdmins([...adminUsers, ...deptAdmins]);
                        setLoading(false);
                        return;
                    }
                } catch (err) {
                    console.warn('Failed to fetch faculty for department-admins', err);
                }

                setAdmins(adminUsers);
            }
        } catch (error) {
            console.error('Error fetching admins:', error);
            toast.error('Failed to fetch admins');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAdmins();
    }, []);

    const columns = [
        {
            key: 'avatar',
            label: 'Photo',
            render: (item: Admin) => (
                <img
                    src={item.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.name)}&background=random`}
                    alt={item.name}
                    className="w-8 h-8 rounded-full object-cover border border-border"
                />
            )
        },
        { key: 'name', label: 'Name' },
        { key: 'email', label: 'Email' },
        {
            key: 'role',
            label: 'Role',
            render: (item: Admin) => (
                <span className="capitalize">{(item.role || 'N/A').replace('_', ' ').replace('-', ' ').replace('admin', ' admin')}</span>
            )
        },
        {
            key: 'department',
            label: 'Department',
            render: (item: Admin) => item.department || '-'
        },
        {
            key: 'status',
            label: 'Status',
            render: (item: Admin) => (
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

    const handleEdit = (item: Admin) => {
        setFormModal({ open: true, mode: 'edit', data: item });
    };

    const handleDelete = (item: Admin) => {
        setDeleteDialog({ open: true, data: item });
    };

    const confirmDelete = async () => {
        if (deleteDialog.data) {
            try {
                const response = await fetch(`/api/v1/users/${deleteDialog.data.id}`, {
                    method: 'DELETE',
                });
                const result = await response.json();
                if (result.success) {
                    toast.success('Admin deleted successfully');
                    fetchAdmins();
                } else {
                    toast.error(result.error || 'Failed to delete admin');
                }
            } catch (error) {
                console.error('Error deleting admin:', error);
                toast.error('Error deleting admin');
            }
        }
        setDeleteDialog({ open: false, data: null });
    };

    return (
        <AdminLayout>
            <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                      <h1 className="text-2xl font-bold text-foreground">Admin Management</h1>
                      <p className="text-muted-foreground">Manage administrative access and roles</p>
                  </div>
                  <BulkUpload entity="admins" label="admin accounts" onDone={fetchAdmins} />
                </div>

                {loading ? (
                    <div className="flex h-64 items-center justify-center">
                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
                    </div>
                ) : (
                    <DataTable
                        data={admins}
                        columns={columns}
                        title="All Admins"
                        searchPlaceholder="Search admins..."
                        onAdd={handleAdd}
                        onEdit={handleEdit}
                        onDelete={handleDelete}
                    />
                )}

                <AdminFormModal
                    open={formModal.open}
                    onOpenChange={(open) => !open && setFormModal({ open: false, mode: 'add' })}
                    mode={formModal.mode}
                    adminData={formModal.data}
                    onSuccess={fetchAdmins}
                />

                <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ open, data: null })}>
                    <AlertDialogContent className="bg-card">
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete Admin</AlertDialogTitle>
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
