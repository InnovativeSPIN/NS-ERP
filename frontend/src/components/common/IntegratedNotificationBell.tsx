import { subscribeToPush } from '@/utils/webPush';
import { poll } from '@/utils/poll';
import { toast } from '@/components/ui/sonner';
import { useState, useRef, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, X, Megaphone, Clock, ChevronRight, BookOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/pages/admin/department-admin/components/ui/badge";
import { cn } from "@/lib/utils";

interface Announcement {
    id: number;
    title: string;
    message: string;
    creatorRole: string;
    createdAt: string;
    type: 'announcement';
}

interface CourseLessonPlanApprovalBatch {
    batch_id: string;
    topics_count: number;
    faculty: {
        Name: string;
    };
    subject: {
        subject_name: string;
    };
    batch_submission_date: string;
    type: 'course_plan_approval_batch';
}

type Notification = Announcement | CourseLessonPlanApprovalBatch;

const bellVariants = {
    idle: { scale: 1, rotate: 0 },
    ringing: {
        rotate: [0, -10, 10, -10, 10, 0],
        transition: {
            duration: 0.6,
            repeat: Infinity,
            repeatDelay: 4,
            ease: "easeInOut"
        }
    },
    hover: {
        scale: 1.15,
        rotate: [0, -15, 12, -10, 8, -4, 0],
        transition: {
            duration: 0.5,
            ease: "easeOut"
        }
    },
    tap: {
        scale: 0.95,
        rotate: 0
    }
};

const badgeVariants = {
    initial: { scale: 0 },
    animate: {
        scale: 1,
        transition: {
            type: "spring",
            stiffness: 500,
            damping: 15
        }
    },
    hover: {
        scale: 1.15,
        transition: {
            duration: 0.2
        }
    }
};

export interface IntegratedNotificationBellProps {
    darkNav?: boolean;
    className?: string;
}

const CLEARED_NOTIFS_KEY = 'cn_cleared_notification_ids';
const SEEN_NOTIFS_KEY = 'cn_seen_notification_ids';

function getClearedIds(): Set<string> {
    try {
        const raw = localStorage.getItem(CLEARED_NOTIFS_KEY);
        return new Set(raw ? JSON.parse(raw) : []);
    } catch {
        return new Set();
    }
}

function persistClearedIds(ids: Set<string>) {
    try {
        localStorage.setItem(CLEARED_NOTIFS_KEY, JSON.stringify([...ids]));
    } catch { /* ignore */ }
}

// circulars already announced on screen; outlives the bell, which remounts on every page
let knownCirculars: { token: string | null; ids: Set<number> } | null = null;

function getSeenIds(): Set<string> {
    try {
        // localStorage: a new tab must not pop up what another tab already showed
        const raw = localStorage.getItem(SEEN_NOTIFS_KEY);
        return new Set(raw ? JSON.parse(raw) : []);
    } catch {
        return new Set();
    }
}

function persistSeenIds(ids: Set<string>) {
    try {
        localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify([...ids].slice(-500)));
    } catch { /* ignore */ }
}

