// Moves every subject that is not archived yet into the past records (status "archived"), so the Subjects page
// starts clean for the new semester. Nothing is deleted: marks, attendance and course files keep their subject.
//   node scripts/archive-old-subjects.js          archive all subjects
//   node scripts/archive-old-subjects.js --undo   make them active again
import dotenv from 'dotenv';
dotenv.config();
const { default: connectDB } = await import('../config/db.js');
const { default: initModels, models } = await import('../models/index.js');
initModels();
await connectDB();
const undo = process.argv.includes('--undo');
const [n] = await models.Subject.update(
  { status: undo ? 'active' : 'archived' },
  { where: { status: undo ? 'archived' : { [(await import('sequelize')).Op.ne]: 'archived' } }, hooks: false }
);
console.log(undo ? `${n} subjects made active again` : `${n} subjects moved to past records`);
process.exit(0);
