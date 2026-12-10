import { useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/hooks/useLiveData';

/**
 * The semester and year saved at sign-in go out of date when the student is promoted (or a promotion
 * is undone). Read them again when the portal opens and when the student comes back to the window.
 */
export function useCurrentSemester() {
  const { user, updateUserData } = useAuth();

  useEffect(() => {
    if (user?.role !== 'student') return;
    const sync = () => {
      api('/students/me/profile').then(({ data }) => {
        const semester = Number(data.semester);
        const year = Number(data.year) || Math.ceil(semester / 2);
        if (semester && (Number(user.semester) !== semester || Number(user.year) !== year)) updateUserData({ semester, year });
      }).catch(() => {});
    };
    sync();
    window.addEventListener('focus', sync);
    return () => window.removeEventListener('focus', sync);
  }, [user?.role, user?.semester, user?.year]);
}
