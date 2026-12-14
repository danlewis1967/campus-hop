const pad = (n: number) => String(n).padStart(2, '0');

export const toDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const toMoment = (d: Date) => `${toDate(d)}T${toTime(d)}`;
/** Parse a date or moment as local time. */
export const parse = (s: string) => {
  const [date, time = '00:00'] = s.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
};
export const today = () => toDate(new Date());
export const addDays = (date: string, n: number) => {
  const d = parse(date);
  d.setDate(d.getDate() + n);
  return toDate(d);
};
export const addMinutes = (moment: string, n: number) => toMoment(new Date(parse(moment).getTime() + n * 60000));
export const minutesBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 60000);
export const weekday = (date: string) => ((parse(date).getDay() + 6) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const mondayOf = (date: string) => addDays(date, -weekday(date));
export const range = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 800; d = addDays(d, 1)) out.push(d);
  return out;
};
export const nice = (date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  parse(date).toLocaleDateString('en-GB', opts);
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
