import { useState, useEffect } from "react";
import { poll } from '@/utils/poll';
import { useNavigate } from "react-router-dom";
import { AdminLayout } from "@/pages/admin/superadmin/components/layout/AdminLayout";
import { motion } from "framer-motion";
import { Input } from "@/components/ui/input";
import { CircularForm } from "@/components/common/CircularForm";
import { AUDIENCE_LABEL } from "@/utils/audience";
import { Badge } from "@/components/ui/badge";
import {
    Megaphone,
    FileText,
    Image as ImageIcon,
    File as FileIcon,
    Trash2,
    Download,
    Search,
    Filter
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from '@/components/ui/sonner';
import { cn } from "@/lib/utils";
import { ask } from '@/utils/dialog';

interface Attachment {
    name: string;
    url: string;
    type: string;
}

interface Announcement {
    id: number;
    title: string;
    message: string;
    targetRole: string[];
    department?: string;
    attachments: Attachment[];
    createdBy: {
        id?: number;
        name: string;
        avatar?: string;
    };
    creatorRole: string;
    createdAt: string;
}

export default function SuperAdminAnnouncements() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [announcements, setAnnouncements] = useState<Announcement[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [filterRole, setFilterRole] = useState("all");

    const fetchAnnouncements = async () => {
        try {
            const token = localStorage.getItem('authToken');
            const response = await fetch('/api/v1/announcements/admin', {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            const result = await response.json();
            if (result.success) {
                // Normalize targetRole and attachments to ensure they're always arrays
                const normalizedData = result.data.map((announcement: any) => ({
                    ...announcement,
                    targetRole: Array.isArray(announcement.targetRole) 
                        ? announcement.targetRole 
                        : (typeof announcement.targetRole === 'string' 
                            ? announcement.targetRole.split(',').map((r: string) => r.trim())
                            : ['all']),
                    attachments: Array.isArray(announcement.attachments) 
                        ? announcement.attachments 
                        : []
                }));
                setAnnouncements(normalizedData);
            }
        } catch (error) {
            console.error('Error fetching announcements:', error);
            toast.error('Failed to load circulars');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAnnouncements();
        return poll(fetchAnnouncements, 60000);
    }, []);

    const handleDelete = async (id: string) => {
        if (!await ask('Are you sure you want to delete this circular?')) return;

        try {
            const token = localStorage.getItem('authToken');
            const response = await fetch(`/api/v1/announcements/${id}`, {
                method: 'DELETE',
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            const result = await response.json();

            if (result.success) {
                toast.success('Circular deleted');
                fetchAnnouncements();
            } else {
                toast.error(result.error || 'Failed to delete');
            }
        } catch (error) {
            console.error('Error deleting announcement:', error);
            toast.error('Error deleting announcement');
        }
    };

    const filteredAnnouncements = announcements.filter(a => {
        const matchesSearch = a.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            a.message.toLowerCase().includes(searchTerm.toLowerCase());
        const targetRoles = Array.isArray(a.targetRole) ? a.targetRole : [];
        const matchesRole = filterRole === 'all' || targetRoles.includes(filterRole);
        return matchesSearch && matchesRole;
    });

    const getAttachmentIcon = (type: string) => {
        if (type.includes('image')) return <ImageIcon className="w-4 h-4" />;
        if (type.includes('pdf')) return <FileText className="w-4 h-4 text-red-500" />;
        return <FileIcon className="w-4 h-4 text-blue-500" />;
    };

    return (
        <AdminLayout>
            <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-foreground">Circulars</h1>
                        <p className="text-muted-foreground">Post and manage circulars across the institution</p>
                    </div>
                </div>

                <CircularForm onPosted={fetchAnnouncements} choices={['faculty', 'student', 'placement', 'department-admin', 'all']} />

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-4 bg-card/50 p-4 rounded-xl border border-border/40">
                    <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <Input
                            placeholder="Search circulars..."
                            className="pl-10"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
                        <Filter className="w-4 h-4 text-muted-foreground ml-2" />
                        {['all', 'faculty', 'student', 'placement', 'department-admin'].map((role) => (
                            <button
                                key={role}
                                onClick={() => setFilterRole(role)}
                                className={cn(
                                    "px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all border",
                                    filterRole === role
                                        ? "bg-secondary text-white border-secondary"
                                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                                )}
                            >
                                {AUDIENCE_LABEL[role]}
                            </button>
                        ))}
                    </div>
                </div>

                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="h-64 bg-card/50 rounded-2xl animate-pulse border border-border/40" />
                        ))}
                    </div>
                ) : filteredAnnouncements.length === 0 ? (
                    <div className="text-center py-20 bg-card/30 rounded-3xl border border-dashed border-border">
                        <Megaphone className="w-12 h-12 mx-auto text-muted-foreground/30 mb-4" />
                        <h3 className="text-lg font-semibold text-foreground/70">No Circulars Found</h3>
                        <p className="text-muted-foreground text-sm">Post a new circular or try changing filters</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {filteredAnnouncements.map((announcement) => (
                            <motion.div
                                key={announcement.id}
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                onClick={() => navigate(`/admin/superadmin/announcements/${announcement.id}`)}
                                className="bg-card group rounded-2xl border border-border hover:border-primary/30 transition-all shadow-sm hover:shadow-xl hover:-translate-y-1 overflow-hidden cursor-pointer"
                            >
                                <div className="p-5 flex flex-col h-full">
                                    <div className="flex justify-between items-start mb-4">
                                        <div className="flex -space-x-1">
                                            {(Array.isArray(announcement.targetRole) ? announcement.targetRole : []).map((role) => (
                                                <Badge
                                                    key={role}
                                                    variant="secondary"
                                                    className={cn(
                                                        "px-2 py-0.5 text-[10px] uppercase font-black border border-white/10",
                                                        role === 'faculty' && "bg-blue-500 text-white",
                                                        role === 'student' && "bg-green-500 text-white",
                                                        role === 'department-admin' && "bg-amber-500 text-white",
                                                        role === 'all' && "bg-gray-500 text-white"
                                                    )}
                                                >
                                                    {AUDIENCE_LABEL[role] ?? role}
                                                </Badge>
                                            ))}
                                        </div>
                                        {(user?.role === 'superadmin' || user?.role === 'super-admin') && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleDelete(String(announcement.id)); }}
                                                className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-full transition-colors opacity-0 group-hover:opacity-100"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>

                                    <h3 className="text-lg font-bold text-foreground mb-2 line-clamp-1 group-hover:text-primary transition-colors">
                                        {announcement.title}
                                    </h3>

                                    <p className="text-sm text-muted-foreground/80 leading-relaxed line-clamp-4 mb-4 flex-grow">
                                        {announcement.message}
                                    </p>

                                    <div className="space-y-4">
                                        {(announcement.attachments || []).length > 0 && (
                                            <div className="flex flex-wrap gap-2 py-3 border-y border-border/40">
                                                {(announcement.attachments || []).map((file, i) => (
                                                    <a
                                                        key={i}
                                                        href={file.url}
                                                        onClick={(e) => e.stopPropagation()}
                                                        target="_blank"
                                                        download={file.name.toLowerCase().endsWith('.pdf') ? undefined : file.name}
                                                        rel="noopener noreferrer"
                                                        className="flex items-center gap-1.5 px-2 py-1 rounded bg-muted/50 text-[10px] font-bold text-foreground hover:bg-muted transition-colors border border-border/60"
                                                    >
                                                        {getAttachmentIcon(file.type)}
                                                        <span className="max-w-[100px] truncate">{file.name}</span>
                                                        <Download className="w-2.5 h-2.5 ml-1" />
                                                    </a>
                                                ))}
                                            </div>
                                        )}

                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                                                    {announcement.createdBy?.avatar ? (
                                                        <img src={announcement.createdBy.avatar} className="w-full h-full rounded-full object-cover" />
                                                    ) : (
                                                        <span className="text-[10px] font-black">{announcement.createdBy?.name?.charAt(0) || 'A'}</span>
                                                    )}
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-[11px] font-bold">{announcement.createdBy?.name || 'Unknown'}</span>
                                                    <span className="text-[10px] text-muted-foreground">{announcement.creatorRole}</span>
                                                </div>
                                            </div>
                                            <span className="text-[10px] font-bold text-muted-foreground bg-muted/30 px-2 py-1 rounded">
                                                {new Date(announcement.createdAt).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                )}
            </div>
        </AdminLayout>
    );
}
