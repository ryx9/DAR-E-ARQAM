export const DAILY_ROUND_TOTAL_MARKS = 55;
export const DAILY_ROUND_MONTHLY_MARKS = 220;

export const DAILY_ROUND_CATEGORIES = [
  { key: 'MANNERS', label: 'MANNERS', lines: ['MANNERS'] },
  { key: 'ACADEMICS', label: 'ACADEMICS', lines: ['ACADEMICS'] },
  {
    key: 'DECORATION & MAINTENANCE',
    label: 'DECORATION & MAINTENANCE',
    lines: ['DECORATION &', 'MAINTENANCE'],
  },
];

export const DAILY_ROUND_FORM_ROWS = [
  // MANNERS (7 items x 2 = 14)
  {
    key: 'greetings',
    category: 'MANNERS',
    label: 'Assalam-o-Alaikum / Greetings',
    maxMarks: 2,
    sources: ['student_behaviour', 'discipline'],
  },
  {
    key: 'uniform',
    category: 'MANNERS',
    label: 'Uniform',
    maxMarks: 2,
    sources: ['uniform'],
  },
  {
    key: 'class_discipline',
    category: 'MANNERS',
    label: 'Class Discipline',
    maxMarks: 2,
    sources: ['discipline'],
  },
  {
    key: 'spoken',
    category: 'MANNERS',
    label: 'Spoken',
    maxMarks: 2,
    sources: ['student_behaviour', 'student_response'],
  },
  {
    key: 'alertness',
    category: 'MANNERS',
    label: 'Alertness / Attentiveness',
    maxMarks: 2,
    sources: ['student_response', 'discipline'],
  },
  {
    key: 'confidence',
    category: 'MANNERS',
    label: 'Confidence',
    maxMarks: 2,
    sources: ['student_behaviour', 'student_response'],
  },
  {
    key: 'response',
    category: 'MANNERS',
    label: 'Response',
    maxMarks: 2,
    sources: ['student_response'],
  },

  // ACADEMICS (12 x 2 + 1 x 3 = 27)
  {
    key: 'week_plan',
    category: 'ACADEMICS',
    label: 'Week Plan followed',
    maxMarks: 2,
    sources: ['syllabus_planning', 'timetable'],
  },
  {
    key: 'lesson_planning',
    category: 'ACADEMICS',
    label: 'Lesson Planning',
    maxMarks: 2,
    sources: ['syllabus_planning'],
  },
  {
    key: 'teaching_methodology',
    category: 'ACADEMICS',
    label: 'Teaching methodology and techniques',
    maxMarks: 2,
    sources: ['student_learning', 'syllabus_planning'],
  },
  {
    key: 'av_aids',
    category: 'ACADEMICS',
    label: 'A-V. aids (Charts / Models)',
    maxMarks: 2,
    sources: ['student_learning'],
  },
  {
    key: 'student_involvement',
    category: 'ACADEMICS',
    label: 'Involvement of students',
    maxMarks: 2,
    sources: ['student_response', 'student_behaviour'],
  },
  {
    key: 'student_understanding',
    category: 'ACADEMICS',
    label: 'Performance / understanding of students',
    maxMarks: 2,
    sources: ['student_learning'],
  },
  {
    key: 'encouraging_phrases',
    category: 'ACADEMICS',
    label: 'Encouraging phrases used by the teacher',
    maxMarks: 3,
    sources: ['student_behaviour', 'student_learning'],
  },
  {
    key: 'teacher_personality',
    category: 'ACADEMICS',
    label: 'Personality of the teacher',
    maxMarks: 2,
    sources: ['discipline', 'student_behaviour'],
  },
  {
    key: 'teaching_materials',
    category: 'ACADEMICS',
    label: 'Availability of duster / eraser, markers, teacher-book',
    maxMarks: 2,
    sources: ['timetable', 'syllabus_planning'],
  },
  {
    key: 'whiteboard_presentation',
    category: 'ACADEMICS',
    label: 'Presentation of white board',
    maxMarks: 2,
    sources: ['student_learning', 'syllabus_planning'],
  },
  {
    key: 'nb_condition',
    category: 'ACADEMICS',
    label: 'Condition of N.Bs & W. Bs',
    maxMarks: 2,
    sources: ['books_condition'],
  },
  {
    key: 'nb_checking',
    category: 'ACADEMICS',
    label: 'Checking of N.Bs & W.Bs',
    maxMarks: 2,
    sources: ['book_checking'],
  },
  {
    key: 'nb_rechecking',
    category: 'ACADEMICS',
    label: 'Rechecking of N.Bs & W.Bs',
    maxMarks: 2,
    sources: ['book_rechecking'],
  },

  // DECORATION & MAINTENANCE (7 x 2 = 14)
  {
    key: 'hair_nails',
    category: 'DECORATION & MAINTENANCE',
    label: 'Hair & Nails of students',
    maxMarks: 2,
    sources: ['nails', 'student_cleanliness'],
  },
  {
    key: 'soft_board',
    category: 'DECORATION & MAINTENANCE',
    label: 'Presentation of Soft Board',
    maxMarks: 2,
    sources: ['class_cleanliness'],
  },
  {
    key: 'overall_decoration',
    category: 'DECORATION & MAINTENANCE',
    label: 'Over all Decoration',
    maxMarks: 2,
    sources: ['class_cleanliness'],
  },
  {
    key: 'class_tag',
    category: 'DECORATION & MAINTENANCE',
    label: 'Class tag',
    maxMarks: 2,
    sources: ['class_cleanliness', 'discipline'],
  },
  {
    key: 'sitting_arrangements',
    category: 'DECORATION & MAINTENANCE',
    label: 'Sitting arrangements',
    maxMarks: 2,
    sources: ['discipline', 'class_cleanliness'],
  },
  {
    key: 'classroom_condition',
    category: 'DECORATION & MAINTENANCE',
    label: 'Condition of classroom',
    maxMarks: 2,
    sources: ['class_cleanliness'],
  },
  {
    key: 'attendance_register',
    category: 'DECORATION & MAINTENANCE',
    label: "Maintenance of students' attendance register",
    maxMarks: 2,
    sources: ['attendance_register', 'cms_updates'],
  },
];

