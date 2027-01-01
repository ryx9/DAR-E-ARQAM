import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Button } from './ui/button';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="jelly h-10 w-10 rounded-full text-muted-foreground hover:bg-white/50 hover:text-foreground dark:hover:bg-white/10"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
    >
      {mounted ? (
        isDark ? (
          <Sun className="h-[19px] w-[19px]" />
        ) : (
          <Moon className="h-[19px] w-[19px]" />
        )
      ) : (
        <Moon className="h-[19px] w-[19px] opacity-0" />
      )}
    </Button>
  );
}
