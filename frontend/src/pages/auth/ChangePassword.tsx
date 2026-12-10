import { useState } from 'react';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Input } from '@/pages/admin/superadmin/components/ui/input';
import { Label } from '@/pages/admin/superadmin/components/ui/label';
import { toast } from '@/components/ui/sonner';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { AdminLayout as SuperAdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { AdminLayout as AcademicLayout } from '@/pages/admin/academic/components/layout/AdminLayout';
import { AdminLayout as ExecutiveLayout } from '@/pages/admin/executive/components/layout/AdminLayout';
import { AdminLayout as SharedLayout } from '@/pages/admin/components/layout/AdminLayout';

const layoutFor = (role: unknown) => {
    const key = String((role as any)?.role_name ?? role ?? '').toLowerCase().replace(/[-_ ]/g, '');
    if (key === 'superadmin') return SuperAdminLayout;
    if (key === 'academicadmin' || key === 'academic') return AcademicLayout;
    if (key === 'examcelladmin') return SharedLayout;
    return ExecutiveLayout; // principal, vice principal, secretary
};

export default function ChangePassword() {
    const { user } = useAuth();
    const Layout = layoutFor(user?.role);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (newPassword !== confirmPassword) {
            toast.error('New passwords do not match');
            return;
        }

        if (newPassword.length < 4) {
            toast.error('Password must be at least 4 characters long.');
            return;
        }

        setIsLoading(true);
        try {
            const response = await fetch('/api/v1/auth/updatepassword', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    // Assuming token is in localStorage and handled by global fetch or interceptor
                    // If not, we'd need to add Authorization header here
                    'Authorization': `Bearer ${JSON.parse(localStorage.getItem('ns_erp_user') || '{}').token || ''}`
                },
                body: JSON.stringify({ currentPassword, newPassword }),
            });

            const result = await response.json();

            if (result.success) {
                toast.success('Password changed successfully');
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
            } else {
                toast.error(result.error || 'Failed to change password');
            }
        } catch (error) {
            console.error('Error changing password:', error);
            toast.error('An error occurred. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <Layout>
            <div className="max-w-md mx-auto mt-10">
                <div className="bg-card p-8 rounded-xl border shadow-sm">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="p-2 rounded-lg bg-primary/10">
                            <ShieldCheck className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold">Change Password</h1>
                            <p className="text-sm text-muted-foreground">Secure your account by updating your credentials</p>
                        </div>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="currentPassword">Current Password</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="currentPassword"
                                    type="password"
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="pl-10"
                                    required
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="newPassword">New Password</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="newPassword"
                                    type="password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="pl-10"
                                    required
                                />
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-1">
                                At least 4 characters
                            </p>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="confirmPassword">Confirm New Password</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="pl-10"
                                    required
                                />
                            </div>
                        </div>

                        <Button type="submit" className="w-full mt-4" disabled={isLoading}>
                            {isLoading ? 'Updating...' : 'Update Password'}
                        </Button>
                    </form>
                </div>
            </div>
        </Layout>
    );
}
