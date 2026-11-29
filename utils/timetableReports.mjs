import { DAYS, colorFor, slotIncludes, timetableRows } from './timetable.mjs';

export function reportOptions(plan, classes = [], teachers = []) {
  const rows = timetableRows(plan);
  const classIds = new Set(rows.map(r => r.classId));
  const teacherIds = new Set(rows.flatMap(r => r.teacherIds.map(String)));
  return {
    classes: classes.filter(c => classIds.has(String(c.id))),
    teachers: teachers.filter(t => teacherIds.has(String(t.id))),
  };
}

export function buildReports(
  plan,
  {
    classes = [],
    teachers = [],
    subjects = [],
    mode,
    classIds,
    teacherIds,
    colorMode,
    includeFreeTeachers = false,
  } = {}
) {
  const options = reportOptions(plan, classes, teachers);
  const chosen = options.classes.filter(c => classIds == null || classIds.includes(String(c.id)));
  const subjectNames = new Map(subjects.map(s => [String(s.id), s.name]));
  const staffNames = new Map(teachers.map(t => [String(t.id), t.name]));

  /** Build a cell with structured `parts` for rich PDF rendering. */
  const cell = (slot, c) => {
    const lesson = slot.lessons?.[c.id];
    if (!slotIncludes(slot, c.id))
      return { text: '—', parts: [{ text: '—', style: 'normal' }] };
    if (!lesson) {
      const label = slot.kind === 'break' ? 'Break' : 'Free';
      return { text: label, parts: [{ text: label, style: 'italic' }] };
    }
    const subject = subjectNames.get(String(lesson.subjectId)) || 'Subject';
    const teacher = lesson.teacherIds
      .map(id => staffNames.get(String(id)) || 'Former staff')
      .join(', ');
    const parts = [{ text: subject, style: 'bold' }];
    if (teacher) parts.push({ text: teacher, style: 'italic' });
    return {
      text: teacher ? subject + '\n' + teacher : subject,
      parts,
      color:
        colorMode === 'teachers'
          ? colorFor(lesson.teacherIds[0], plan.colors?.teachers)
          : colorFor(c.id, plan.colors?.classes),
    };
  };

  const reports = [];

  /* ------------------------------------------------------------------ */
  /*  CLASS mode                                                        */
  /* ------------------------------------------------------------------ */
  if (mode === 'class') {
    for (const c of chosen) {
      const days = DAYS.map(day => ({
        day,
        slots: (plan.days[day] || []).filter(s => slotIncludes(s, c.id)),
      })).filter(d => d.slots.length);
      const count = Math.max(0, ...days.map(d => d.slots.length));

      // Group consecutive days whose time-slot patterns match.
      const timeKey = slots =>
        slots.map(s => (s.label || '') + '|' + s.start + '–' + s.end).join('/');
      const groups = [];
      for (const dayData of days) {
        const key = timeKey(dayData.slots);
        const last = groups[groups.length - 1];
        if (last && last.key === key) {
          last.days.push(dayData);
        } else {
          groups.push({ key, slots: dayData.slots, days: [dayData] });
        }
      }

      // Build body: a time-header row per group, then the day rows.
      const body = [];
      for (const group of groups) {
        // ── time-header row ──
        body.push([
          { text: '', isTimeHeader: true, parts: [] },
          ...Array.from({ length: count }, (_, i) => {
            const slot = group.slots[i];
            if (!slot) return { text: '', isTimeHeader: true, parts: [] };
            const label = slot.label || 'Period ' + (i + 1);
            const time = slot.start + '–' + slot.end;
            return {
              text: label + '\n' + time,
              isTimeHeader: true,
              parts: [
                { text: label, style: 'bold' },
                { text: time, style: 'normal' },
              ],
            };
          }),
        ]);
        // ── day rows (no time info, just subjects / teachers) ──
        for (const { day, slots } of group.days) {
          body.push([
            { text: day, parts: [{ text: day, style: 'bold' }] },
            ...Array.from({ length: count }, (_, i) => {
              const slot = slots[i];
              if (!slot) return { text: '—', parts: [{ text: '—', style: 'normal' }] };
              return cell(slot, c);
            }),
          ]);
        }
      }

      reports.push({
        title: c.name,
        head: ['Day', ...Array.from({ length: count }, (_, i) => 'Period ' + (i + 1))],
        body,
      });
    }
    if (includeFreeTeachers) {
      const activeTeachers = options.teachers.filter(
        t => teacherIds == null || teacherIds.includes(String(t.id))
      );
      if (activeTeachers.length) {
        const freeDays = DAYS.map(day => ({
          day,
          lectures: (plan.days[day] || []).filter(
            slot => slot.kind !== 'break' && chosen.some(c => slotIncludes(slot, c.id))
          ),
        })).filter(d => d.lectures.length);
        const slotCount = Math.max(0, ...freeDays.map(d => d.lectures.length));
        if (slotCount > 0) {
          const timeKey = slots =>
            slots.map(s => (s.label || '') + '|' + s.start + '–' + s.end).join('/');
          const groups = [];
          for (const dayData of freeDays) {
            const key = timeKey(dayData.lectures);
            const last = groups[groups.length - 1];
            if (last && last.key === key) {
              last.days.push(dayData);
            } else {
              groups.push({ key, slots: dayData.lectures, days: [dayData] });
            }
          }
          const body = [];
          for (const group of groups) {
            body.push([
              { text: '', isTimeHeader: true, parts: [] },
              ...Array.from({ length: slotCount }, (_, i) => {
                const s = group.slots[i];
                if (!s) return { text: '', isTimeHeader: true, parts: [] };
                const label = s.label || 'Lecture ' + (i + 1);
                const time = s.start + '–' + s.end;
                return {
                  text: label + '\n' + time,
                  isTimeHeader: true,
                  parts: [
                    { text: label, style: 'bold' },
                    { text: time, style: 'normal' },
                  ],
                };
              }),
            ]);
            for (const { day, lectures } of group.days) {
              body.push([
                { text: day, parts: [{ text: day, style: 'bold' }] },
                ...Array.from({ length: slotCount }, (_, i) => {
                  const s = lectures[i];
                  if (!s) return { text: '—', parts: [{ text: '—', style: 'normal' }] };
                  const busy = new Set(
                    Object.values(s.lessons || {}).flatMap(l => (l.teacherIds || []).map(String))
                  );
                  const freeNames = activeTeachers
                    .filter(t => !busy.has(String(t.id)))
                    .map(t => t.name);
                  if (!freeNames.length) {
                    return { text: 'None', parts: [{ text: 'None', style: 'italic' }] };
                  }
                  const joined = freeNames.join(', ');
                  return {
                    text: joined,
                    parts: [{ text: joined, style: 'normal' }],
                  };
                }),
              ]);
            }
          }
          reports.push({
            title: 'Free Teachers',
            singlePage: true,
            head: ['Day', ...Array.from({ length: slotCount }, (_, i) => 'Slot ' + (i + 1))],
            body,
          });
        }
      }
    }
    return reports;
  }

  /* ------------------------------------------------------------------ */
  /*  TEACHER mode                                                      */
  /* ------------------------------------------------------------------ */
  if (mode === 'teacher') {
    for (const teacher of options.teachers) {
      const id = String(teacher.id);
      if (teacherIds != null && !teacherIds.includes(id)) continue;
      let hasAssignment = false;
      const days = DAYS.map(day => {
        const periods = [];
        for (const c of chosen) {
          const lectures = (plan.days[day] || []).filter(
            slot => slot.kind !== 'break' && slotIncludes(slot, c.id)
          );
          lectures.forEach((slot, index) => {
            const entries = (periods[index] ||= []);
            const lesson = slot.lessons?.[c.id];
            if (!lesson?.teacherIds.map(String).includes(id)) return;
            hasAssignment = true;
            const subjectName =
              subjectNames.get(String(lesson.subjectId)) || 'Subject';
            entries.push({
              text:
                subjectName + ' / ' + c.name + '\n' + slot.start + '–' + slot.end,
              parts: [
                { text: subjectName + ' / ' + c.name, style: 'bold' },
                { text: slot.start + '–' + slot.end, style: 'italic' },
              ],
              color:
                colorMode === 'teachers'
                  ? colorFor(id, plan.colors?.teachers)
                  : colorFor(c.id, plan.colors?.classes),
            });
          });
        }
        return { day, periods };
      }).filter(row => row.periods.length);
      if (!hasAssignment) continue;
      const count = Math.max(...days.map(row => row.periods.length));
      reports.push({
        title: teacher.name,
        head: ['Day', ...Array.from({ length: count }, (_, i) => 'Lecture ' + (i + 1))],
        body: days.map(({ day, periods }) => [
          { text: day, parts: [{ text: day, style: 'bold' }] },
          ...Array.from({ length: count }, (_, i) => {
            const entries = periods[i];
            if (!entries?.length)
              return { text: '—', parts: [{ text: '—', style: 'normal' }] };
            return {
              text: entries.map(entry => entry.text).join('\n\n'),
              parts: entries.flatMap((entry, idx) => [
                ...(idx > 0 ? [{ text: '', style: 'normal' }] : []),
                ...entry.parts,
              ]),
              color:
                entries.length === 1 || colorMode === 'teachers'
                  ? entries[0].color
                  : undefined,
            };
          }),
        ]),
      });
    }
    if (includeFreeTeachers) {
      const activeTeachers = options.teachers.filter(
        t => teacherIds == null || teacherIds.includes(String(t.id))
      );
      if (activeTeachers.length) {
        const freeDays = DAYS.map(day => ({
          day,
          lectures: (plan.days[day] || []).filter(
            slot => slot.kind !== 'break' && chosen.some(c => slotIncludes(slot, c.id))
          ),
        })).filter(d => d.lectures.length);
        const slotCount = Math.max(0, ...freeDays.map(d => d.lectures.length));
        if (slotCount > 0) {
          const timeKey = slots =>
            slots.map(s => (s.label || '') + '|' + s.start + '–' + s.end).join('/');
          const groups = [];
          for (const dayData of freeDays) {
            const key = timeKey(dayData.lectures);
            const last = groups[groups.length - 1];
            if (last && last.key === key) {
              last.days.push(dayData);
            } else {
              groups.push({ key, slots: dayData.lectures, days: [dayData] });
            }
          }
          const body = [];
          for (const group of groups) {
            body.push([
              { text: '', isTimeHeader: true, parts: [] },
              ...Array.from({ length: slotCount }, (_, i) => {
                const s = group.slots[i];
                if (!s) return { text: '', isTimeHeader: true, parts: [] };
                const label = s.label || 'Lecture ' + (i + 1);
                const time = s.start + '–' + s.end;
                return {
                  text: label + '\n' + time,
                  isTimeHeader: true,
                  parts: [
                    { text: label, style: 'bold' },
                    { text: time, style: 'normal' },
                  ],
                };
              }),
            ]);
            for (const { day, lectures } of group.days) {
              body.push([
                { text: day, parts: [{ text: day, style: 'bold' }] },
                ...Array.from({ length: slotCount }, (_, i) => {
                  const s = lectures[i];
                  if (!s) return { text: '—', parts: [{ text: '—', style: 'normal' }] };
                  const busy = new Set(
                    Object.values(s.lessons || {}).flatMap(l => (l.teacherIds || []).map(String))
                  );
                  const freeNames = activeTeachers
                    .filter(t => !busy.has(String(t.id)))
                    .map(t => t.name);
                  if (!freeNames.length) {
                    return { text: 'None', parts: [{ text: 'None', style: 'italic' }] };
                  }
                  const joined = freeNames.join(', ');
                  return {
                    text: joined,
                    parts: [{ text: joined, style: 'normal' }],
                  };
                }),
              ]);
            }
          }
          reports.push({
            title: 'Free Teachers',
            singlePage: true,
            head: ['Day', ...Array.from({ length: slotCount }, (_, i) => 'Slot ' + (i + 1))],
            body,
          });
        }
      }
    }
    return reports;
  }

  /* ------------------------------------------------------------------ */
  /*  OVERALL mode                                                      */
  /* ------------------------------------------------------------------ */
  for (const day of DAYS) {
    const slots = plan.days[day] || [];
    const matches = (s, c) => {
      const lesson = s.lessons?.[c.id];
      return Boolean(lesson);
    };
    const columns = chosen.filter(c => slots.some(s => matches(s, c)));
    if (!columns.length) continue;
    const visible = slots.filter(s => columns.some(c => slotIncludes(s, c.id)));
    reports.push({
      day,
      title: 'Overall timetable · ' + day,
      head: ['Slot / time', ...columns.map(c => c.name)],
      body: visible.map(s => [
        {
          text: (s.label || 'Lecture') + '\n' + s.start + '–' + s.end,
          parts: [
            { text: s.label || 'Lecture', style: 'bold' },
            { text: s.start + '–' + s.end, style: 'italic' },
          ],
        },
        ...columns.map(c => cell(s, c)),
      ]),
    });
  }
  return reports;
}
