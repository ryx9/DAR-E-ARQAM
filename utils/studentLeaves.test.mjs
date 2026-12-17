import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatKarachiTime,
  formatLeaveMessageFeedback,
  summarizeLeaveMessages,
  toKarachiTimeInput,
} from './studentLeaves.mjs';

test('Karachi time helpers format timestamptz values accurately in PKT', () => {
  const iso = '2026-11-26T06:54:00+00:00'; // 11:54 AM PKT
  assert.equal(toKarachiTimeInput(iso), '11:54');
  assert.equal(formatKarachiTime(iso), '11:54 AM');
});

test('summarizeLeaveMessages groups queued and sent counts per application and short leave', () => {
  const summary = summarizeLeaveMessages([
    { id: 1, leave_application_id: 'app-1', sent: false },
    { id: 2, leave_application_id: 'app-1', sent: false },
    { id: 3, leave_application_id: 'app-1', sent: true },
    { id: 4, short_leave_id: 'short-1', sent: false },
    { id: 5, short_leave_id: 'short-2', sent: true },
  ]);

  assert.deepEqual(summary.byApplicationId['app-1'], { queuedCount: 2, sentCount: 1 });
  assert.deepEqual(summary.byShortLeaveId['short-1'], { queuedCount: 1, sentCount: 0 });
  assert.deepEqual(summary.byShortLeaveId['short-2'], { queuedCount: 0, sentCount: 1 });
});

test('formatLeaveMessageFeedback summarizes queued, updated, removed, and already sent counts', () => {
  assert.equal(
    formatLeaveMessageFeedback({ queued: 1, updated: 2, removed: 1 }),
    '1 notice queued, 2 queued notices updated, 1 queued notice removed.'
  );
  assert.equal(
    formatLeaveMessageFeedback({ queued: 0, updated: 0, removed: 0, already_sent: true }),
    'Updated (parent notice was already sent earlier).'
  );
  assert.equal(
    formatLeaveMessageFeedback({ queued: 0, updated: 0, removed: 0 }, 'Leave deleted.'),
    'Leave deleted.'
  );
});
