import { options, sameValue } from '@/utils/canon';
import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ask, notify } from '@/utils/dialog';
import { downloadTemporaryPasswords } from '@/utils/temporaryPasswords';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { FacultyFormModal } from '@/pages/admin/superadmin/components/modals/FacultyFormModal';
import { Badge } from '@/pages/admin/superadmin/components/ui/badge';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Input } from '@/pages/admin/superadmin/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/pages/admin/superadmin/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/pages/admin/superadmin/components/ui/table';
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
import { Plus, Edit2, Trash2, Eye, Loader2, UserMinus, UserCheck, Users } from 'lucide-react';
import { StaffPickerDialog, StaffOption } from '@/pages/admin/superadmin/components/modals/StaffPickerDialog';
import { FacultyUploadModal } from '@/pages/admin/superadmin/components/modals/FacultyUploadModal';

export default function SuperAdminFaculty() {
  const navigate = useNavigate();
  const [faculty, setFaculty] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [searchFilter, setSearchFilter] = useState('');
  const [designationFilter, setDesignationFilter] = useState('all');

  const [formModal, setFormModal] = useState<{
    open: boolean;
    mode: 'add' | 'edit';
    data?: any;
  }>({
    open: false,
    mode: 'add',
  });

  const [deleteDialog, setDeleteDialog] = useState<{
    open: boolean;
    data: any | null;
  }>({
    open: false,
    data: null,
  });

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const createLogins = async () => {
    if (!await ask('Give every staff member who has never signed in the login of their email with the password faculty123? Support staff with no email sign in with their name. Staff who have signed in keep their own password. They must change faculty123 at their first sign-in.', 'Create staff logins')) return;
    try {
      const res = await fetch('/api/v1/faculty/create-logins', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || body.message || 'Could not create the logins');
      const r = body.data;
      await notify(`${r.given} staff can now sign in with their email and faculty123.\n${r.support.length} support staff can sign in with their name and faculty123.\n${r.alreadyInUse} already use the app and keep their password.${r.noEmail ? `\n${r.noEmail} have no email in the list and were skipped.` : ''}`, 'Staff logins');
      if (r.support.length) downloadTemporaryPasswords(r.support.map((p: { name: string; login: string }) => ({ email: p.login, password: 'faculty123' })));
    } catch (e) { await notify((e as Error).message); }
  };
  const [relieving, setRelieving] = useState<{ person: any; colleagues: StaffOption[] } | null>(null);


  const fetchFaculty = async (filters: { department?: string; designation?: string; search?: string } = {}) => {
    try {
      setLoading(true);
      let url = '/api/v1/faculty?limit=1000&teaching=1'; // ask backend for many rows since we handle paging client side
      if (filters.department && filters.department !== 'all') {
        url += `&department=${encodeURIComponent(filters.department)}`;
      }
      if (filters.search) {
        url += `&search=${encodeURIComponent(filters.search)}`;
      }
      const response = await fetch(url);
      const result = await response.json();
      if (response.ok && result.success) {
        setFaculty(Array.isArray(result.data) ? result.data : []);
      } else {
        toast.error(result.error || result.message || 'Failed to load faculty list');
      }
    } catch (error) {
      console.error('Error fetching faculty:', error);
      toast.error('Failed to fetch faculty');
    } finally {
      setLoading(false);
    }
  };

  const fetchDepartments = async () => {
    try {
      const response = await fetch('/api/v1/departments');
      const result = await response.json();
      if (result.success) {
        setDepartments(Array.isArray(result.data) ? result.data : []);
      }
    } catch (error) {
      console.error('Error fetching departments:', error);
    }
  };

  useEffect(() => {
    // re-fetch whenever filters change
    fetchFaculty({ department: departmentFilter, designation: designationFilter, search: searchFilter });
    fetchDepartments();
  }, [departmentFilter, designationFilter, searchFilter]);

  const uniqueDesignations = useMemo(() => {
    return options('designation', faculty.map((f) => f.designation));
  }, [faculty]);

  const filteredFaculty = useMemo(() => {
    return faculty.filter((f) => {
      // an M.E. department has the staff of its parent
      const chosen = departments.find((d) => String(d.id) === departmentFilter);
      const matchesDept = departmentFilter === 'all' || String(f.department_id) === String(chosen?.parent_id || departmentFilter);
      const matchesDesignation =
        designationFilter === 'all' || sameValue('designation', f.designation, designationFilter);
      const matchesSearch =
        !searchFilter ||
        f.Name?.toLowerCase().includes(searchFilter.toLowerCase()) ||
        f.faculty_college_code?.toLowerCase().includes(searchFilter.toLowerCase()) ||
        f.email?.toLowerCase().includes(searchFilter.toLowerCase());
      return matchesDept && matchesDesignation && matchesSearch;
    }).sort((a, b) => String(a.department?.name || '~').localeCompare(String(b.department?.name || '~'))
      || String(a.faculty_college_code).localeCompare(String(b.faculty_college_code), undefined, { numeric: true }));
  }, [faculty, departments, departmentFilter, designationFilter, searchFilter]);

  const handleDelete = async () => {
    if (!deleteDialog.data) return;

    try {
      const response = await fetch(
        `/api/v1/faculty/${deleteDialog.data.faculty_id}`,
        { method: 'DELETE' }
      );
      const result = await response.json();

      if (result.success) {
        toast.success('Faculty deleted successfully');
        fetchFaculty();
        setDeleteDialog({ open: false, data: null });
      } else {
        toast.error(result.error || result.message || 'Failed to delete faculty');
      }
    } catch (error: any) {
      console.error('Delete error:', error);
      toast.error(error.message || 'Failed to delete faculty');
    }
  };

  const refresh = () => fetchFaculty({ department: departmentFilter, designation: designationFilter, search: searchFilter });

  const post = async (url: string, method: string, body?: object) => {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json();
    if (!result.success) toast.error(result.error || result.message || 'That did not work');
    return result;
  };

  const openRelieve = async (person: any) => {
    // The handover list must not depend on the filters of the table
    const response = await fetch('/api/v1/faculty?limit=1000&teaching=1');
    const result = await response.json();
    const colleagues = (result.data || [])
      .filter((f: any) => f.status === 'active' && f.faculty_id !== person.faculty_id)
      .sort((a: any, b: any) =>
        Number(b.department_id === person.department_id) - Number(a.department_id === person.department_id));
    setRelieving({ person, colleagues });
  };

  const relieve = async (handoverTo: number | null) => {
    const result = await post(`/api/v1/faculty/${relieving!.person.faculty_id}/relieve`, 'POST', { handover_to: handoverTo });
    if (!result.success) return;
    const { moved, left, wasHod } = result.data;
    const notes = [
      moved ? `${moved} entries handed over` : '',
      left ? `${left} timetable or class entries still carry this name` : '',
      wasHod ? 'choose a new head under Departments' : '',
    ].filter(Boolean).join('; ');
    toast.success(`${relieving!.person.Name} is relieved${notes ? ` — ${notes}` : ''}`);
    setRelieving(null);
    refresh();
  };

  const reinstate = async (person: any) => {
    const result = await post(`/api/v1/faculty/${person.faculty_id}/status`, 'PUT', { status: 'active' });
    if (!result.success) return;
    toast.success(`${person.Name} is active again`);
    refresh();
  };

  const getDepartmentName = (deptId: number | string) => {
    return departments.find((d) => d.id === Number(deptId))?.full_name || 'N/A';
  };

  const handleClearFilters = () => {
    setSearchFilter('');
    setDepartmentFilter('all');
    setDesignationFilter('all');
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Faculty Management</h1>
            <p className="text-muted-foreground mt-1">Teaching faculty and their profiles. Office, lab and other non-teaching staff are under Support Staff.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => setFormModal({ open: true, mode: 'add' })}
              className="gap-2"
            >
              <Plus className="h-4 w-4" /> Add New Faculty
            </Button>
            <Button
              variant="secondary"
              onClick={() => setUploadModalOpen(true)}
              className="gap-2"
            >
              <Plus className="h-4 w-4" /> Upload Excel
            </Button>
            <Button variant="outline" onClick={createLogins} className="gap-2">
              <Users className="h-4 w-4" /> Create staff logins
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div className="space-y-2">
            <label className="text-sm font-medium">Search</label>
            <Input
              placeholder="Search by name, code, or email..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') fetchFaculty({ department: departmentFilter, designation: designationFilter, search: searchFilter }); }}
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Department</label>
            <Select value={departmentFilter} onValueChange={(val) => setDepartmentFilter(val)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {departments.map((dept) => (
                  <SelectItem key={dept.id} value={String(dept.id)}>
                    {dept.full_name || dept.short_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Designation</label>
            <Select value={designationFilter} onValueChange={(val) => setDesignationFilter(val)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Designations</SelectItem>
                {uniqueDesignations.map((des) => (
                  <SelectItem key={des} value={des as string}>
                    {des}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Results</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center justify-center h-9 rounded-md border border-input bg-muted/50 px-3">
                <span className="text-sm font-medium">{filteredFaculty.length} found</span>
              </div>
              <button
                onClick={handleClearFilters}
                className="px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-lg border border-border bg-card overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredFaculty.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <p className="text-muted-foreground">No faculty found</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>S.No</TableHead>
                  <TableHead>Photo</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Gender</TableHead>
                  <TableHead>College Code</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredFaculty.map((fac, i) => (
                  <TableRow key={fac.faculty_id} className="hover:bg-muted/50">
                    <TableCell className="text-sm">{i + 1}</TableCell>
                    <TableCell>
                      <img
                        src={
                          fac.profile_image_url ||
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(fac.Name)}&background=random&size=40`
                        }
                        alt={fac.Name}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    </TableCell>
                    <TableCell className="font-medium">{fac.Name}</TableCell>
                    <TableCell className="text-sm">{fac.gender || '—'}</TableCell>
                    <TableCell className="text-sm">{fac.faculty_college_code}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{fac.email}</TableCell>
                    <TableCell className="text-sm">{fac.designation || '-'}</TableCell>
                    <TableCell className="text-sm">{getDepartmentName(fac.department_id)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={fac.status === 'active' ? 'default' : 'secondary'}
                        className={
                          fac.status === 'active'
                            ? 'bg-green-600'
                            : fac.status === 'on_leave'
                            ? 'bg-yellow-600'
                            : 'bg-gray-600'
                        }
                      >
                        {fac.status === 'retired' ? 'relieved' : fac.status === 'on_leave' ? 'on leave' : fac.status}
                      </Badge>
                      {Number(fac.role_id) === 7 && <Badge variant="outline" className="ml-1">HOD</Badge>}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap [&>button]:px-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/admin/superadmin/faculty/${fac.faculty_id}`)}
                        title="View profile"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setFormModal({ open: true, mode: 'edit', data: fac })
                        }
                        title="Edit"
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      {fac.status === 'active' ? (
                        <Button variant="ghost" size="sm" onClick={() => openRelieve(fac)} title="Relieve from work">
                          <UserMinus className="h-4 w-4" />
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => reinstate(fac)} title="Make active again">
                          <UserCheck className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDeleteDialog({ open: true, data: fac })
                        }
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {/* Faculty Form Modal */}
      <FacultyFormModal
        open={formModal.open}
        onOpenChange={(open) => setFormModal({ ...formModal, open })}
        mode={formModal.mode}
        facultyData={formModal.data}
        departments={departments.filter((d) => !d.parent_id)}
        onSuccess={() => {
          if (formModal.mode === 'add') {
            setDepartmentFilter('all');
            setDesignationFilter('all');
            setSearchFilter('');
          }
          fetchFaculty({
            department: formModal.mode === 'add' ? 'all' : departmentFilter,
            designation: formModal.mode === 'add' ? 'all' : designationFilter,
            search: formModal.mode === 'add' ? '' : searchFilter,
          });
        }}
      />

      {/* Upload Modal */}
      <FacultyUploadModal
        open={uploadModalOpen}
        onOpenChange={setUploadModalOpen}
        onSuccess={fetchFaculty}
      />

      <StaffPickerDialog
        open={!!relieving}
        title={`Relieve ${relieving?.person.Name || ''}`}
        description="Their sign-in stops and past records are kept. Their timetable hours, subjects and class duties can be handed to a colleague."
        label="Hand over the work to"
        noneLabel="Nobody for now"
        confirmLabel="Relieve"
        staff={relieving?.colleagues || []}
        onClose={() => setRelieving(null)}
        onConfirm={relieve}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Faculty</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{deleteDialog.data?.Name}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