export function IntegratedNotificationBell({ darkNav = false, className }: IntegratedNotificationBellProps) {
    const navigate = useNavigate();
    const location = useLocation();
    const [isOpen, setIsOpen] = useState(false);
    const [announcements, setAnnouncements] = useState<Announcement[]>([]);
    const [coursePlanApprovals, setCoursePlanApprovals] = useState<CourseLessonPlanApprovalBatch[]>([]);
    const [pushItems, setPushItems] = useState<any[]>([]);
    const [pushPerm, setPushPerm] = useState<NotificationPermission>(
        typeof Notification !== 'undefined' ? Notification.permission : 'denied'
    );
    const [loading, setLoading] = useState(true);
    const [clearedIds, setClearedIds] = useState<Set<string>>(getClearedIds);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.register('/sw.js').catch(() => { /* ignore */ });
        }
        if (typeof Notification !== 'undefined') subscribeToPush();
    }, []);

    const enableBrowserPush = async () => {
        if (typeof Notification === 'undefined') return;
        const perm = await Notification.requestPermission();
        setPushPerm(perm);
        if (perm === 'granted' && 'serviceWorker' in navigator) {
            await subscribeToPush();
            const reg = await navigator.serviceWorker.ready.catch(() => null);
            reg?.showNotification('NS-ERP Push Enabled', {
                body: 'You will now receive pending attendance, approval, and alteration alerts.',
            });
        }
    };

    const fetchAnnouncements = async () => {
        try {
            const token = localStorage.getItem('authToken');
            const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

            // Notification lists were emptied at this time: older items stay on their pages, not in the bell
            const clearedRes = await fetch('/api/v1/notifications/cleared-at', { headers }).then((r) => r.json()).catch(() => null);
            const clearedAt = clearedRes?.data ? Date.parse(clearedRes.data) : 0;
            const isNew = (date: string) => !clearedAt || Date.parse(date) > clearedAt;

            // Fetch announcements
            const announcementRes = await fetch('/api/v1/announcements', { headers });
            const announcementResult = await announcementRes.json().catch(() => ({ success: false, message: 'Invalid server response' }));
            if (announcementResult.success) {
                if (knownCirculars?.token === token) {
                    announcementResult.data
                        .filter((a: any) => !knownCirculars!.ids.has(a.id))
                        .forEach((a: any) => toast.info(`New circular: ${a.title}`, { id: `circular-${a.id}` }));
                }
                knownCirculars = { token, ids: new Set(announcementResult.data.map((a: any) => a.id)) };
                setAnnouncements(announcementResult.data.filter((ann: any) => isNew(ann.createdAt)).slice(0, 10).map((ann: any) => ({ ...ann, type: 'announcement' })));
            }

            // Fetch role/user push notifications (pending attendance, corrections, alterations, approvals)
            if (token) {
                try {
                    // opened from a popup (see sw.js): that notification is read
                    const tapped = window.location.hash.match(/^#read-push=(\d+)$/);
                    if (tapped) {
                        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
                        await fetch(`/api/v1/notifications/push/${tapped[1]}/read`, { method: 'PATCH', headers }).catch(() => {});
                    }
                    const pushRes = await fetch('/api/v1/notifications/push', { headers });
                    const pushJson = await pushRes.json().catch(() => ({ success: false }));
                    if (pushJson.success && Array.isArray(pushJson.data)) {
                        setPushItems(pushJson.data);
                        const seen = getSeenIds();
                        const freshUnread = pushJson.data.filter((p: any) => !p.is_read && !seen.has(`push-${p.id}`) && !getClearedIds().has(`push-${p.id}`));
                        if (freshUnread.length > 0 && typeof Notification !== 'undefined' && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
                            const reg = await navigator.serviceWorker.ready.catch(() => null);
                            // A subscribed browser already gets these from the server
                            const serverPush = await reg?.pushManager?.getSubscription().catch(() => null);
                            freshUnread.slice(0, serverPush ? 0 : 3).forEach((p: any) => {
                                reg?.showNotification(p.title, { body: p.message, tag: `push-${p.id}`, data: { url: p.action_url || '/' } });
                                seen.add(`push-${p.id}`);
                            });
                            persistSeenIds(seen);
                        }
                    }
                } catch { /* ignore */ }
            }

            // Fetch course lesson plan approvals if user is department admin
            if (location.pathname.includes('/admin/department-admin')) {
                try {
                    const approvalRes = await fetch('/api/v1/department-admin/academics/course-plans/pending', { headers });
                    const approvalResult = await approvalRes.json().catch(() => ({ success: false, message: 'Invalid server response' }));
                    if (approvalResult.success && approvalResult.data && Array.isArray(approvalResult.data)) {
                        setCoursePlanApprovals(
                            approvalResult.data
                                .filter((batch: any) => isNew(batch.batch_submission_date))
                                .slice(0, 5)
                                .map((batch: any) => ({
                                    ...batch,
                                    type: 'course_plan_approval_batch'
                                }))
                        );
                    }
                } catch (error) {
                    console.error('Error fetching course plan approvals:', error);
                }
            }
        } catch (error) {
            console.error('Error fetching notifications:', error);
        } finally {
            setLoading(false);
        }
    };

    // Navigate to announcements list (detail will show in modal on list page)
    const getAnnouncementsListUrl = () => {
        const pathname = location.pathname;

        if (pathname.includes('/admin/superadmin')) {
            return `/admin/superadmin/announcements`;
        }
        if (pathname.includes('/admin/executive') || pathname.includes('/admin/secretary')) {
            return `/admin/executive/announcements`;
        }
        if (pathname.includes('/admin/academic')) {
            return `/admin/academic/announcements`;
        }
        if (pathname.includes('/admin/department-admin')) {
            return `/admin/department-admin/announcements`;
        }
        if (pathname.includes('/faculty')) {
            return `/faculty/announcements`;
        }
        if (pathname.includes('/student')) {
            return `/student/announcements`;
        }

        if (pathname.includes('/admin/exam-cell')) {
            return `/admin/exam-cell/notifications`;
        }

        // shared pages such as Change Password: /login sends a signed-in person to their own home page
        return `/login`;
    };

    const handleAnnouncementClick = (announcement: Announcement) => {
        // Navigate to announcements list - modal will open on list page
        const url = getAnnouncementsListUrl();
        setIsOpen(false);
        // Navigate with state to indicate which announcement to open
        navigate(url, { state: { openAnnouncementId: announcement.id } });
    };

    // Mark newly fetched notifications as seen (once per session)
    useEffect(() => {
        const seenIds = getSeenIds();
        let changed = false;
        announcements.forEach(a => {
            const key = `ann-${a.id}`;
            if (!seenIds.has(key)) { seenIds.add(key); changed = true; }
        });
        coursePlanApprovals.forEach(b => {
            const key = `batch-${b.batch_id}`;
            if (!seenIds.has(key)) { seenIds.add(key); changed = true; }
        });
        if (changed) persistSeenIds(seenIds);
    }, [announcements, coursePlanApprovals]);

    useEffect(() => {
        fetchAnnouncements();
        // a new circular or alert shows within a minute, without a refresh
        return poll(fetchAnnouncements, 60 * 1000);
    }, []);

    // Close dropdown when clicking outside
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (
                dropdownRef.current &&
                buttonRef.current &&
                !dropdownRef.current.contains(event.target as Node) &&
                !buttonRef.current.contains(event.target as Node)
            ) {
                setIsOpen(false);
            }
        }

        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
            return () => document.removeEventListener("mousedown", handleClickOutside);
        }
    }, [isOpen]);

    // Filter out cleared notifications
    const visibleAnnouncements = announcements.filter(a => !clearedIds.has(`ann-${a.id}`));
    const visibleCoursePlanApprovals = coursePlanApprovals.filter(b => !clearedIds.has(`batch-${b.batch_id}`));
    const visiblePushItems = pushItems.filter(p => !p.is_read && !clearedIds.has(`push-${p.id}`));

    // For dashboard: only count truly new (not yet seen this session) as badge count
    const seenIds = getSeenIds();
    const newAnnCount = visibleAnnouncements.filter(a => !seenIds.has(`ann-${a.id}`) || clearedIds.size === 0).length;
    const newBatchCount = visibleCoursePlanApprovals.filter(b => !seenIds.has(`batch-${b.batch_id}`) || clearedIds.size === 0).length;
    const unreadCount = visibleAnnouncements.length + visibleCoursePlanApprovals.length + visiblePushItems.length;

    const handleClearAll = () => {
        const newCleared = new Set(clearedIds);
        visibleAnnouncements.forEach(a => newCleared.add(`ann-${a.id}`));
        visibleCoursePlanApprovals.forEach(b => newCleared.add(`batch-${b.batch_id}`));
        visiblePushItems.forEach(p => newCleared.add(`push-${p.id}`));
        persistClearedIds(newCleared);
        setClearedIds(newCleared);
        setIsOpen(false);
    };

    return (
        <div className={cn("relative", className)}>
            <motion.button
                ref={buttonRef}
                onClick={() => setIsOpen(!isOpen)}
                whileHover="hover"
                whileTap="tap"
                animate={unreadCount > 0 && !isOpen ? "ringing" : "idle"}
                className={cn(
                    "relative p-2.5 rounded-xl transition-all duration-300 flex items-center justify-center overflow-visible",
                    darkNav
                        ? (unreadCount > 0
                            ? "bg-white/20 hover:bg-white/30 border border-white/30 text-white shadow-sm"
                            : "bg-white/10 hover:bg-white/20 border border-white/10 text-white")
                        : (unreadCount > 0
                            ? "bg-primary/5 hover:bg-primary/10 border border-primary/25 hover:border-primary/45 shadow-[0_0_12px_rgba(59,130,246,0.15)] text-primary"
                            : "bg-transparent hover:bg-accent border border-transparent hover:border-border/60 text-foreground")
                )}
                aria-label="Notifications"
            >
                {/* Glowing ring animation for unread notifications */}
                {unreadCount > 0 && !isOpen && (
                    <motion.div
                        animate={{
                            boxShadow: darkNav
                                ? [
                                    "0 0 0 0px rgba(255, 255, 255, 0.4)",
                                    "0 0 0 8px rgba(255, 255, 255, 0)"
                                ]
                                : [
                                    "0 0 0 0px rgba(59, 130, 246, 0.4)",
                                    "0 0 0 8px rgba(59, 130, 246, 0)"
                                ]
                        }}
                        transition={{
                            duration: 2,
                            repeat: Infinity,
                            ease: "easeInOut"
                        }}
                        className="absolute inset-0 rounded-xl pointer-events-none"
                    />
                )}

                <motion.div variants={bellVariants}>
                    <Bell className={cn(
                        "w-5 h-5 transition-colors duration-300",
                        darkNav
                            ? (unreadCount > 0 ? "text-white fill-white/20" : "text-white")
                            : (unreadCount > 0 ? "text-primary fill-primary/10" : "text-foreground")
                    )} />
                </motion.div>

                {unreadCount > 0 && (
                    <motion.div
                        variants={badgeVariants}
                        initial="initial"
                        animate="animate"
                        className="absolute -top-1 -right-1 flex items-center justify-center pointer-events-none"
                    >
                        {/* Pulse effect behind badge */}
                        <motion.div
                            animate={{
                                scale: [1, 1.8],
                                opacity: [0.6, 0]
                            }}
                            transition={{
                                duration: 1.5,
                                repeat: Infinity,
                                ease: "easeOut"
                            }}
                            className="absolute bg-destructive rounded-full w-4 h-4"
                        />
                        <div className={cn(
                            "relative bg-destructive text-white text-[9px] font-black rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center border-2 shadow-sm",
                            darkNav ? "border-[#511414]" : "border-background"
                        )}>
                            {unreadCount > 9 ? "9+" : unreadCount}
                        </div>
                    </motion.div>
                )}
            </motion.button>

            {/* Mobile Backdrop Overlay */}
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/40 backdrop-blur-xs z-[95] sm:hidden"
                        onClick={() => setIsOpen(false)}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        ref={dropdownRef}
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        transition={{ duration: 0.2 }}
                        className="fixed inset-x-3 top-16 max-w-sm mx-auto sm:max-w-none sm:mx-0 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-card text-foreground border border-border rounded-2xl shadow-2xl z-[110] overflow-hidden"
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between p-4 border-b border-border bg-muted/50 gap-2">
                            <div>
                                <h3 className="font-bold text-foreground">Notifications & Alerts</h3>
                                <p className="text-[10px] text-muted-foreground uppercase font-black tracking-widest">Academic, attendance & approvals</p>
                            </div>
                            <div className="flex items-center gap-1.5">
                                {typeof Notification !== 'undefined' && pushPerm !== 'granted' && (
                                    <button
                                        type="button"
                                        onClick={enableBrowserPush}
                                        className="text-[10px] font-bold px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20"
                                    >
                                        Enable Push
                                    </button>
                                )}
                                <button
                                    onClick={() => setIsOpen(false)}
                                    className="p-1 hover:bg-accent rounded-full transition-colors flex-shrink-0"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Notification List */}
                        <div className="max-h-[400px] overflow-y-auto scrollbar-hide">
                            {loading ? (
                                <div className="p-8 text-center">
                                    <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mx-auto" />
                                </div>
                            ) : visibleAnnouncements.length === 0 && visibleCoursePlanApprovals.length === 0 && visiblePushItems.length === 0 ? (
                                <div className="p-12 text-center">
                                    <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-3">
                                        <Bell className="w-6 h-6 text-muted-foreground" />
                                    </div>
                                    <p className="text-sm font-medium text-foreground">All caught up!</p>
                                    <p className="text-xs text-muted-foreground mt-1">No new circulars or pending approvals.</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-border/40">
                                    {/* Push Alerts (Pending Attendance, Corrections, Alterations, Approvals) */}
                                    {visiblePushItems.map((p) => (
                                        <div
                                            key={`push-${p.id}`}
                                            onClick={async () => {
                                                const token = localStorage.getItem('authToken');
                                                if (token) {
                                                    await fetch(`/api/v1/notifications/push/${p.id}/read`, {
                                                        method: 'PATCH',
                                                        headers: { Authorization: `Bearer ${token}` },
                                                    }).catch(() => {});
                                                }
                                                setPushItems(prev => prev.map(x => x.id === p.id ? { ...x, is_read: true } : x));
                                                setIsOpen(false);
                                                if (p.action_url) navigate(p.action_url);
                                            }}
                                            className="p-4 hover:bg-muted/30 transition-colors cursor-pointer group bg-primary/5"
                                        >
                                            <div className="flex gap-3">
                                                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-primary/15 text-primary">
                                                    <Bell className="w-5 h-5" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <h4 className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-primary">{p.title}</h4>
                                                    <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{p.message}</p>
                                                    <div className="flex items-center justify-between mt-1.5">
                                                        <Badge variant="outline" className="text-[8px] py-0 px-1 font-black uppercase">
                                                            {String(p.category || 'alert').replace(/_/g, ' ')}
                                                        </Badge>
                                                        <ChevronRight className="w-3 h-3 text-muted-foreground" />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    {/* Course Plan Approval Batches */}
                                    {visibleCoursePlanApprovals.map((batch) => (
                                        <div
                                            key={`batch-${batch.batch_id}`}
                                            onClick={() => {
                                                setIsOpen(false);
                                                navigate('/admin/department-admin/course-plan-approvals');
                                            }}
                                            className="p-4 hover:bg-muted/30 transition-colors cursor-pointer group"
                                        >
                                            <div className="flex gap-3">
                                                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-amber-500/10 text-amber-600">
                                                    <BookOpen className="w-5 h-5" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex justify-between items-start mb-1">
                                                        <h4 className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                                                            Course Plan Batch Review
                                                        </h4>
                                                    </div>
                                                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed mb-2">
                                                        <span className="font-semibold">{batch.faculty.Name}</span> • {batch.topics_count} topics • {batch.subject.subject_name}
                                                    </p>
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                                                            <Clock className="w-3 h-3" />
                                                            {new Date(batch.batch_submission_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                            <span className="mx-1">•</span>
                                                            <Badge variant="outline" className="text-[8px] py-0 px-1 font-black uppercase tracking-tighter bg-amber-500/10 text-amber-700">
                                                                Pending
                                                            </Badge>
                                                        </div>
                                                        <ChevronRight className="w-3 h-3 text-muted-foreground group-hover:translate-x-1 transition-transform" />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    {/* Announcements */}
                                    {visibleAnnouncements.map((ann) => (
                                        <div
                                            key={`ann-${ann.id}`}
                                            onClick={() => handleAnnouncementClick(ann)}
                                            className="p-4 hover:bg-muted/30 transition-colors cursor-pointer group"
                                        >
                                            <div className="flex gap-3">
                                                <div className={cn(
                                                    "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                                                    ann.creatorRole === 'superadmin' ? "bg-primary/10 text-primary" : "bg-secondary/10 text-secondary"
                                                )}>
                                                    <Megaphone className="w-5 h-5" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex justify-between items-start mb-1">
                                                        <h4 className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                                                            {ann.title}
                                                        </h4>
                                                    </div>
                                                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed mb-2">
                                                        {ann.message}
                                                    </p>
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                                                            <Clock className="w-3 h-3" />
                                                            {new Date(ann.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                            <span className="mx-1">•</span>
                                                            <Badge variant="outline" className="text-[8px] py-0 px-1 font-black uppercase tracking-tighter">
                                                                {ann.creatorRole}
                                                            </Badge>
                                                        </div>
                                                        <ChevronRight className="w-3 h-3 text-muted-foreground group-hover:translate-x-1 transition-transform" />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-3 border-t border-border bg-muted/20 flex items-center gap-2">
                            <Button
                                variant="ghost"
                                size="sm"
                                className="flex-1 text-xs font-bold gap-2 text-primary hover:bg-primary/5"
                                onClick={() => {
                                    setIsOpen(false);
                                    navigate(getAnnouncementsListUrl());
                                }}
                            >
                                View all notifications
                            </Button>
                            {unreadCount > 0 && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-xs font-bold gap-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/5 flex-shrink-0"
                                    onClick={handleClearAll}
                                    title="Clear all notifications"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Clear all
                                </Button>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
