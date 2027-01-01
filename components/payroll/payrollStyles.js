export const panel =
  'rounded-2xl border border-border/80 bg-card text-card-foreground shadow-[var(--card-shadow)]';
export const card = panel + ' p-4 md:p-5';
export const field =
  'min-h-10 min-w-0 rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-[hsl(var(--brand))] focus:ring-2 focus:ring-[hsl(var(--brand)/0.2)] disabled:opacity-60';
const action =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--brand))] disabled:cursor-not-allowed disabled:opacity-50';
export const secondary =
  action +
  ' border border-border bg-card text-foreground hover:bg-muted/60';
export const primary =
  action + ' border border-transparent bg-[hsl(var(--brand))] text-white hover:opacity-95';
