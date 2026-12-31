import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Clock, Loader2, ShieldAlert } from 'lucide-react';
import Navbar from '../../components/Navbar';
import { Button } from '../../components/ui/button';
import { supabase } from '../../utils/supabaseClient';
import { loadSchoolAccess } from '../../utils/adminDataAccess';

type CallbackState =
  | { status: 'loading' }
  | { status: 'pending'; message: string }
  | { status: 'blocked'; message: string }
  | { status: 'error'; message: string };

export default function AuthCallbackPage() {
  const router = useRouter();
  const [state, setState] = useState<CallbackState>({ status: 'loading' });

  useEffect(() => {
    if (!router.isReady) return;
    let active = true;

    async function completeCallback() {
      try {
        const queryError =
          (typeof router.query.error_description === 'string' && router.query.error_description) ||
          (typeof router.query.error === 'string' && router.query.error);

        if (queryError) {
          if (active) setState({ status: 'error', message: queryError });
          return;
        }

        const code = typeof router.query.code === 'string' ? router.query.code : null;
        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            if (active) setState({ status: 'error', message: exchangeError.message });
            return;
          }
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          if (active) {
            setState({
              status: 'pending',
              message:
                'Email verified! Once a superadmin approves your account, you can sign in from the login page.',
            });
          }
          return;
        }

        const { data: access, error: accessError } = await loadSchoolAccess(supabase, user.id);
        if (accessError || !access) {
          await supabase.auth.signOut();
          localStorage.removeItem('UserRole');
          if (active) {
            setState({
              status: 'error',
              message: 'Unable to verify your school account. Please contact administration.',
            });
          }
          return;
        }

        if (access.is_active !== true) {
          await supabase.auth.signOut();
          localStorage.removeItem('UserRole');
          if (!active) return;

          if (access.account_status === 'pending') {
            setState({
              status: 'pending',
              message:
                'Your email is confirmed and your account is awaiting superadmin approval. You will be able to sign in as soon as it is approved.',
            });
          } else {
            setState({
              status: 'blocked',
              message: 'Your account has been blocked. Please contact the school administration.',
            });
          }
          return;
        }

        const role = access.role || 'user';
        localStorage.setItem('UserRole', role);
        window.location.href = role === 'admin' || role === 'superadmin' ? '/admin' : '/';
      } catch (err) {
        if (active) {
          setState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Unable to complete sign-in.',
          });
        }
      }
    }

    void completeCallback();
    return () => {
      active = false;
    };
  }, [router.isReady, router.query.code, router.query.error, router.query.error_description]);

  return (
    <div className="min-h-screen text-foreground">
      <Navbar />
      <main className="mx-auto flex min-h-[calc(100vh-5.5rem)] max-w-md items-center justify-center px-4">
        <div className="w-full rounded-2xl border border-border/80 bg-card p-6 text-center shadow-lg sm:p-8">
          {state.status === 'loading' && (
            <div className="flex flex-col items-center gap-3 py-6">
              <Loader2 className="h-8 w-8 animate-spin text-[hsl(var(--brand))]" />
              <h1 className="text-lg font-bold">Verifying your account…</h1>
              <p className="text-sm text-muted-foreground">Please wait a moment.</p>
            </div>
          )}

          {state.status === 'pending' && (
            <div className="flex flex-col items-center gap-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                <Clock className="h-6 w-6" />
              </span>
              <h1 className="text-xl font-bold">Awaiting Superadmin Approval</h1>
              <p className="text-sm text-muted-foreground">{state.message}</p>
              <Link href="/login" className="w-full">
                <Button className="w-full">Back to Login</Button>
              </Link>
            </div>
          )}

          {state.status === 'blocked' && (
            <div className="flex flex-col items-center gap-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                <ShieldAlert className="h-6 w-6" />
              </span>
              <h1 className="text-xl font-bold">Account Blocked</h1>
              <p className="text-sm text-muted-foreground">{state.message}</p>
              <Link href="/login" className="w-full">
                <Button variant="outline" className="w-full">
                  Back to Login
                </Button>
              </Link>
            </div>
          )}

          {state.status === 'error' && (
            <div className="flex flex-col items-center gap-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                <ShieldAlert className="h-6 w-6" />
              </span>
              <h1 className="text-xl font-bold">Verification Issue</h1>
              <p className="text-sm text-muted-foreground">{state.message}</p>
              <Link href="/login" className="w-full">
                <Button variant="outline" className="w-full">
                  Return to Login
                </Button>
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