const FALLBACK_SUBJECTS = ['English', 'Mathematics', 'Urdu', 'Science', 'Islamiat'];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function isExcludedSubject(name) {
  const cleaned = String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[._-]+/g, ' ');
  if (!cleaned) return true;
  if (cleaned.replace(/\s+/g, '') === 'SVT') return true;
  return /\bSVT\b/.test(cleaned);
}

export function eligibleClassSubjects(assignedSubjects = []) {
  const seen = new Set();
  const result = [];
  for (const item of assignedSubjects) {
    const rawName = typeof item === 'string' ? item : item?.name;
    const name = String(rawName || '').trim();
    if (!name || isExcludedSubject(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result.length ? result : [...FALLBACK_SUBJECTS];
}

export function defaultAcademicSession(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const now = new Date();
  const year = match ? Number(match[1]) : now.getUTCFullYear();
  const month = match ? Number(match[2]) : now.getUTCMonth() + 1;
  return month >= 3 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function splitClassAndSection(className, fallbackSection = '') {
  const raw = String(className || '').trim();
  const dashMatch = /^(.+?)\s*[-–/]\s*([A-Za-z0-9 ]+)$/.exec(raw);
  if (dashMatch) {
    return { classLabel: dashMatch[1].trim(), section: dashMatch[2].trim() };
  }
  const parenMatch = /^(.+?)\s*\(([^)]+)\)$/.exec(raw);
  if (parenMatch) {
    return { classLabel: parenMatch[1].trim(), section: parenMatch[2].trim() };
  }
  return { classLabel: raw, section: String(fallbackSection || '').trim() };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function daysInMonth(year, month1Based) {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function isoDateParts(year, month1Based, day) {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

export function formatDisplayDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(iso || '');
}

/**
 * Splits [startDate, endDate] into per-month 4-week plans:
 * Week 1: days 1..7, Week 2: days 8..14, Week 3: days 15..21, Week 4: days 22..end.
 * Weeks outside [startDate, endDate] are returned as null so the 4-column O.M grid
 * preserves blank trailing/leading columns accurately (e.g. 2nd week -> 2 entries).
 */
export function getMonthWeekPlan(startDate, endDate) {
  if (!startDate || !endDate || startDate > endDate) return [];
  const sMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  const eMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate);
  if (!sMatch || !eMatch) return [];

  let year = Number(sMatch[1]);
  let month = Number(sMatch[2]);
  const endYear = Number(eMatch[1]);
  const endMonth = Number(eMatch[2]);
  const months = [];

  while (year < endYear || (year === endYear && month <= endMonth)) {
    const lastDay = daysInMonth(year, month);
    const bounds = [
      [1, 7],
      [8, 14],
      [15, 21],
      [22, lastDay],
    ];
    const slots = bounds.map(([dStart, dEnd], weekIndex) => {
      const slotStart = isoDateParts(year, month, dStart);
      const slotEnd = isoDateParts(year, month, dEnd);
      const effStart = slotStart > startDate ? slotStart : startDate;
      const effEnd = slotEnd < endDate ? slotEnd : endDate;
      if (effStart > effEnd) return null;
      return {
        weekIndex,
        weekNumber: weekIndex + 1,
        slotStart,
        slotEnd,
        effStart,
        effEnd,
      };
    });

    if (slots.some(Boolean)) {
      months.push({
        monthKey: `${year}-${pad2(month)}`,
        monthLabel: `${MONTH_NAMES[month - 1]} ${year}`,
        shortMonthLabel: MONTH_NAMES[month - 1],
        year,
        month,
        slots,
      });
    }

    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

function hashSeed(input) {
  let h = 2166136261;
  const str = String(input || '');
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed) {
  return (hashSeed(seed) % 10000) / 10000;
}

function listDatesInRange(startIso, endIso) {
  const dates = [];
  let cursor = new Date(`${startIso}T12:00:00Z`);
  const end = new Date(`${endIso}T12:00:00Z`);
  while (cursor <= end) {
    dates.push({
      iso: cursor.toISOString().slice(0, 10),
      dow: cursor.getUTCDay(), // 0 Sun .. 6 Sat
    });
    cursor = new Date(cursor.getTime() + 86400000);
  }
  return dates;
}

function pickWorkingDate(effStart, effEnd, seed) {
  const all = listDatesInRange(effStart, effEnd);
  if (!all.length) return effStart;
  const monToFri = all.filter(d => d.dow >= 1 && d.dow <= 5);
  const pool = monToFri.length ? monToFri : all.filter(d => d.dow !== 0);
  const candidates = pool.length ? pool : all;
  return candidates[hashSeed(seed) % candidates.length].iso;
}

function weekdayName(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
    d.getUTCDay()
  ];
}

function numericRating(value) {
  if (value === null || value === undefined || value === 'na') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

function computeClassBaselineRatings(visits = []) {
  const buckets = {};
  const overallScores = [];
  for (const visit of visits) {
    if (visit?.score != null && Number.isFinite(Number(visit.score))) {
      overallScores.push(Number(visit.score));
    }
    const ratings = visit?.ratings || {};
    for (const [k, v] of Object.entries(ratings)) {
      const n = numericRating(v);
      if (n !== null) {
        (buckets[k] ||= []).push(n);
      }
    }
  }
  const perKey = {};
  for (const [k, arr] of Object.entries(buckets)) {
    perKey[k] = arr.reduce((a, b) => a + b, 0) / arr.length;
  }
  const overall = overallScores.length
    ? overallScores.reduce((a, b) => a + b, 0) / overallScores.length
    : null;
  return { perKey, overall };
}

function roundQuarter(value) {
  return Math.round(Number(value) * 4) / 4;
}

function optimisticMark(rating, maxMarks, seed) {
  // Rating is on a 1..5 scale. Map logically to [1, maxMarks] in 0.25 steps
  // with per-row randomness so marks use .25/.5/.75/integers naturally and never drop below 1.
  const u1 = seededUnit(seed);
  const u2 = seededUnit(`${seed}:q`);
  const jitter = ((u1 + u2) / 2 - 0.5) * (maxMarks === 3 ? 1.1 : 0.72);
  const normalized = (Math.max(1, Math.min(5, rating)) - 1) / 4;
  const raw = 1 + normalized * (maxMarks - 1) + jitter;
  return Math.max(1, Math.min(maxMarks, roundQuarter(raw)));
}

function buildMarksForWeek({ visit, baseline, classId, monthKey, weekIndex, randomSeed = 0 }) {
  const ratings = visit?.ratings || null;
  const visitOverall =
    visit?.score != null && Number.isFinite(Number(visit.score)) ? Number(visit.score) : null;
  const seedPrefix = randomSeed ? `${randomSeed}:` : '';

  // Restrained weekly range: mostly < 50 (cap 45..49.75), very rarely above 50 (50.25..51.5, ~3.5%)
  const capRoll = seededUnit(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:caproll`);
  const allowHighWeek = capRoll >= 0.965;
  const capSteps = hashSeed(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:cap`);
  const weekCap = allowHighWeek
    ? roundQuarter(50.25 + (capSteps % 6) * 0.25) // 50.25 .. 51.5
    : roundQuarter(45 + (capSteps % 20) * 0.25); // 45.0 .. 49.75
  const weekVariance =
    (seededUnit(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:var`) - 0.5) * 0.65;

  const rowEntries = DAILY_ROUND_FORM_ROWS.map(row => {
    const rowJitter =
      (seededUnit(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:${row.key}:jit`) - 0.5) * 0.7;
    let rating = null;
    if (ratings) {
      const vals = row.sources.map(src => numericRating(ratings[src])).filter(v => v !== null);
      if (vals.length) {
        rating = Math.max(
          1,
          Math.min(5, vals.reduce((a, b) => a + b, 0) / vals.length + 0.08 + rowJitter)
        );
      } else if (visitOverall !== null) {
        rating = Math.max(1, Math.min(5, visitOverall + 0.08 + rowJitter));
      }
    }
    if (rating === null) {
      const baseVals = row.sources
        .map(src => baseline.perKey[src])
        .filter(v => typeof v === 'number' && Number.isFinite(v));
      const base = baseVals.length
        ? baseVals.reduce((a, b) => a + b, 0) / baseVals.length
        : (baseline.overall ?? 3.9);
      rating = Math.max(2.6, Math.min(4.85, base + 0.05 + weekVariance + rowJitter));
    }

    const mark = optimisticMark(
      rating,
      row.maxMarks,
      `${seedPrefix}${classId}:${monthKey}:w${weekIndex}:${row.key}`
    );
    const tie = seededUnit(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:${row.key}:ord`);
    return { row, rating, mark, tie };
  });

  let weekTotal = roundQuarter(rowEntries.reduce((sum, entry) => sum + entry.mark, 0));

  // Enforce the per-week ceiling in 0.25 steps without ever dropping any domain below 1
  if (weekTotal > weekCap) {
    const trimOrder = [...rowEntries].sort((a, b) => a.rating - b.rating || a.tie - b.tie);
    let safety = 0;
    while (weekTotal > weekCap && safety < 40) {
      let changed = false;
      for (const entry of trimOrder) {
        if (weekTotal <= weekCap) break;
        if (entry.mark > 1) {
          entry.mark = roundQuarter(entry.mark - 0.25);
          weekTotal = roundQuarter(weekTotal - 0.25);
          changed = true;
        }
      }
      if (!changed) break;
      safety += 1;
    }
  }

  // Keep healthy/extrapolated sheets mostly in 42..49.75, and very rarely 50.25..51.5
  const avgEffectiveRating =
    rowEntries.reduce((sum, entry) => sum + entry.rating, 0) / rowEntries.length;
  const floorSteps = hashSeed(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:flr`);
  let optimisticFloor = 27;
  if (allowHighWeek && avgEffectiveRating >= 3.4) {
    const highRangeSteps = Math.max(1, Math.round((weekCap - 50.25) * 4) + 1);
    optimisticFloor = Math.min(weekCap, roundQuarter(50.25 + (floorSteps % highRangeSteps) * 0.25));
  } else if (avgEffectiveRating >= 3.2) {
    optimisticFloor = Math.min(weekCap, roundQuarter(42 + (floorSteps % 19) * 0.25)); // 42 .. 46.5
  } else if (avgEffectiveRating >= 2.5) {
    optimisticFloor = Math.min(weekCap, roundQuarter(36 + (floorSteps % 16) * 0.25)); // 36 .. 39.75
  }

  if (weekTotal < optimisticFloor) {
    const boostOrder = [...rowEntries].sort((a, b) => b.rating - a.rating || a.tie - b.tie);
    let safety = 0;
    while (weekTotal < optimisticFloor && safety < 40) {
      let changed = false;
      for (const entry of boostOrder) {
        if (weekTotal >= optimisticFloor) break;
        if (entry.mark < entry.row.maxMarks) {
          entry.mark = roundQuarter(entry.mark + 0.25);
          weekTotal = roundQuarter(weekTotal + 0.25);
          changed = true;
        }
      }
      if (!changed) break;
      safety += 1;
    }
  }

  const marksByKey = {};
  for (const entry of rowEntries) {
    marksByKey[entry.row.key] = entry.mark;
  }

  const modelLecture =
    weekTotal >= 46
      ? seededUnit(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:model`) < 0.72
      : seededUnit(`${seedPrefix}${classId}:${monthKey}:w${weekIndex}:model`) < 0.42;

  return { marksByKey, weekTotal, modelLecture };
}

function pickSubjectForWeek({
  visit,
  classId,
  assignedSubjects,
  timetableLessons = [],
  subjectsById = new Map(),
  visitDate,
  monthKey,
  weekIndex,
  randomSeed = 0,
}) {
  if (visit?.subject && !isExcludedSubject(visit.subject)) {
    return String(visit.subject).trim();
  }

  const day = weekdayName(visitDate);
  const scheduledNames = timetableLessons
    .filter(row => String(row.classId) === String(classId) && row.day === day)
    .map(row => subjectsById.get(String(row.subjectId)) || '')
    .filter(name => name && !isExcludedSubject(name))
    .filter(name => assignedSubjects.some(s => s.toLowerCase() === name.toLowerCase()));

  const pool = scheduledNames.length ? [...new Set(scheduledNames)] : assignedSubjects;
  const seedPrefix = randomSeed ? `${randomSeed}:` : '';
  const offset = hashSeed(`${seedPrefix}${classId}:${monthKey}`) % pool.length;
  return pool[(offset + weekIndex) % pool.length];
}

export function recalculateSheetTotals(sheet) {
  let obtainedMarksTotal = 0;
  let activeWeeksCount = 0;
  const weeks = (sheet.weeks || []).map(week => {
    if (!week) return null;
    const weekTotal = roundQuarter(
      DAILY_ROUND_FORM_ROWS.reduce((sum, row) => sum + Number(week.marksByKey?.[row.key] ?? 0), 0)
    );
    obtainedMarksTotal = roundQuarter(obtainedMarksTotal + weekTotal);
    activeWeeksCount += 1;
    return { ...week, weekTotal };
  });
  return {
    ...sheet,
    weeks,
    activeWeeksCount,
    activeMarksPossible: activeWeeksCount * DAILY_ROUND_TOTAL_MARKS,
    obtainedMarksTotal,
  };
}

export function buildAdminDailyRoundSheets({
  classes = [],
  visits = [],
  priorVisits = [],
  classSubjects = {},
  timetableLessons = [],
  subjectsCatalog = [],
  startDate,
  endDate,
  session,
  observerName = '',
  defaultSection = '',
  randomSeed = 0,
}) {
  const monthPlans = getMonthWeekPlan(startDate, endDate);
  if (!monthPlans.length || !classes.length) return [];

  const seedPrefix = randomSeed ? `${randomSeed}:` : '';
  const resolvedSession = session || defaultAcademicSession(endDate);
  const subjectsById = new Map(
    (subjectsCatalog || []).map(item => [String(item.id), String(item.name || '').trim()])
  );

  // Group all visits (range + prior) by class_id for baseline calculation
  const allVisitsByClass = new Map();
  for (const v of [...(priorVisits || []), ...(visits || [])]) {
    const cid = String(v.class_id);
    if (!allVisitsByClass.has(cid)) allVisitsByClass.set(cid, []);
    allVisitsByClass.get(cid).push(v);
  }

  const rangeVisitsByClass = new Map();
  for (const v of visits || []) {
    const cid = String(v.class_id);
    if (!rangeVisitsByClass.has(cid)) rangeVisitsByClass.set(cid, []);
    rangeVisitsByClass.get(cid).push(v);
  }

  const sheets = [];
  for (const monthPlan of monthPlans) {
    for (const cls of classes) {
      const cid = String(cls.id);
      const assigned = eligibleClassSubjects(classSubjects[cid] || []);
      const classRangeVisits = rangeVisitsByClass.get(cid) || [];
      const baseline = computeClassBaselineRatings(allVisitsByClass.get(cid) || []);
      const { classLabel, section } = splitClassAndSection(cls.name, defaultSection);

      const weeks = monthPlan.slots.map(slot => {
        if (!slot) return null;

        // Find real visits for this class inside this week's active window
        const matches = classRangeVisits
          .filter(v => v.visit_date >= slot.effStart && v.visit_date <= slot.effEnd)
          .sort(
            (a, b) =>
              Number(b.score || 0) - Number(a.score || 0) ||
              String(b.visit_date).localeCompare(String(a.visit_date))
          );

        const chosenVisit = matches[0] || null;
        const visitDate = chosenVisit
          ? chosenVisit.visit_date
          : pickWorkingDate(
              slot.effStart,
              slot.effEnd,
              `${seedPrefix}${cid}:${monthPlan.monthKey}:w${slot.weekIndex}`
            );

        const subject = pickSubjectForWeek({
          visit: chosenVisit,
          classId: cid,
          assignedSubjects: assigned,
          timetableLessons,
          subjectsById,
          visitDate,
          monthKey: monthPlan.monthKey,
          weekIndex: slot.weekIndex,
          randomSeed,
        });

        const { marksByKey, weekTotal, modelLecture } = buildMarksForWeek({
          visit: chosenVisit,
          baseline,
          classId: cid,
          monthKey: monthPlan.monthKey,
          weekIndex: slot.weekIndex,
          randomSeed,
        });

        return {
          weekIndex: slot.weekIndex,
          weekNumber: slot.weekNumber,
          source: chosenVisit ? 'recorded' : 'extrapolated',
          visitDate,
          visitDateDisplay: formatDisplayDate(visitDate),
          subject,
          modelLecture,
          marksByKey,
          weekTotal,
          sourceRoundId: chosenVisit?.id ?? null,
        };
      });

      const activeWeeks = weeks.filter(Boolean);
      const obtainedMarksTotal = activeWeeks.reduce((sum, w) => sum + w.weekTotal, 0);

      sheets.push({
        id: `${monthPlan.monthKey}:${cid}`,
        monthKey: monthPlan.monthKey,
        monthLabel: monthPlan.shortMonthLabel,
        fullMonthLabel: monthPlan.monthLabel,
        session: resolvedSession,
        classId: cls.id,
        className: cls.name,
        classLabel,
        section,
        observerName: String(observerName || '').trim(),
        totalMarksPossible: DAILY_ROUND_MONTHLY_MARKS,
        activeMarksPossible: activeWeeks.length * DAILY_ROUND_TOTAL_MARKS,
        obtainedMarksTotal,
        activeWeeksCount: activeWeeks.length,
        availableSubjects: assigned,
        weeks,
      });
    }
  }

  return sheets;
}
