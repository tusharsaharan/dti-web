const DAY = 86_400_000;
const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function calendarDate(value, timezone) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!m) return null;
  const [, year, month, day, hour = '00', minute = '00', second = '00', utc] = m;
  const fields = [Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)];
  if (utc) return Date.UTC(...fields);
  if (!timezone) return new Date(...fields).getTime();
  const desired = Date.UTC(...fields);
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    let timestamp = desired;
    for (let i = 0; i < 3; i++) {
      const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, Number(value)]));
      const observed = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
      timestamp += desired - observed;
    }
    return timestamp;
  } catch {
    return null;
  }
}

function readField(lines, key) {
  const pattern = new RegExp(`^${key}(?:;([^:]*))?:(.*)$`, 'i');
  return lines.map((line) => pattern.exec(line)).find(Boolean)?.slice(1) ?? [];
}

const zoneFrom = (params = '') => /(?:^|;)TZID="?([^;"]+)/i.exec(params)?.[1];
const unescapeSummary = (value) => (value ?? 'Scheduled focus')
  .replace(/\\[nN]/g, ' ').replace(/\\([,;\\])/g, '$1').trim().slice(0, 100) || 'Scheduled focus';

export function importCalendar(text, now = Date.now()) {
  if (typeof text !== 'string' || text.length > 2_000_000 || !/^BEGIN:VCALENDAR\s*$/mi.test(text)) {
    throw new Error('Choose a valid .ics file under 2 MB.');
  }
  const events = [];
  let skipped = 0;
  const horizon = now + DAY * 90;
  for (const block of text.replace(/\r?\n[ \t]/g, '').matchAll(/^BEGIN:VEVENT\s*\r?\n([\s\S]*?)^END:VEVENT\s*$/gmi)) {
    const lines = block[1].split(/\r?\n/);
    const [startParams, startValue] = readField(lines, 'DTSTART');
    const [endParams, endValue] = readField(lines, 'DTEND');
    const start = calendarDate(startValue, zoneFrom(startParams));
    const end = calendarDate(endValue, zoneFrom(endParams));
    const [, status] = readField(lines, 'STATUS');
    const [, titleValue] = readField(lines, 'SUMMARY');
    const [, rule] = readField(lines, 'RRULE');
    const [, override] = readField(lines, 'RECURRENCE-ID');
    if (status?.toUpperCase() === 'CANCELLED' || start === null || end === null ||
        end <= start || !startValue.includes('T') || override) {
      skipped++;
      continue;
    }
    const title = unescapeSummary(titleValue);
    if (!rule) {
      if (end > now && start <= horizon) events.push({ title, start, end });
      continue;
    }
    const fields = Object.fromEntries(rule.toUpperCase().split(';').map((field) => field.split('=')));
    if (!['DAILY', 'WEEKLY'].includes(fields.FREQ) ||
        Object.keys(fields).some((key) => !['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'COUNT', 'WKST'].includes(key)) ||
        fields.WKST && fields.WKST !== 'MO' || lines.some((line) => /^(?:EXDATE|RDATE)(?:;|:)/i.test(line))) {
      skipped++;
      continue;
    }
    const interval = Math.max(1, Number.parseInt(fields.INTERVAL, 10) || 1);
    const count = Math.max(1, Number.parseInt(fields.COUNT, 10) || 10_000);
    const until = fields.UNTIL ? calendarDate(fields.UNTIL, zoneFrom(startParams)) : horizon;
    const dates = /^\d{8}/.exec(startValue)[0];
    const dayZero = Date.UTC(+dates.slice(0, 4), +dates.slice(4, 6) - 1, +dates.slice(6));
    const weekShift = (new Date(dayZero).getUTCDay() + 6) % 7;
    const onDays = fields.BYDAY?.split(',') ?? [weekdays[new Date(dayZero).getUTCDay()]];
    let seen = 0;
    // Rebuild each date with its original local time so repeated events survive DST transitions.
    for (let i = 0; i < 20_000 && seen < count && events.length < 250; i++) {
      const date = new Date(dayZero + i * DAY);
      if (date.getTime() > horizon + DAY || until === null) break;
      const eligible = fields.FREQ === 'DAILY' ? i % interval === 0 &&
        (!fields.BYDAY || onDays.includes(weekdays[date.getUTCDay()])) :
        Math.floor((i + weekShift) / 7) % interval === 0 && onDays.includes(weekdays[date.getUTCDay()]);
      if (!eligible) continue;
      const dayPart = date.toISOString().slice(0, 10).replaceAll('-', '');
      const occurrence = calendarDate(dayPart + startValue.slice(8), zoneFrom(startParams));
      if (occurrence === null || occurrence > until || occurrence > horizon) break;
      seen++;
      const finish = occurrence + end - start;
      if (finish > now) events.push({ title, start: occurrence, end: finish });
    }
  }
  return {
    events: events.sort((a, b) => a.start - b.start).slice(0, 250),
    skipped: skipped + Math.max(0, events.length - 250),
  };
}

export const focusWindow = (events, now, skipped) =>
  events.find(({ id, start, end }) => !skipped.includes(id) && start <= now && now < end) ?? null;

export function createVolumeGate() {
  let pending = null;
  let canceled = 0;
  const reset = () => { pending = null; canceled = 0; };
  return {
    reset,
    cancel() {
      if (pending) canceled = pending.direction;
      pending = null;
    },
    step({ now, db, level, min, max, visible }) {
      const clamp = (value) => Math.min(max, Math.max(min, value));
      const target = Math.round(clamp(min + (db - 38) / 40 * (max - min)));
      const reference = 38 + (level - min) / Math.max(1, max - min) * 40;
      const direction = level < min || level > max || Math.abs(db - reference) >= 10 ? Math.sign(target - level) : 0;
      if (!direction) { reset(); return null; }
      if (direction === canceled) return null;
      canceled = 0;
      if (!pending || pending.direction !== direction || pending.level !== level ||
          pending.visible !== visible || now - pending.observed > 2500) {
        pending = { start: now, observed: now, direction, level, target, visible };
        return null;
      }
      pending.observed = now;
      pending.target = direction > 0 ? Math.min(pending.target, target) : Math.max(pending.target, target);
      const elapsed = now - pending.start;
      if (elapsed >= 5000) {
        const result = { target: pending.target, apply: true };
        reset();
        return result;
      }
      return visible && elapsed >= 1000 ? { target: pending.target, seconds: Math.ceil((5000 - elapsed) / 1000) } : null;
    },
  };
}
