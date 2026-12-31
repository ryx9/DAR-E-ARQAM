import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../utils/supabaseClient';
import { loadSchoolAccess } from '../utils/adminDataAccess';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import Navbar from '../components/Navbar';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, Mail, Lock, Eye, EyeOff, ArrowRight, User, Phone, Clock } from 'lucide-react';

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

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    // 1. Authenticate the user
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPassword,
    });

    if (authError) {
      if (authError.message?.toLowerCase().includes('banned')) {
        setError('Your account has been blocked. Please contact the school administration.');
      } else {
        setError(authError.message);
      }
      setLoading(false);
      return;
    }

    // 2. Check the user's profile and active/approval status via RPC (RLS-safe)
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

      // 3. Block unapproved (pending) or blocked employees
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

      // 4. Store role and perform hard reload so middleware reads fresh auth cookies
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

    // If Supabase issued a session immediately (e.g. email confirmation disabled),
    // sign out right away so the account cannot be used before superadmin approval.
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
    hidden: { opacity: 0, y: 10 },
    visible: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -10 },
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-gray-200 dark:from-[#0b1220] dark:to-[#05070c] text-gray-900 dark:text-slate-100 transition-colors">
      <Navbar />

      <div className="flex items-center justify-center min-h-[calc(100vh-4rem)] p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md p-6 md:p-8 rounded-2xl border border-gray-200 dark:border-white/10 bg-white/80 dark:bg-white/5 backdrop-blur-xl shadow-xl"
        >
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold tracking-tight mb-2">Welcome Back</h1>
            <p className="text-sm text-gray-500 dark:text-slate-400">
              Enter your credentials to access the portal.
            </p>
          </div>

          <Tabs
            defaultValue="login"
            className="w-full"
            onValueChange={() => {
              setError(null);
              setSuccessMessage(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-2 mb-6 bg-gray-100 dark:bg-white/10 p-1 rounded-lg">
              <TabsTrigger
                value="login"
                className="data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-blue-600 dark:data-[state=active]:text-white transition-all rounded-md"
              >
                Login
              </TabsTrigger>
              <TabsTrigger
                value="register"
                className="data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-blue-600 dark:data-[state=active]:text-white transition-all rounded-md"
              >
                Register
              </TabsTrigger>
            </TabsList>

            <AnimatePresence mode="wait">
              <TabsContent value="login" key="login-tab">
                <motion.form
                  key="login-form"
                  onSubmit={handleLogin}
                  className="space-y-4"
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  variants={fadeIn}
                  transition={{ duration: 0.3 }}
                >
                  <div className="relative group">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type="email"
                      placeholder="Email Address"
                      value={loginEmail}
                      onChange={e => setLoginEmail(e.target.value)}
                      required
                      className="pl-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                  </div>

                  <div className="relative group">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Password"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      required
                      className="pl-10 pr-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
                    <Button
                      type="submit"
                      className="w-full h-11 bg-blue-600 hover:bg-blue-500 text-white rounded-xl shadow-lg shadow-blue-500/20 transition-all font-medium flex items-center justify-center gap-2"
                      disabled={loading}
                    >
                      {loading ? (
                        <Loader2 className="animate-spin" size={18} />
                      ) : (
                        <>
                          Login <ArrowRight size={16} />
                        </>
                      )}
                    </Button>
                  </motion.div>
                </motion.form>
              </TabsContent>

              <TabsContent value="register" key="register-tab">
                <motion.form
                  key="register-form"
                  onSubmit={handleRegister}
                  className="space-y-4"
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  variants={fadeIn}
                  transition={{ duration: 0.3 }}
                >
                  <div className="relative group">
                    <User className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type="text"
                      placeholder="Full Name"
                      value={registerName}
                      onChange={e => setRegisterName(e.target.value)}
                      required
                      className="pl-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                  </div>

                  <div className="relative group">
                    <Phone className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type="tel"
                      placeholder="Mobile Number (optional)"
                      value={registerMobile}
                      onChange={e => setRegisterMobile(e.target.value)}
                      className="pl-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                  </div>

                  <div className="relative group">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type="email"
                      placeholder="Email Address"
                      value={registerEmail}
                      onChange={e => setRegisterEmail(e.target.value)}
                      required
                      className="pl-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                  </div>

                  <div className="relative group">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Create Password (min. 8 characters)"
                      value={registerPassword}
                      onChange={e => setRegisterPassword(e.target.value)}
                      minLength={8}
                      required
                      className="pl-10 pr-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="relative group">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Confirm Password"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      minLength={8}
                      required
                      className="pl-10 bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-blue-400 text-gray-900 dark:text-white placeholder:text-gray-400"
                    />
                  </div>

                  <p className="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-950/30 dark:text-amber-200">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      New accounts require approval by a superadmin before you can sign in.
                    </span>
                  </p>

                  <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
                    <Button
                      type="submit"
                      className="w-full h-11 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-lg shadow-indigo-500/20 transition-all font-medium flex items-center justify-center gap-2"
                      disabled={loading}
                    >
                      {loading ? (
                        <Loader2 className="animate-spin" size={18} />
                      ) : (
                        <>
                          Request Account <ArrowRight size={16} />
                        </>
                      )}
                    </Button>
                  </motion.div>
                </motion.form>
              </TabsContent>
            </AnimatePresence>
          </Tabs>

          {successMessage && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              role="status"
              className="mt-6 p-3 rounded-lg text-sm text-center bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200"
            >
              {successMessage}
            </motion.div>
          )}

          {error && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              role="alert"
              className="mt-6 p-3 rounded-lg text-sm text-center bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200"
            >
              {error}
            </motion.div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
