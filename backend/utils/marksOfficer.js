// Who reviews and publishes internal marks besides the super admin: Mr. K. Ganesh, from their own staff login.
const OFFICERS = ['ganesh@nscet.org'];
export const isMarksOfficer = (user) => OFFICERS.includes(String(user?.email || '').toLowerCase());
