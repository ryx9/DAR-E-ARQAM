const KARACHI_TZ = 'Asia/Karachi';

export function toKarachiTimeInput(value) {
  if (!value) return '10:00';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '10:00';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: KARACHI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find(p => p.type === 'hour')?.value || '10';
  const minute = parts.find(p => p.type === 'minute')?.value || '00';
  return `${hour === '24' ? '00' : hour}:${minute}`;
}

export function formatKarachiTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return String(value);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: KARACHI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function summarizeLeaveMessages(messages = []) {
  const byApplicationId = {};
  const byShortLeaveId = {};

  for (const msg of messages || []) {
    if (!msg) continue;
    const isSent = msg.sent === true;
    if (msg.leave_application_id) {
      const entry = (byApplicationId[msg.leave_application_id] ||= {
        queuedCount: 0,
        sentCount: 0,
      });
      if (isSent) entry.sentCount += 1;
      else entry.queuedCount += 1;
    }
    if (msg.short_leave_id) {
      const entry = (byShortLeaveId[msg.short_leave_id] ||= {
        queuedCount: 0,
        sentCount: 0,
      });
      if (isSent) entry.sentCount += 1;
      else entry.queuedCount += 1;
    }
  }

  return { byApplicationId, byShortLeaveId };
}

export function formatLeaveMessageFeedback(result, fallback = 'Record saved.') {
  if (!result || typeof result !== 'object') return fallback;
  const queued = Number(result.queued || 0);
  const updated = Number(result.updated || 0);
  const removed = Number(result.removed || 0);
  const alreadySent = result.already_sent === true || Number(result.already_sent || 0) > 0;

  const parts = [];
  if (queued > 0) parts.push(`${queued} notice${queued === 1 ? '' : 's'} queued`);
  if (updated > 0) parts.push(`${updated} queued notice${updated === 1 ? '' : 's'} updated`);
  if (removed > 0) parts.push(`${removed} queued notice${removed === 1 ? '' : 's'} removed`);

  if (parts.length > 0) {
    return `${parts.join(', ')}.`;
  }
  if (alreadySent) {
    return 'Updated (parent notice was already sent earlier).';
  }
  return fallback;
}
