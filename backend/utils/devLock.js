// Closes the ERP to faculty (HODs and support staff included) and students while work is going on.
// It opens by itself at UNTIL. Admin accounts and the principal are never locked.
export const UNTIL = new Date('2027-01-02T19:00:00+05:30');
const ALLOWED = ['hodcse@nscet.org', 'hodit@nscet.org', 'libraryhod@nscet.org', 'geethac@nscet.org', 'physicalhod@nscet.org', 'examcell@nscet.org', '921025104005'];
const MESSAGE = 'NS-ERP is under development today (02-01-2027). Faculty and students cannot sign in or use the ERP today. Please come back tomorrow.';

/** The banner text while the lock is on, else null. */
export const lockNotice = (now = new Date()) => (now < UNTIL ? MESSAGE : null);

/** The reason this student or faculty record may not use the ERP now, or null. */
export const lockedOut = (person, now = new Date()) => {
  const isStudent = Boolean(person?.studentId);
  const isStaff = Boolean(person?.faculty_id) && ![3, 4].includes(person.role_id);
  if (!isStudent && !isStaff) return null;
  const ids = (isStudent ? [person.studentId, person.rollNumber] : [person.email]).map((x) => String(x || '').trim().toLowerCase());
  return ids.some((x) => ALLOWED.includes(x)) ? null : lockNotice(now);
};
