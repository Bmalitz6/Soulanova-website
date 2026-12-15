const unavailable = 'Unavailable in this build';

export function formatBuildDate(value, locale) {
  if (typeof value !== 'string' || !value.trim()) return unavailable;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return unavailable;

  // ECMA-402 forbids combining dateStyle/timeStyle with timeZoneName. Hermes
  // throws for that combination during render, which can abort app startup.
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    // The installed Android runtime may lack a working locale formatter.
    const [day, time] = date.toISOString().split('T');
    return day + ' ' + time.slice(0, 5) + ' UTC';
  }
}
