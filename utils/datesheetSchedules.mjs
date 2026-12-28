export function emptyPaperRow() {
  return { subject: '', test_name: '', date: '', ids: {} };
}

export function createScheduleTrack(overrides = {}) {
  return {
    key: overrides.key || `track-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    id: overrides.id ?? null,
    label: overrides.label || 'Schedule 1',
    classIds: Array.isArray(overrides.classIds) ? [...overrides.classIds] : [],
    rows:
      Array.isArray(overrides.rows) && overrides.rows.length
        ? overrides.rows.map(row => ({
            subject: row.subject || '',
            test_name: row.test_name || '',
            date: row.date || '',
            ids: row.ids ? { ...row.ids } : {},
          }))
        : [emptyPaperRow()],
  };
}

export function sortPaperRows(rows = []) {
  return [...rows].sort((a, b) => {
    const byDate = String(a.date || '').localeCompare(String(b.date || ''));
    if (byDate !== 0) return byDate;
    return String(a.subject || '').localeCompare(String(b.subject || ''));
  });
}

export function getValidRows(rows = []) {
  return sortPaperRows(rows.filter(row => row.subject && row.date));
}

export function getAvailableSubjectsForClasses(classIds = [], classSubjects = {}) {
  if (!classIds.length) return [];
  const firstList = classSubjects[classIds[0]] || classSubjects[String(classIds[0])] || [];
  const names = [];
  const seen = new Set();
  for (const item of firstList) {
    const name = typeof item === 'string' ? item : item?.name;
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const inAll = classIds.every(classId => {
      const list = classSubjects[classId] || classSubjects[String(classId)] || [];
      return list.some(entry => (typeof entry === 'string' ? entry : entry?.name) === name);
    });
    if (inAll) names.push(name);
  }
  return names;
}

export function getAllSelectedClassIds(schedules = []) {
  const seen = new Set();
  const result = [];
  for (const track of schedules) {
    for (const classId of track.classIds || []) {
      const key = String(classId);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(classId);
    }
  }
  return result;
}

export function getClassScheduleMap(schedules = []) {
  const map = {};
  for (const track of schedules) {
    const valid = getValidRows(track.rows);
    for (const classId of track.classIds || []) {
      map[String(classId)] = valid;
    }
  }
  return map;
}

export function getScheduleForClass(schedules = [], classId) {
  const key = String(classId);
  const track = schedules.find(item => (item.classIds || []).some(id => String(id) === key));
  return track ? getValidRows(track.rows) : [];
}

export function getExamDateRange(schedules = []) {
  const dates = [];
  for (const track of schedules) {
    for (const row of getValidRows(track.rows)) {
      dates.push(row.date);
    }
  }
  dates.sort();
  return {
    start: dates[0] || '',
    end: dates.at(-1) || '',
    count: dates.length,
  };
}

export function getScheduleCounts(schedules = []) {
  let totalPapers = 0;
  let validPapers = 0;
  let classPapers = 0;
  for (const track of schedules) {
    const rows = track.rows || [];
    const valid = getValidRows(rows);
    totalPapers += rows.length;
    validPapers += valid.length;
    classPapers += valid.length * (track.classIds?.length || 0);
  }
  return {
    trackCount: schedules.length,
    totalPapers,
    validPapers,
    classPapers,
    complete: schedules.length > 0 && validPapers === totalPapers && validPapers > 0,
  };
}

export function findScheduleClassConflicts(schedules = []) {
  const byClass = new Map();
  for (let i = 0; i < schedules.length; i += 1) {
    const track = schedules[i];
    const label = String(track.label || '').trim() || `Schedule ${i + 1}`;
    for (const classId of track.classIds || []) {
      const key = String(classId);
      const entry = byClass.get(key) || { classId, scheduleKeys: [], scheduleLabels: [] };
      if (!entry.scheduleKeys.includes(track.key)) {
        entry.scheduleKeys.push(track.key);
        entry.scheduleLabels.push(label);
      }
      byClass.set(key, entry);
    }
  }
  return [...byClass.values()].filter(entry => entry.scheduleKeys.length > 1);
}

export function validateSchedules(schedules = [], classSubjects = {}, classNamesById = {}) {
  if (!schedules.length) {
    return 'Add at least one datesheet schedule.';
  }
  const conflicts = findScheduleClassConflicts(schedules);
  if (conflicts.length) {
    const details = conflicts
      .map(conflict => {
        const className = classNamesById[String(conflict.classId)] || `Class ${conflict.classId}`;
        return `${className} (${conflict.scheduleLabels.join(' & ')})`;
      })
      .join(', ');
    return `Each class can only belong to one schedule inside the same examination period. Duplicate: ${details}.`;
  }
  for (let i = 0; i < schedules.length; i += 1) {
    const track = schedules[i];
    const name = String(track.label || '').trim() || `Schedule ${i + 1}`;
    if (!String(track.label || '').trim()) {
      return `Give Schedule ${i + 1} a label.`;
    }
    if (!track.classIds?.length) {
      return `Select at least one class for "${name}".`;
    }
    const rows = track.rows || [];
    const valid = getValidRows(rows);
    if (!valid.length || valid.length !== rows.length) {
      return `Complete every paper row in "${name}".`;
    }
    for (const row of valid) {
      const missing = track.classIds.some(classId => {
        const list = classSubjects[classId] || classSubjects[String(classId)] || [];
        return !list.some(
          entry => (typeof entry === 'string' ? entry : entry?.name) === row.subject
        );
      });
      if (missing) {
        return `Subject "${row.subject}" in "${name}" must be assigned to every class in that schedule. Move classes with different subjects into their own schedule.`;
      }
    }
  }
  return '';
}

function buildRowsFromTests(tests = [], reuse = false) {
  const unique = new Map();
  for (const test of tests) {
    if (!test) continue;
    const key = JSON.stringify([test.subject || '', test.test_name || '', test.date || '']);
    const paper = unique.get(key) || {
      subject: test.subject || '',
      test_name: test.test_name || '',
      date: test.date || '',
      ids: {},
    };
    if (!reuse && test.class_id != null && test.id != null) {
      paper.ids[test.class_id] = test.id;
    }
    unique.set(key, paper);
  }
  const rows = sortPaperRows([...unique.values()]);
  return rows.length ? rows : [emptyPaperRow()];
}

export function reconstructSchedulesFromBatch(data, reuse = false) {
  const savedSchedules = [...(data?.datesheet_batch_schedules || [])].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || Number(a.id) - Number(b.id)
  );
  const classLinks = data?.datesheet_batch_classes || [];
  const testLinks = data?.datesheet_batch_tests || [];

  if (savedSchedules.length) {
    return {
      schedules: savedSchedules.map((schedule, index) => {
        const classIds = classLinks
          .filter(row => String(row.schedule_id) === String(schedule.id))
          .map(row => row.class_id);
        const tests = testLinks
          .filter(row => String(row.schedule_id) === String(schedule.id))
          .map(row => row.tests)
          .filter(Boolean);
        return createScheduleTrack({
          key: `loaded-${schedule.id}-${index}`,
          id: reuse ? null : schedule.id,
          label: schedule.label || `Schedule ${index + 1}`,
          classIds,
          rows: buildRowsFromTests(tests, reuse),
        });
      }),
      testType: testLinks.map(row => row.tests?.test_type).find(Boolean) || 'Terminal-1',
    };
  }

  // Legacy fallback: group classes by their exact paper signature so classes with
  // different dates/subjects never collapse into one broken schedule.
  const testsByClass = new Map();
  for (const row of testLinks) {
    const test = row.tests;
    if (!test) continue;
    const key = String(test.class_id);
    const list = testsByClass.get(key) || [];
    list.push(test);
    testsByClass.set(key, list);
  }

  const groups = new Map();
  for (const row of classLinks) {
    const classId = row.class_id;
    const classTests = sortPaperRows(testsByClass.get(String(classId)) || []);
    const sig = JSON.stringify(
      classTests.map(test => [test.subject || '', test.test_name || '', test.date || ''])
    );
    const group = groups.get(sig) || { classIds: [], tests: [] };
    group.classIds.push(classId);
    group.tests.push(...classTests);
    groups.set(sig, group);
  }

  const groupList = [...groups.values()];
  if (!groupList.length) {
    return {
      schedules: [createScheduleTrack({ label: 'Schedule 1' })],
      testType: 'Terminal-1',
    };
  }

  return {
    schedules: groupList.map((group, index) =>
      createScheduleTrack({
        key: `legacy-${index}`,
        id: null,
        label: groupList.length === 1 ? 'Default schedule' : `Schedule ${index + 1}`,
        classIds: group.classIds,
        rows: buildRowsFromTests(group.tests, reuse),
      })
    ),
    testType: testLinks.map(row => row.tests?.test_type).find(Boolean) || 'Terminal-1',
  };
}
