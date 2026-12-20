const manilaTimestampFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export function parseHistoryTimestamp(value) {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatManilaHistoryTimestamp(value) {
  const date = parseHistoryTimestamp(value);
  return date ? manilaTimestampFormatter.format(date) : 'Date unavailable';
}

export function getAuditEventTimestamp(event) {
  if (event?.created_date != null && event.created_date !== '') return { field: 'created_date', value: event.created_date };
  if (event?.created_at != null && event.created_at !== '') return { field: 'created_at', value: event.created_at };
  if (event?.createdAt != null && event.createdAt !== '') return { field: 'createdAt', value: event.createdAt };
  return { field: 'created_date', value: null };
}
