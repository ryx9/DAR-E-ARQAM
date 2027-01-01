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

const GRADE_WORDS = {
  one: 1,
  first: 1,
  two: 2,
  second: 2,
  three: 3,
  third: 3,
  four: 4,
  fourth: 4,
  five: 5,
  fifth: 5,
  six: 6,
  sixth: 6,
  seven: 7,
  seventh: 7,
  eight: 8,
  eighth: 8,
  nine: 9,
  ninth: 9,
  ten: 10,
  tenth: 10,
  eleven: 11,
  eleventh: 11,
  twelve: 12,
  twelfth: 12,
};

/**
 * Returns a numeric sort rank for a school class name so smaller classes always
 * come first: PG -> Nursery -> Prep/KG -> One (1) .. Twelve (12) -> Hifz -> others.
 */
export function getClassSortRank(className) {
  const raw = String(className || '').trim().toLowerCase();
  if (!raw) return 999;

  if (/\b(pg|play\s*group|playgroup|montessori)\b/.test(raw)) return 0;
  if (/\bnursery\b/.test(raw)) return 1;
  if (/\b(prep|preparatory|kg\s*-?\s*1|kg\s*-?\s*2|kg|kindergarten)\b/.test(raw)) {
    if (/\bkg\s*-?\s*1\b/.test(raw)) return 2.1;
    if (/\bkg\s*-?\s*2\b/.test(raw)) return 2.2;
    return 2;
  }

  for (const [word, grade] of Object.entries(GRADE_WORDS)) {
    if (new RegExp(`\\b${word}\\b`).test(raw)) {
      return 10 + grade;
    }
  }

  const numMatch = raw.match(/(?:^|\b(?:class|grade|std|year)\s*|\b)(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (numMatch) {
    const grade = Number(numMatch[1]);
    if (grade >= 1 && grade <= 12) return 10 + grade;
  }

  if (/\bhifz\b/.test(raw)) return 50;
  return 100;
}

/**
 * Groups and sorts students by class (smallest class first), then alphabetically
 * by student name and DAS/student ID within each class.
 */
export function sortStudentsByClass(students = []) {
  return [...students].sort((a, b) => {
    const classA = String(a?.className || a?.classes?.name || '').trim();
    const classB = String(b?.className || b?.classes?.name || '').trim();

    const rankDiff = getClassSortRank(classA) - getClassSortRank(classB);
    if (rankDiff !== 0) return rankDiff;

    const byClassName = classA.localeCompare(classB, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (byClassName !== 0) return byClassName;

    const idA = Number(a?.class_id);
    const idB = Number(b?.class_id);
    if (Number.isFinite(idA) && Number.isFinite(idB) && idA !== idB) {
      return idA - idB;
    }

    const byStudentName = String(a?.name || '').localeCompare(String(b?.name || ''), undefined, {
      sensitivity: 'base',
    });
    if (byStudentName !== 0) return byStudentName;

    return String(a?.studentid || '').localeCompare(String(b?.studentid || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}
