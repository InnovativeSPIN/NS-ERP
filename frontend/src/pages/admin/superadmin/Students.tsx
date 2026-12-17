import { useBranches } from '@/components/BranchSelect';
import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { DataTable } from '@/pages/admin/superadmin/components/dashboard/DataTable';
import { UserFormModal } from '@/pages/admin/superadmin/components/modals/UserFormModal';
import { StudentBulkUploadModal } from '@/pages/admin/superadmin/components/modals/StudentBulkUploadModal';
import { Student } from '@/types/auth';
import { Badge } from '@/pages/admin/superadmin/components/ui/badge';
import { toast } from '@/components/ui/sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/pages/admin/superadmin/components/ui/select';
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
import { Link } from 'react-router-dom';
import { showTemporaryPassword } from '@/utils/temporaryPasswords';

export default function SuperAdminStudents() {
  const navigate = useNavigate();
  const location = useLocation();
  const [students, setStudents] = useState<Student[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  
  // Initialize filters from sessionStorage or default to 'all'
  const [departmentFilter, setDepartmentFilter] = useState<string>(() => {
    return sessionStorage.getItem('studentDepartmentFilter') || 'all';
  });
  const [yearFilter, setYearFilter] = useState<string>(() => {
    return sessionStorage.getItem('studentYearFilter') || 'all';
  });
  const [academicYearFilter, setAcademicYearFilter] = useState<string>(() => {
    return sessionStorage.getItem('studentAcademicYearFilter') || 'all';
  });
  const [academicYears, setAcademicYears] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('current');

  // helper to load students & departments
  const loadData = async () => {
    try {
      // build query string from current filters
      const params = new URLSearchParams();
      if (departmentFilter && departmentFilter !== 'all') {
        params.append('department', departmentFilter);
      }
      if (yearFilter && yearFilter !== 'all') {
        // send studyYear to backend so it can filter by the database year column
        params.append('studyYear', yearFilter);
      }
      if (academicYearFilter && academicYearFilter !== 'all') {
        // batch value is the academic year string stored on student
        params.append('batch', academicYearFilter);
      }
      if (statusFilter !== 'current') params.append('status', statusFilter);
      // always ask for unlimited results
      params.append('limit', '0');
      const url = '/api/v1/students' + (params.toString() ? `?${params.toString()}` : '');
      const token = localStorage.getItem('authToken');
      const res = await fetch(url, { 
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        cache: 'no-store' 
      });
      const json = await res.json();
      if (json.success) {
        const mapped: Student[] = json.data.map((s: any) => ({
          ...s,
          // ensure UI-friendly fields
          name: `${s.firstName || ''} ${s.lastName || ''}`.trim(),
          department: s.department ? s.department.name : '',
          departmentId: s.departmentId ? Number(s.departmentId) : s.department && s.department.id ? Number(s.department.id) : null,
          enrollmentYear: s.batch ? parseInt(s.batch.split('-')[0], 10) : undefined,
          // batch is effectively the academic year; expose explicitly
          academicYear: s.batch,
          // map the year correctly to the respected student_profile table
          studyYear: s.year ? parseInt(s.year, 10) : (s.batch ? ((): number => {
            const start = parseInt(s.batch.split('-')[0], 10);
            const diff = new Date().getFullYear() - start;
            // guard against 0 or negative, treat as first year
            return diff > 0 ? diff : 1;
          })() : undefined),
        }));
        setStudents(mapped);
        // update dropdown choices based on whatever records we just loaded
        // mapping academic years (batches) as requested
        const defaultYears = ['2025-2029', '2024-2028', '2023-2027'];
        const years = Array.from(new Set([...defaultYears, ...mapped.map((s: Student) => s.batch)])).filter(Boolean).sort((a: any, b: any) => b.localeCompare(a));
        setAcademicYears(years as string[]);
      }

      const deptRes = await fetch('/api/v1/departments', { 
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        }
      });
      const deptJson = await deptRes.json();
      if (deptJson.success) {
        setDepartments(
          deptJson.data.map((d: any) => ({
            ...d,
            name: d.short_name || d.full_name
          }))
        );
      }
    } catch (err) {
      console.error('Failed to load students or departments', err);
      toast.error('Unable to load data');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Save filters to sessionStorage whenever they change
  useEffect(() => {
    sessionStorage.setItem('studentDepartmentFilter', departmentFilter);
  }, [departmentFilter]);

  useEffect(() => {
    sessionStorage.setItem('studentYearFilter', yearFilter);
  }, [yearFilter]);

  useEffect(() => {
    sessionStorage.setItem('studentAcademicYearFilter', academicYearFilter);
  }, [academicYearFilter, statusFilter]);

  // reload when filters change
  useEffect(() => {
    loadData();
  }, [departmentFilter, yearFilter, academicYearFilter, statusFilter]);

  // open edit modal when url contains ?edit=<id>
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const editId = params.get('edit');
    if (editId && students.length > 0) {
      const stu = students.find((s) => s.id === editId);
      if (stu) {
        handleEdit(stu);
      }
    }
  }, [location.search, students]);

  const [formModal, setFormModal] = useState<{ open: boolean; mode: 'add' | 'edit'; data?: Student }>({
    open: false,
    mode: 'add',
  });
  const [bulkUploadModal, setBulkUploadModal] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; data: Student | null }>({
    open: false,
    data: null,
  });

  const { shId, branchName } = useBranches();
  const [branchFilter, setBranchFilter] = useState('all');
  const [programmeFilter, setProgrammeFilter] = useState('all');
  const isPG = (batch?: string) => { const [a, b] = String(batch || '').split('-').map(Number); return b - a === 2; };
  // M.E. students are stored under the parent department and tagged with their own
  const pgIds = new Set(departments.filter((d) => d.parent_id).map((d) => Number(d.id)));
  const deptOf = (s: any) => pgIds.has(Number(s.branch_department_id)) ? Number(s.branch_department_id) : Number(s.departmentId);
  const deptName = (id: number) => departments.find((d) => Number(d.id) === id)?.name || '';
  // first years sit under S&H with their branch alongside
  const branchOf = (s: any) => Number(s.departmentId) === shId ? Number(s.branch_department_id) : deptOf(s);

  const inScope = useMemo(() => students.filter((s: any) =>
    (departmentFilter === 'all' || deptOf(s) === Number(departmentFilter))
    && (yearFilter === 'all' || s.studyYear === Number(yearFilter))
    && (academicYearFilter === 'all' || s.batch === academicYearFilter)
    && (programmeFilter === 'all' || (programmeFilter === 'pg') === isPG(s.batch))
  ), [students, departments, shId, departmentFilter, yearFilter, academicYearFilter, programmeFilter]);

  // "CSE", and "CSE - A" / "CSE - B" where a branch has sections
  const branchOptions = useMemo(() => {
    const found = new Map<number, Set<string>>();
    for (const s of inScope as any[]) {
      const id = branchOf(s);
      if (!id || !deptName(id)) continue;
      if (!found.has(id)) found.set(id, new Set());
      if (s.class?.section) found.get(id)!.add(s.class.section);
    }
    return [...found].sort((a, b) => deptName(a[0]).localeCompare(deptName(b[0]))).flatMap(([id, sections]) => [
      { value: String(id), label: deptName(id) },
      ...(sections.size > 1 ? [...sections].sort().map((x) => ({ value: `${id}:${x}`, label: `${deptName(id)} - ${x}` })) : []),
    ]);
  }, [inScope]);

  const filteredStudents = useMemo(() => {
    const [branch, section] = branchFilter.split(':');
    return (inScope as any[])
      .filter((s) => branch === 'all' || (branchOf(s) === Number(branch) && (!section || s.class?.section === section)))
      .sort((a, b) => String(a.studentId).localeCompare(String(b.studentId), undefined, { numeric: true }));
  }, [inScope, branchFilter]);

  const columns = [
    { key: 'sno', label: 'S.No', render: (_: Student, i: number) => i + 1 },
    { 
      key: 'studentId', 
      label: 'Register No.',
      render: (student: Student) => {
        const displayId = student.studentId || student.rollNumber || `ID-${student.id}`;
        return displayId;
      }
    },
    { key: 'name', label: 'Name' },
    { key: 'gender', label: 'Gender', render: (s: any) => s.gender ? s.gender[0].toUpperCase() + s.gender.slice(1) : '—' },
    { key: 'email', label: 'Email' },
    { key: 'programme', label: 'Programme', render: (s: any) => isPG(s.batch) ? 'M.E.' : 'UG' },
    { key: 'department', label: 'Department', render: (s: any) => s.departmentId === shId && branchName(s.branch_department_id) ? `S&H (${branchName(s.branch_department_id)}${s.class?.section ? ` - ${s.class.section}` : ''})` : deptName(deptOf(s)) || s.department },
    { key: 'batch', label: 'Academic Year' },
    // display study year so it matches the "Year" filter above
    { key: 'studyYear', label: 'Year' },
    {
      key: 'status',
      label: 'Status',
      render: (student: Student) => (
        <Badge
          variant={student.status === 'active' ? 'default' : 'secondary'}
          className={
            student.status === 'active' ? 'bg-success' :
              student.status === 'completed' ? 'bg-secondary' : ''
          }
        >
          {student.status}
        </Badge>
      ),
    },
  ];

  const handleAdd = () => {
    setFormModal({ open: true, mode: 'add', data: undefined });
  };

  const handleBulkUpload = () => {
    setBulkUploadModal(true);
  };

  const handleView = (student: Student) => {
    // navigate to profile route defined in App.tsx
    navigate(`/admin/superadmin/students/${student.id}`);
  };

  const handleEdit = (student: Student) => {
    // pass departmentId (string) rather than department name so modal selects correctly
    const editData = { 
      ...student, 
      department: student.departmentId != null ? String(deptOf(student)) : '',
      departmentId: student.departmentId,
      name: student.name || `${student.firstName || ''} ${student.lastName || ''}`.trim()
    } as any;
    setFormModal({ open: true, mode: 'edit', data: editData });
  };

  const handleDelete = (student: Student) => {
    setDeleteDialog({ open: true, data: student });
  };

  const confirmDelete = async () => {
    if (deleteDialog.data) {
      try {
        const token = localStorage.getItem('authToken');
        const res = await fetch(`/api/v1/students/${deleteDialog.data.id}`, {
          method: 'DELETE',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          }
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          toast.success('Student deleted successfully');
          await loadData();
        } else {
          toast.error(json.message || 'Unable to delete student');
        }
      } catch (err) {
        console.error('Failed to delete student', err);
        toast.error('Unable to delete student');
      }
    }
    setDeleteDialog({ open: false, data: null });
  };

  const handleSave = async (data: any) => {
    // Clean up and transform payload
    const payload: any = { ...data };
    
    // Remove frontend-only fields
    delete payload.avatarFile;
    delete payload.departmentId;
    delete payload.enrollmentYear;
    delete payload.studyYear;
    delete payload.academicYear;
    
    // Split full name into firstName and lastName if present
    if (payload.name && typeof payload.name === 'string') {
      const nameParts = payload.name.trim().split(' ');
      payload.firstName = nameParts[0];
      payload.lastName = nameParts.slice(1).join(' ') || '.';
      delete payload.name;
    }

    // Transform department value to id if it is string
    if (payload.department && typeof payload.department !== 'number') {
      payload.departmentId = parseInt(payload.department, 10);
    }
    delete payload.department;

    // Ensure classId is an integer
    if (payload.classId && typeof payload.classId === 'string') {
      payload.classId = parseInt(payload.classId, 10) || null;
    }

    try {
      if (formModal.mode === 'add') {
        const token = localStorage.getItem('authToken');
        const res = await fetch('/api/v1/students', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json.success) {
          toast.success('Student added successfully');
          showTemporaryPassword(json.temporaryPassword);
          setFormModal({ open: false, mode: 'add' });
          await loadData(); // Reload with current filters
        } else {
          toast.error(json.message || 'Failed to add student');
        }
      } else {
        const token = localStorage.getItem('authToken');
        const res = await fetch(`/api/v1/students/${formModal.data?.id}`, {
          method: 'PUT',
          headers: { 
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json.success) {
          toast.success('Student updated successfully');
          setFormModal({ open: false, mode: 'add' });
          await loadData(); // Reload with current filters preserved
        } else {
          toast.error(json.message || 'Failed to update student');
        }
      }
    } catch (err) {
      console.error('Error saving student', err);
      toast.error('Unable to save student');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Student Management</h1>
          <p className="text-muted-foreground">Manage all student records</p>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 flex-wrap">

          <Link to="/admin/superadmin/promotion" className="px-4 py-2 border rounded-lg font-medium text-sm transition-colors hover:bg-muted">

            Promote

          </Link>
          <button
            onClick={handleAdd}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 font-medium text-sm transition-colors"
          >
            + Add Student
          </button>
          <button
            onClick={handleBulkUpload}
            className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 font-medium text-sm transition-colors"
          >
            📥 Bulk Upload
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 p-4 bg-card rounded-lg border border-border shadow-sm items-stretch sm:items-center">
          <div className="w-full sm:w-[200px]">
            <Select value={academicYearFilter} onValueChange={setAcademicYearFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Academic Years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Academic Years</SelectItem>
                {academicYears.map(year => (
                  <SelectItem key={year} value={year}>{year.replace('-', ' - ')}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-[140px]">
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Years</SelectItem>
                <SelectItem value="1">Year 1</SelectItem>
                <SelectItem value="2">Year 2</SelectItem>
                <SelectItem value="3">Year 3</SelectItem>
                <SelectItem value="4">Year 4</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-[200px]">
            <Select value={departmentFilter} onValueChange={(v) => { setBranchFilter('all'); setDepartmentFilter(v); }}>
              <SelectTrigger>
                <SelectValue placeholder="All Departments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {departments.map(dept => (
                  <SelectItem key={dept.id} value={String(dept.id)}>{dept.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-[180px]">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="current">Current students</SelectItem>
                <SelectItem value="inactive">Inactive students</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-[160px]">
            <Select value={programmeFilter} onValueChange={setProgrammeFilter}>
              <SelectTrigger><SelectValue placeholder="All Programmes" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Programmes</SelectItem>
                <SelectItem value="ug">UG (B.E. / B.Tech)</SelectItem>
                <SelectItem value="pg">PG (M.E.)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <select aria-label="Branch and section" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}
            className="h-10 rounded-md border border-border bg-card px-3 text-sm text-foreground">
            <option value="all">All branches</option>
            {branchOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button
            onClick={() => {
              setBranchFilter('all');
              setProgrammeFilter('all');
              setDepartmentFilter('all');
              setYearFilter('all');
              setAcademicYearFilter('all');
              setStatusFilter('current');
            }}
            className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Clear Filters
          </button>
        </div>

        <DataTable
          data={filteredStudents}
          columns={columns}
          title="All Students"
          searchPlaceholder="Search students..."
          onAdd={handleAdd}
          onView={handleView}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />

        <UserFormModal
          open={formModal.open}
          onClose={() => setFormModal({ open: false, mode: 'add' })}
          onSave={handleSave}
          type="student"
          initialData={formModal.data}
          mode={formModal.mode}
        />

        <StudentBulkUploadModal
          open={bulkUploadModal}
          onOpenChange={setBulkUploadModal}
          onSuccess={() => {
            loadData();
          }}
        />

        <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ open, data: null })}>
          <AlertDialogContent className="bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Student</AlertDialogTitle>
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
