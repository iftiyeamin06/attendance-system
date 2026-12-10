// Seed demo attendance data so a fresh deployment never looks empty.
// Runs by default when the database has no attendance; SEED_DEMO=false disables,
// SEED_DEMO=true also backfills an existing database.
const bcrypt = require('bcryptjs');
const { User, AttendanceLog, Setting } = require('../models');
const { localDateStr, deadlineEpoch, addDaysToYmd, formatWeekday } = require('../utils/date');

const DEMO_USERS = [
  { name: 'Demo Employee', email: 'demo@attendance.local' },
  { name: 'Ayesha Rahman', email: 'ayesha.rahman@company.com' },
  { name: 'Farhan Kabir', email: 'farhan.kabir@company.com' },
  { name: 'Nusrat Jahan', email: 'nusrat.jahan@company.com' },
];
const PASSWORD = 'pass123';
const DAYS = 20;

async function seedDemoData() {
  const isEmpty = (await AttendanceLog.count()) === 0;
  // Default: only seed a fresh database, so real data is never touched.
  // SEED_DEMO=true also backfills an existing database.
  if (!isEmpty && process.env.SEED_DEMO !== 'true') return;

  // Only invent demo users on a fresh database; on an existing one the real
  // employees get the demo data instead of a pile of extra fake accounts.
  if (isEmpty) {
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
    const hash = await bcrypt.hash(PASSWORD, saltRounds);
    for (const spec of DEMO_USERS) {
      const [user, created] = await User.findOrCreate({
        where: { email: spec.email },
        defaults: { name: spec.name, email: spec.email, password: hash, role: 'employee' },
      });
      if (created) console.log(`Seed: created demo employee ${spec.email}`);
    }
  }

  await Setting.findOrCreate({
    where: { key: 'office_public_ip' },
    defaults: { value: process.env.OFFICE_PUBLIC_IP || '127.0.0.1' },
  });

  const employees = await User.findAll({ where: { role: 'employee' } });
  const today = localDateStr(new Date());
  const dates = [];
  for (let offset = DAYS - 1; offset >= 0; offset--) dates.push(addDaysToYmd(today, -offset));

  let created = 0;
  for (const user of employees) {
    for (const date of dates) {
      // Keep today open for the demo account so the clock-in button can be tried.
      if (user.email === 'demo@attendance.local' && date === today) continue;

      const weekday = formatWeekday(deadlineEpoch(date, 12, 0));
      if (weekday === 'Saturday' || weekday === 'Sunday') continue;

      const existing = await AttendanceLog.findOne({ where: { userId: user.id, shiftDate: date } });
      if (existing) continue;
      if (Math.random() < 0.1) continue; // occasional absence

      const inMinutes = 19 * 60 + 55 + Math.floor(Math.random() * 51);
      const outMinutes = 4 * 60 + 40 + Math.floor(Math.random() * 41);
      const inHour = Math.floor(inMinutes / 60);
      const inMin = inMinutes % 60;

      await AttendanceLog.create({
        userId: user.id,
        clockInTime: new Date(deadlineEpoch(date, inHour, inMin)),
        clockOutTime: new Date(deadlineEpoch(addDaysToYmd(date, 1), Math.floor(outMinutes / 60), outMinutes % 60)),
        shiftDate: date,
        officeStartSnapshot: '20:00',
        officeEndSnapshot: '05:00',
        ipAddress: '127.0.0.1',
        deviceIdUsed: 'demo-device',
        status: 'VERIFIED',
      });
      created++;
    }
  }

  console.log(`Seed: created ${created} demo attendance records for ${employees.length} employees.`);
}

module.exports = { seedDemoData };
