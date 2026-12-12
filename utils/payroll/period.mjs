export const PAYROLL_MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export function isValidPayrollPeriod(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
}

export function currentPayrollPeriod(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftPayrollPeriod(period, deltaMonths) {
  if (!isValidPayrollPeriod(period)) return currentPayrollPeriod();
  const [year, month] = period.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatPayrollMonth(period) {
  if (!isValidPayrollPeriod(period)) return String(period || '');
  return new Intl.DateTimeFormat('en-PK', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${period}-01T00:00:00Z`));
}

export function payrollYearOptions(selectedPeriod, now = new Date()) {
  const currentYear = now.getFullYear();
  const selectedYear = isValidPayrollPeriod(selectedPeriod)
    ? Number(selectedPeriod.slice(0, 4))
    : currentYear;
  const minYear = Math.min(2020, currentYear - 4, selectedYear);
  const maxYear = Math.max(currentYear + 3, selectedYear);
  const years = [];
  for (let year = minYear; year <= maxYear; year += 1) {
    years.push(String(year));
  }
  return years;
}
