import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Clock, Loader2, ShieldAlert } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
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
    <AuthShell headTitle="Account Verification | DAR-E-ARQAM" cardClassName="text-center">
      {state.status === 'loading' && (
        <div className="flex flex-col items-center gap-3 py-6" role="status" aria-live="polite">
          <Loader2 className="h-8 w-8 animate-spin text-brand" />
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            Verifying your account…
          </h1>
          <p className="text-sm text-muted-foreground">Please wait a moment.</p>
        </div>
      )}

      {state.status === 'pending' && (
        <div className="flex flex-col items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-warning/15 text-warning ring-1 ring-inset ring-warning/25">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Awaiting Superadmin Approval
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{state.message}</p>
          <Button asChild size="lg" className="mt-1 w-full">
            <Link href="/login">Back to Login</Link>
          </Button>
        </div>
      )}

      {state.status === 'blocked' && (
        <div className="flex flex-col items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/12 text-destructive ring-1 ring-inset ring-destructive/25">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Account Blocked</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{state.message}</p>
          <Button asChild variant="outline" size="lg" className="mt-1 w-full">
            <Link href="/login">Back to Login</Link>
          </Button>
        </div>
      )}

      {state.status === 'error' && (
        <div className="flex flex-col items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/12 text-destructive ring-1 ring-inset ring-destructive/25">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Verification Issue</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{state.message}</p>
          <Button asChild variant="outline" size="lg" className="mt-1 w-full">
            <Link href="/login">Return to Login</Link>
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
