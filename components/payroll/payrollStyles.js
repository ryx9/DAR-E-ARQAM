import { SURFACE_PANEL } from '../PageHeader';

export const panel = SURFACE_PANEL;
export const card = `${SURFACE_PANEL} p-4 md:p-5`;
export const field =
  'min-h-10 min-w-0 rounded-xl border border-input bg-background/85 px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-brand/40 focus:border-brand focus:bg-card focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60';
const action =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-center text-sm font-semibold transition-all duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';
export const secondary =
  action +
  ' border border-border bg-card text-foreground shadow-sm hover:border-brand/35 hover:bg-accent/60';
export const primary =
  action +
  ' border border-transparent bg-brand text-brand-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_-4px_hsl(var(--brand)/0.5)] hover:bg-brand/90';
