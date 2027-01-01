import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../utils/supabaseClient';
import { loadSchoolAccess } from '../utils/adminDataAccess';
import { AuthShell } from '../components/auth/AuthShell';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react';

export default function AuthPage() {
  const router = useRouter();

  // Login States
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register States
  const [registerName, setRegisterName] = useState('');
  const [registerMobile, setRegisterMobile] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // UI States
  const [activeTab, setActiveTab] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const reason = router.query.reason;
    if (reason === 'pending') {
      setSuccessMessage(null);
      setError(
        'Your account is awaiting approval by a superadmin. You will be able to sign in once approved.'
      );
    } else if (reason === 'blocked') {
      setSuccessMessage(null);
      setError('Your account has been blocked. Please contact the school administration.');
    }
  }, [router.isReady, router.query.reason]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPassword,
    });

    if (authError) {
      const msg = authError.message?.toLowerCase() || '';
      if (msg.includes('banned')) {
        setError('Your account has been blocked. Please contact the school administration.');
      } else if (msg.includes('invalid login credentials')) {
        setError('Invalid email or password.');
      } else {
        setError(authError.message);
      }
      setLoading(false);
      return;
    }

    if (authData?.user) {
      const { data: profileData, error: profileError } = await loadSchoolAccess(
        supabase,
        authData.user.id
      );

      if (profileError || !profileData) {
        console.error('Error fetching user profile:', profileError);
        await supabase.auth.signOut();
        localStorage.removeItem('UserRole');
        setError('Unable to verify your account. Please contact the school administration.');
        setLoading(false);
        return;
      }

      if (profileData.is_active !== true) {
        await supabase.auth.signOut();
        localStorage.removeItem('UserRole');
        if (profileData.account_status === 'pending') {
          setError(
            'Your account is awaiting approval by a superadmin. You will be able to sign in once approved.'
          );
        } else {
          setError('Your account has been blocked. Please contact the school administration.');
        }
        setLoading(false);
        return;
      }

      const userRole = profileData.role || 'user';
      localStorage.setItem('UserRole', userRole);
      const destination = userRole === 'admin' || userRole === 'superadmin' ? '/admin' : '/';
      window.location.href = destination;
    } else {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    if (!registerName.trim()) {
      setError('Please enter your full name.');
      setLoading(false);
      return;
    }

    if (registerPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      setLoading(false);
      return;
    }

    if (registerPassword !== confirmPassword) {
      setError('Passwords do not match.');
      setLoading(false);
      return;
    }

    const redirectUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined;

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: registerEmail.trim(),
      password: registerPassword,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          name: registerName.trim(),
          mobilenumber: registerMobile.trim(),
        },
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    if (data.session) {
      await supabase.auth.signOut();
      localStorage.removeItem('UserRole');
    }

    if (data.user) {
      const needsEmailConfirm = !data.session && !data.user.email_confirmed_at;
      setSuccessMessage(
        needsEmailConfirm
          ? 'Registration submitted! Check your email to verify your address, then wait for a superadmin to approve your account.'
          : 'Registration submitted! Your account is now pending superadmin approval before you can sign in.'
      );
      setRegisterName('');
      setRegisterMobile('');
      setRegisterEmail('');
      setRegisterPassword('');
      setConfirmPassword('');
    }
    setLoading(false);
  };

  const fadeIn = {
    hidden: { opacity: 0, y: 8 },
    visible: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -8 },
  };

  return (
    <AuthShell
      headTitle={activeTab === 'register' ? 'Request Account | DAR-E-ARQAM' : 'Sign In | DAR-E-ARQAM'}
      title={activeTab === 'register' ? 'Create Account' : 'Welcome Back'}
      subtitle={
        activeTab === 'register'
          ? 'Request staff access to the Dar-e-Arqam school portal.'
          : 'Enter your credentials to access the portal.'
      }
      footer={`© ${new Date().getFullYear()} Dar-e-Arqam School System`}
    >
      <Tabs
        value={activeTab}
        className="w-full"
        onValueChange={value => {
          setActiveTab(value);
          setError(null);
          setSuccessMessage(null);
        }}
      >
        <TabsList className="mb-6 grid w-full grid-cols-2">
          <TabsTrigger value="login">Login</TabsTrigger>
          <TabsTrigger value="register">Register</TabsTrigger>
        </TabsList>

        {error && (
          <Alert variant="destructive" className="mb-5">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {successMessage && (
          <Alert variant="success" className="mb-5">
            <CheckCircle2 aria-hidden="true" />
            <AlertDescription>{successMessage}</AlertDescription>
          </Alert>
        )}

        <AnimatePresence mode="wait">
          <TabsContent value="login" key="login-tab" className="mt-0">
            <motion.form
              key="login-form"
              onSubmit={handleLogin}
              className="space-y-4"
              initial="hidden"
              animate="visible"
              exit="exit"
              variants={fadeIn}
              transition={{ duration: 0.2 }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Email Address</Label>
                <div className="group relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@school.edu"
                    value={loginEmail}
                    onChange={e => setLoginEmail(e.target.value)}
                    required
                    disabled={loading}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
                <div className="group relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    required
                    disabled={loading}
                    className="pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Login
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </motion.form>
          </TabsContent>

          <TabsContent value="register" key="register-tab" className="mt-0">
            <motion.form
              key="register-form"
              onSubmit={handleRegister}
              className="space-y-4"
              initial="hidden"
              animate="visible"
              exit="exit"
              variants={fadeIn}
              transition={{ duration: 0.2 }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="register-name">Full Name</Label>
                <div className="group relative">
                  <User
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="register-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Full Name"
                    value={registerName}
                    onChange={e => setRegisterName(e.target.value)}
                    required
                    disabled={loading}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="register-mobile">
                  Mobile Number <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <div className="group relative">
                  <Phone
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="register-mobile"
                    type="tel"
                    autoComplete="tel"
                    placeholder="03XX-XXXXXXX"
                    value={registerMobile}
                    onChange={e => setRegisterMobile(e.target.value)}
                    disabled={loading}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="register-email">Email Address</Label>
                <div className="group relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@school.edu"
                    value={registerEmail}
                    onChange={e => setRegisterEmail(e.target.value)}
                    required
                    disabled={loading}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="register-password">Password</Label>
                  <span className="text-[11px] text-muted-foreground">Min. 8 characters</span>
                </div>
                <div className="group relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Create a strong password"
                    value={registerPassword}
                    onChange={e => setRegisterPassword(e.target.value)}
                    minLength={8}
                    required
                    disabled={loading}
                    className="pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="register-confirm">Confirm Password</Label>
                <div className="group relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-brand"
                  />
                  <Input
                    id="register-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    minLength={8}
                    required
                    disabled={loading}
                    className="pl-10"
                  />
                </div>
              </div>

              <Alert variant="warning" className="py-2.5 text-xs">
                <Clock aria-hidden="true" />
                <AlertDescription className="text-xs">
                  New accounts require approval by a superadmin before you can sign in.
                </AlertDescription>
              </Alert>

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Submitting request…
                  </>
                ) : (
                  <>
                    Request Account
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </motion.form>
          </TabsContent>
        </AnimatePresence>
      </Tabs>
    </AuthShell>
  );
}
