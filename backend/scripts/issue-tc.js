// Issues Transfer Certificates from the command line: node scripts/issue-tc.js "reason" 921025243042 921024104002
import dotenv from 'dotenv';
dotenv.config();
const { default: connectDB } = await import('../config/db.js');
const { default: initModels } = await import('../models/index.js');
const { StudentTransferHistory } = await import('../models/StudentTransferHistory.model.js');
const { issueTransferCertificate } = await import('../utils/transferCertificate.js');
initModels();
await connectDB();
await StudentTransferHistory.sync();
const [reason, ...ids] = process.argv.slice(2);
for (const registerNo of ids) {
  try {
    const row = await issueTransferCertificate({ registerNo, reason, by: 'System administrator', role: 'superadmin' });
    console.log(registerNo, row.name, '- TC recorded');
  } catch (e) { console.log(registerNo, e.message); }
}
process.exit(0);
