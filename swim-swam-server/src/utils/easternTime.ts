const easternFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatEasternDateTime(value: Date): string {
  const parts = Object.fromEntries(easternFormatter.formatToParts(value).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function parseEasternDateTime(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error('Enter a valid competition start date and time in Eastern Time.');
  const [, year, month, day, hour, minute] = match;
  const localMillis = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  const local = new Date(localMillis);
  if (local.getUTCFullYear() !== Number(year) || local.getUTCMonth() !== Number(month) - 1 ||
      local.getUTCDate() !== Number(day) || local.getUTCHours() !== Number(hour) ||
      local.getUTCMinutes() !== Number(minute)) {
    throw new Error('Enter a valid competition start date and time in Eastern Time.');
  }

  const offsets = new Set<number>();
  for (const hours of [-36, 0, 36]) {
    const sample = new Date(localMillis + hours * 60 * 60 * 1000);
    const formatted = formatEasternDateTime(sample);
    const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(formatted);
    if (!parts) throw new Error('Unable to determine the Eastern Time offset.');
    const [, y, m, d, h, min] = parts;
    offsets.add(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min)) - sample.getTime());
  }
  const candidates = [...offsets]
    .map((offset) => new Date(localMillis - offset))
    .filter((candidate) => formatEasternDateTime(candidate) === value);
  if (candidates.length === 0) throw new Error('That Eastern time does not exist due to daylight saving time. Choose another time.');
  if (candidates.length > 1) throw new Error('That Eastern time occurs twice due to daylight saving time. Choose another time.');
  return candidates[0];
}
