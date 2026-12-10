// Seed demo attendance for every employee on a running instance.
// Usage: BASE_URL=https://your-app node scripts/seed-live-demo.js
// Idempotent: manual punches are keyed by user_id + shift_date.
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@attendance.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'pass123';
const DAYS = parseInt(process.env.SEED_DAYS, 10) || 20;
const DEMO_EMAIL = 'demo@attendance.local';

function dhakaToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
}

function addDays(ymd, delta) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function hhmm(totalMinutes) {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  return data;
}

async function main() {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const token = login.token;
  console.log(`Logged in as ${login.user.name}`);

  // The demo login button on the login page points at this account.
  try {
    await api('/api/admin/users', {
      token,
      method: 'POST',
      body: { name: 'Demo Employee', email: DEMO_EMAIL, password: 'pass123' },
    });
    console.log(`Created demo employee: ${DEMO_EMAIL}`);
  } catch (err) {
    if (!/already exists/i.test(err.message)) throw err;
  }

  const users = (await api('/api/admin/users', { token })).data.filter((u) => u.role === 'employee');
  console.log(`Employees: ${users.map((u) => u.name).join(', ')}`);

  const today = dhakaToday();
  const dates = [];
  for (let offset = DAYS - 1; offset >= 0; offset--) dates.push(addDays(today, -offset));

  let created = 0;
  let skipped = 0;
  for (const user of users) {
    for (const date of dates) {
      // Keep today open for the demo account so a recruiter can try clock-in.
      if (user.email === DEMO_EMAIL && date === today) continue;

      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (weekday === 0 || weekday === 6) continue; // Sat/Sun weekend
      if (Math.random() < 0.1) {
        skipped++;
        continue; // occasional absence
      }

      // Office shift is 20:00 - 05:00 overnight, grace 10 min.
      const inMinutes = 19 * 60 + 55 + Math.floor(Math.random() * 51);
      const outMinutes = 4 * 60 + 40 + Math.floor(Math.random() * 41);

      await api('/api/admin/attendance/punch', {
        token,
        method: 'POST',
        body: {
          user_id: user.id,
          shift_date: date,
          clock_in: hhmm(inMinutes),
          clock_out: hhmm(outMinutes),
          status: inMinutes > 20 * 60 + 10 ? 'LATE' : 'PRESENT',
          reason: 'Demo data seed',
        },
      });
      created++;
    }
  }

  console.log(`Seed done: ${created} attendance records created/updated, ${skipped} absences skipped.`);
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
