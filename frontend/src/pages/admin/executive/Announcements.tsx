import { useState } from 'react';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';
import { AnnouncementsList } from '@/components/common/AnnouncementsList';
import { CircularForm } from '@/components/common/CircularForm';
import { useAuth } from '@/contexts/AuthContext';
import { isViewOnly } from '@/utils/executiveTitle';

export default function ExecutiveAnnouncementsPage() {
    const { user } = useAuth();
    const [posted, setPosted] = useState(0);

    return (
        <AdminLayout>
            <div className="pb-8">
                {!isViewOnly(user?.role) && <CircularForm onPosted={() => setPosted((n) => n + 1)} />}
                <AnnouncementsList key={posted} />
            </div>
        </AdminLayout>
    );
}
