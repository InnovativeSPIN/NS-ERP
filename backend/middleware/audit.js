import { models } from '../models/index.js';

const title = (s) => s.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const VERB = { POST: 'Create', PUT: 'Update', PATCH: 'Update', DELETE: 'Delete' };

// Who made the request, as written in the log (the department filter matches on this name)
export const actor = (req) => ({
  user_name: String(req.user?.name || req.user?.Name || (req.user?.firstName ? `${req.user.firstName} ${req.user.lastName || ''}`.trim() : [req.body?.email, req.body?.studentId].find((v) => typeof v === 'string' && v) || 'Unknown')).slice(0, 150),
  role: String((typeof req.user?.role === 'object' ? req.user.role?.role_name || req.user.role?.name : req.user?.role) || '').slice(0, 50),
});

// Records every successful change (and every sign-in attempt). Never blocks or fails a request.
export default function auditTrail(req, res, next) {
  if (!VERB[req.method]) return next();
  const path = req.originalUrl.split('?')[0].replace('/api/v1/', '');
  res.on('finish', () => {
    const login = path === 'auth/login' || path === 'auth/student-login';
    const failed = res.statusCode >= 400;
    if ((failed && !login) || res.locals.audited) return; // audited: the route wrote its own entry
    const last = path.split('/').filter((p) => !/^\d+$/.test(p)).pop() || '';
    const severity = failed || req.method === 'DELETE' || /publish|approve|reject|password|restore/.test(path) ? 'High' : login ? 'Low' : 'Medium';
    models.AuditLog.create({
      // a failed sign-in keeps what was typed: nobody proved who they are
      ...actor(login && !failed ? { user: res.locals.signedIn, body: req.body } : req),
      module: login ? 'Authentication' : title(path.split('/')[0]).slice(0, 80),
      action: login ? (failed ? 'Failed Login' : 'User Login') : `${VERB[req.method]} ${title(last)}`.slice(0, 150),
      details: `${req.method} /api/v1/${path} returned ${res.statusCode}`,
      ip_address: req.ip,
      severity,
    }).catch((err) => console.warn('[audit] not recorded:', err.message));
  });
  next();
}
