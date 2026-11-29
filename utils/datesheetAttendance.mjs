export function getDatesheetAttendanceStats(attendance = {}) {
  const totalDays = Math.max(0, Number(attendance.totalDays) || 0);
  const presentDays = Math.min(totalDays, Math.max(0, Number(attendance.presentDays) || 0));
  const percentage = totalDays ? (presentDays / totalDays) * 100 : null;

  return {
    totalDays,
    presentDays,
    absentDays: totalDays - presentDays,
    percentage,
    shortAttendance: percentage !== null && percentage < 75,
  };
}

export function summarizeDatesheetAttendance(records = [], students = []) {
  const activeStudentIds = new Set(students.map(student => String(student.studentid)));
  const attendanceByClass = new Map();

  records.forEach(record => {
    const studentId = String(record.studentid);
    if (!activeStudentIds.has(studentId)) return;

    const classId = String(record.class_id);
    const summary = attendanceByClass.get(classId) || {
      dates: new Set(),
      presentDatesByStudent: new Map(),
    };
    summary.dates.add(record.date);

    if (
      String(record.status || '')
        .trim()
        .toLowerCase() === 'present'
    ) {
      const presentDates = summary.presentDatesByStudent.get(studentId) || new Set();
      presentDates.add(record.date);
      summary.presentDatesByStudent.set(studentId, presentDates);
    }

    attendanceByClass.set(classId, summary);
  });

  return new Map(
    students.map(student => {
      const classAttendance = attendanceByClass.get(String(student.class_id));
      const totalDays = classAttendance?.dates.size || 0;
      const presentDays =
        classAttendance?.presentDatesByStudent.get(String(student.studentid))?.size || 0;

      return [String(student.studentid), getDatesheetAttendanceStats({ totalDays, presentDays })];
    })
  );
}
