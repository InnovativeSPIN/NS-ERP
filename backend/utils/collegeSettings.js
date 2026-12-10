// College rules the super admin can change from the app. The values here apply until someone saves others.
import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';
import ErrorResponse from './errorResponse.js';

export const CollegeSetting = sequelize.define('CollegeSetting', {
  name: { type: DataTypes.STRING(40), primaryKey: true },
  value: { type: DataTypes.TEXT, allowNull: false },
  changedBy: { type: DataTypes.STRING(150) },
}, { tableName: 'college_settings', timestamps: true });

// For each teaching hour: when it begins, until when staff mark freely, until when the HOD may permit
const hours = (rows) => rows.map(([start, deadline, cutoff]) => ({ start, deadline, cutoff }));

const DEFAULTS = {
  percentages: { minimum: 80, medical: 75, condonation: 65 },
  timings: {
    // first and second years (lunch after the 4th hour)
    junior: hours([['09:30', '10:00', '10:30'], ['10:20', '13:00', '13:30'], ['11:40', '13:00', '13:30'], ['12:30', '13:00', '13:30'],
      ['14:05', '14:30', '14:50'], ['14:55', '16:30', '17:00'], ['16:00', '16:30', '17:00']]),
    // third and fourth years (lunch after the 3rd hour)
    senior: hours([['09:30', '10:00', '10:30'], ['10:20', '12:05', '12:35'], ['11:30', '12:05', '12:35'], ['13:10', '13:40', '14:10'],
      ['14:00', '14:30', '14:50'], ['15:10', '16:30', '17:00'], ['16:00', '16:30', '17:00']]),
  },
};

let current = structuredClone(DEFAULTS);
export const settings = () => current;

export const loadSettings = async () => {
  const next = structuredClone(DEFAULTS);
  for (const row of await CollegeSetting.findAll()) {
    if (row.name in next) next[row.name] = JSON.parse(row.value);
  }
  current = next;
};

const percent = (value) => Number.isInteger(value) && value >= 0 && value <= 100;
const clock = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const CHECK = {
  percentages: (input) => {
    const value = { minimum: Number(input.minimum), medical: Number(input.medical), condonation: Number(input.condonation) };
    if (!Object.values(value).every(percent)) throw new ErrorResponse('Percentages must be whole numbers from 0 to 100', 400);
    if (!(value.condonation <= value.medical && value.medical <= value.minimum)) {
      throw new ErrorResponse('Condonation cannot be above the medical minimum, and that cannot be above the normal minimum', 400);
    }
    return value;
  },
  timings: (input) => Object.fromEntries(['junior', 'senior'].map((group) => {
    const rows = input[group];
    if (!Array.isArray(rows) || rows.length !== DEFAULTS.timings[group].length) throw new ErrorResponse('Give the times of all seven hours', 400);
    return [group, rows.map(({ start, deadline, cutoff }, index) => {
      if (![start, deadline, cutoff].every(clock) || !(start < deadline && deadline <= cutoff)) {
        throw new ErrorResponse(`Hour ${index + 1}: the start must come first, then the deadline, then the cut-off`, 400);
      }
      return { start, deadline, cutoff };
    })];
  })),
};

export const saveSettings = async (input, changedBy) => {
  const changes = Object.keys(CHECK).filter((name) => input[name]).map((name) => [name, CHECK[name](input[name])]);
  if (!changes.length) throw new ErrorResponse('Nothing to save', 400);
  for (const [name, value] of changes) {
    await CollegeSetting.upsert({ name, value: JSON.stringify(value), changedBy: String(changedBy).slice(0, 150) });
  }
  await loadSettings();
  return current;
};
