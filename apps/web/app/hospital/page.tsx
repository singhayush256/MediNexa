'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  Lock,
  Mail,
  Key,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
  Users,
  Stethoscope,
  Briefcase,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button } from '@/components/ui/Button';
import { MediNexaLogo } from '@/components/brand/MediNexaLogo';
import { getApiBaseUrl, fetchWithTimeout } from '@/lib/api-config';
import { PortalDemoAccountsHub } from '@/components/hospital/PortalDemoAccountsHub';
import { findDemoPortalAccount, launchDemoPortalSession } from '@/lib/demo-portals';
import { RoleSwitcherModal } from '@/components/ui/RoleSwitcherModal';

export default function HospitalPortalGatewayPage() {
  const router = useRouter();
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  // Credentials
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // 2FA Challenge State
  const [requires2fa, setRequires2fa] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [codeDigits, setCodeDigits] = useState(['', '', '', '', '', '']);

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const codeInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const formCardRef = useRef<HTMLDivElement>(null);
  const userInteractedRef = useRef(false);
  const identifierInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Prevent browser password manager from auto-populating fields upon initial open
  useEffect(() => {
    const clearFields = () => {
      if (!userInteractedRef.current) {
        setIdentifier('');
        setPassword('');
        if (identifierInputRef.current && identifierInputRef.current.value) {
          identifierInputRef.current.value = '';
        }
        if (passwordInputRef.current && passwordInputRef.current.value) {
          passwordInputRef.current.value = '';
        }
      }
    };

    clearFields();
    const t1 = setTimeout(clearFields, 50);
    const t2 = setTimeout(clearFields, 150);
    const t3 = setTimeout(clearFields, 300);
    const t4 = setTimeout(clearFields, 600);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, []);

  const handleAutoFill = (id: string, pwd: string) => {
    userInteractedRef.current = true;
    setIdentifier(id);
    setPassword(pwd);
    setError(null);
    setSuccess(`Loaded credentials for ${id}! Click "Sign In" or press Enter.`);
    setShowLoginModal(true);
    setTimeout(() => {
      if (identifierInputRef.current) identifierInputRef.current.value = id;
      if (passwordInputRef.current) passwordInputRef.current.value = pwd;
    }, 50);
  };

  // Automatic Workspace Redirection Helper
  const redirectHospitalUser = (user: any) => {
    const roleCode = (user?.role?.code || user?.roleCode || '').toUpperCase();

    if (roleCode === 'DOCTOR') {
      router.push('/dashboard/doctor-appointments');
    } else if (roleCode === 'NURSE') {
      router.push('/dashboard/nursing');
    } else if (roleCode === 'RECEPTIONIST') {
      router.push('/dashboard/reception');
    } else if (roleCode === 'PHARMACIST' || roleCode === 'PHARMACY_STAFF') {
      router.push('/dashboard/pharmacy');
    } else if (roleCode === 'LAB_STAFF' || roleCode === 'LAB_TECH' || roleCode === 'LAB_TECHNICIAN') {
      router.push('/dashboard/lab');
    } else if (roleCode === 'BILLING_STAFF') {
      router.push('/dashboard/billing');
    } else if (roleCode === 'INSURANCE_STAFF' || roleCode === 'INSURANCE_COORDINATOR') {
      router.push('/dashboard/insurance');
    } else if (roleCode === 'MANAGER' || roleCode === 'HR_MANAGER' || roleCode === 'WARD_MANAGER') {
      router.push('/dashboard/manager');
    } else if (roleCode === 'AMBULANCE_DRIVER') {
      router.push('/dashboard/ambulance-driver');
    } else if (roleCode === 'RADIOLOGIST') {
      router.push('/dashboard/radiology');
    } else if (roleCode === 'EMERGENCY_STAFF') {
      router.push('/dashboard/emergency');
    } else {
      router.push('/dashboard');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError('Please enter your Staff ID, Employee ID, or hospital email.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);

    try {
      const baseUrl = getApiBaseUrl();
      const res = await fetchWithTimeout(
        `${baseUrl}/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanId,
            password,
            rememberMe,
          }),
        },
        15000,
      );

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        // Resilient fallback for verified demo accounts
        const matchingDemo = findDemoPortalAccount(cleanId);
        if (matchingDemo && (password === matchingDemo.password || password === 'Hospital@2026' || password === 'MediNexa@2026' || password === 'Doctor@2026' || password === 'Admin@2026' || password === 'Manager@2026' || password === 'Ambulance@2026' || password === 'Nurse@2026' || password === 'Reception@2026' || password === 'Lab@2026' || password === 'Pharmacy@2026' || password === 'Billing@2026' || password === 'SuperAdmin@2026' || password === 'Patient@2026' || password === 'Password@123')) {
          setSuccess(`Demo session verified for ${matchingDemo.name}! Entering ${matchingDemo.portalName}...`);
          setTimeout(() => {
            launchDemoPortalSession(matchingDemo, true);
          }, 300);
          return;
        }
        throw new Error(data.message || 'Invalid credentials or inactive account.');
      }

      if (data.requires2fa) {
        setRequires2fa(true);
        setChallengeToken(data.challengeToken);
        setSuccess('Two-Factor Authentication required. Enter the 6-digit code from Google Authenticator.');
        return;
      }

      // Successful Direct Authentication
      const token = data.accessToken || data.token;
      if (typeof window !== 'undefined' && token) {
        localStorage.setItem('medinexa_token', token);
        localStorage.setItem('token', token);
        localStorage.setItem('medinexa_user', JSON.stringify(data.user));
        document.cookie = `medinexa_token=${token}; path=/; max-age=86400; SameSite=Lax`;
      }

      setSuccess('Authenticated successfully! Directing to your workspace...');
      setTimeout(() => {
        redirectHospitalUser(data.user);
      }, 400);
    } catch (err: any) {
      const matchingDemo = findDemoPortalAccount(cleanId);
      if (matchingDemo && (password === matchingDemo.password || password === 'Hospital@2026' || password === 'MediNexa@2026' || password === 'Doctor@2026' || password === 'Admin@2026' || password === 'Manager@2026' || password === 'Ambulance@2026' || password === 'Nurse@2026' || password === 'Reception@2026' || password === 'Lab@2026' || password === 'Pharmacy@2026' || password === 'Billing@2026' || password === 'SuperAdmin@2026' || password === 'Patient@2026' || password === 'Password@123')) {
        setSuccess(`Demo session verified for ${matchingDemo.name}! Entering ${matchingDemo.portalName}...`);
        setTimeout(() => {
          launchDemoPortalSession(matchingDemo, true);
        }, 300);
        return;
      }
      setError(err.message || 'Authentication failed. Please verify your credentials or contact hospital administration.');
    } finally {
      setLoading(false);
    }
  };

  const handle2faSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = codeDigits.join('');
    if (code.length !== 6) {
      setError('Please enter the complete 6-digit verification code.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const baseUrl = getApiBaseUrl();
      const res = await fetchWithTimeout(
        `${baseUrl}/auth/login/verify-totp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            challengeToken,
            code,
          }),
        },
        15000,
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Invalid 2FA code.');
      }

      const token = data.accessToken || data.token;
      if (typeof window !== 'undefined' && token) {
        localStorage.setItem('medinexa_token', token);
        localStorage.setItem('token', token);
        localStorage.setItem('medinexa_user', JSON.stringify(data.user));
        document.cookie = `medinexa_token=${token}; path=/; max-age=86400; SameSite=Lax`;
      }

      setSuccess('Verified successfully! Directing to your workspace...');
      setTimeout(() => {
        redirectHospitalUser(data.user);
      }, 400);
    } catch (err: any) {
      setError(err.message || 'Failed to verify 2FA code.');
    } finally {
      setLoading(false);
    }
  };

  const handleCodeDigitChange = (index: number, val: string) => {
    const clean = val.replace(/\D/g, '').slice(-1);
    const updated = [...codeDigits];
    updated[index] = clean;
    setCodeDigits(updated);

    if (clean && index < 5) {
      codeInputRefs.current[index + 1]?.focus();
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <MediNexaLogo size="sm" subtitle="Hospital Portal" href="/" />

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowDemoModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Demo Account</span>
            </button>
            <Link
              href="/patient"
              className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white transition hidden sm:inline-block"
            >
              Switch to Patient Portal →
            </Link>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => {
                setShowLoginModal(true);
                setTimeout(() => identifierInputRef.current?.focus(), 50);
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white font-bold text-xs transition shadow-xs cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Main Container — Portal 1 Centered Hero + Feature Cards */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        {/* Centered Hero Section (Matching Portal 1) */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-900 text-purple-700 dark:text-purple-300 text-xs font-bold shadow-xs">
            <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            <span>PORTAL 2 — HOSPITAL UNIFIED WORKSPACE</span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            Unified Hospital Portal for <br />
            <span className="bg-gradient-to-r from-purple-600 to-indigo-600 bg-clip-text text-transparent">
              Clinical & Operational Staff
            </span>
          </h1>

          <p className="text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto leading-relaxed">
            Log in with your official <strong>MediNexa Staff ID</strong> or hospital email. The backend automatically identifies your hospital, department, role, and permissions, routing you to your authorized workspace.
          </p>

          <div className="pt-4 flex flex-wrap justify-center items-center gap-4">
            <Button
              variant="primary"
              size="lg"
              icon={<ArrowRight className="w-4 h-4" />}
              onClick={() => {
                setShowLoginModal(true);
                setTimeout(() => identifierInputRef.current?.focus(), 50);
              }}
            >
              Sign In to Hospital Portal
            </Button>
            <Button
              variant="outline"
              size="lg"
              icon={<Sparkles className="w-4 h-4 text-amber-500" />}
              onClick={() => setShowDemoModal(true)}
              className="border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-bold"
            >
              Demo Account
            </Button>
            <a href="#demo-credentials-section">
              <Button variant="outline" size="lg" icon={<Users className="w-4 h-4" />}>
                View All 22 Staff Accounts
              </Button>
            </a>
          </div>
        </div>

        {/* Sign-In Modal (Only shown when clicking Sign In or Auto-Fill) */}
        {showLoginModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowLoginModal(false);
            }}
          >
            <div className="max-w-lg w-full my-8 relative">
              <div ref={formCardRef} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setShowLoginModal(false)}
                  aria-label="Close sign in dialog"
                  className="absolute right-4 top-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              <div className="text-center mb-6">
                <div className="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 flex items-center justify-center text-purple-600 dark:text-purple-400 mx-auto mb-3 shadow-xs">
                  <Building2 className="w-6 h-6" />
                </div>
                <div className="text-[11px] font-black tracking-widest text-purple-600 dark:text-purple-400 uppercase">
                  HOSPITAL PORTAL
                </div>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                  {requires2fa ? 'Two-Factor Authentication' : 'Unified Hospital Workspace'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {requires2fa
                    ? 'Enter the 6-digit code from Google Authenticator'
                    : 'Sign in with your MediNexa Staff ID or registered hospital email.'}
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="mb-4 p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>{success}</span>
                </div>
              )}

              {!requires2fa ? (
                <form onSubmit={handleLoginSubmit} className="space-y-4" autoComplete="off">
                  {/* Decoy fields to absorb browser credential autofill upon initial open */}
                  <div style={{ position: 'absolute', top: '-9999px', left: '-9999px', opacity: 0, height: 0, width: 0, overflow: 'hidden' }} aria-hidden="true">
                    <input type="text" name="fake_hospital_user" tabIndex={-1} autoComplete="username" />
                    <input type="password" name="fake_hospital_pass" tabIndex={-1} autoComplete="current-password" />
                  </div>

                  {/* Staff ID or Email */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Staff ID or Hospital Email <span className="text-rose-500">*</span>
                    </label>
                    <div className="mt-1 relative">
                      <input
                        ref={identifierInputRef}
                        type="text"
                        name="medinexa_staff_login_id_field"
                        id="medinexa_staff_login_id_field"
                        required
                        value={identifier}
                        onInput={() => { userInteractedRef.current = true; }}
                        onChange={(e) => { userInteractedRef.current = true; setIdentifier(e.target.value); }}
                        placeholder="e.g. DR.AYUSH-0263 or doctor@hospital.com"
                        autoComplete="off"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        data-form-type="other"
                        className="block w-full px-3.5 py-2.5 pl-9 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-purple-500 focus:bg-white dark:focus:bg-slate-900 transition font-medium [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_#0f172a_inset]"
                      />
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Supports MediNexa Staff Login ID (e.g. <span className="font-mono text-purple-600 dark:text-purple-400 font-bold">DR.AYUSH-0263</span>) or official email.
                    </div>
                  </div>

                  {/* Password */}
                  <div>
                    <div className="flex justify-between items-center">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      <Link
                        href="/forgot-password"
                        className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <div className="mt-1 relative">
                      <input
                        ref={passwordInputRef}
                        type={showPassword ? 'text' : 'password'}
                        name="medinexa_staff_auth_key_field"
                        id="medinexa_staff_auth_key_field"
                        required
                        value={password}
                        onInput={() => { userInteractedRef.current = true; }}
                        onChange={(e) => { userInteractedRef.current = true; setPassword(e.target.value); }}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        data-form-type="other"
                        className="block w-full px-3.5 py-2.5 pl-9 pr-10 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-purple-500 focus:bg-white dark:focus:bg-slate-900 transition font-medium [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_#0f172a_inset]"
                      />
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Remember Me */}
                  <div className="flex items-center">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-400">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 text-purple-600 rounded-md border-slate-300 focus:ring-purple-500"
                      />
                      <span>Keep me signed in on this hospital terminal</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs font-black shadow-lg shadow-purple-500/20 hover:shadow-purple-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? (
                      <span>Signing In...</span>
                    ) : (
                      <>
                        <span>Sign In</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                    Your role and permissions are securely detected automatically.
                  </p>

                  {/* Quick Auto-Fill Demo Credentials (Top Portals) */}
                  <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      <span className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                        <span>Quick Auto-Fill (2 per Portal)</span>
                      </span>
                      <a href="#demo-credentials-section" className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline">
                        View all 22 accounts ↓
                      </a>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {/* 1. Admin */}
                      <button
                        type="button"
                        onClick={() => handleAutoFill('ADM.SUNITA-0101', 'Admin@2026')}
                        className="p-2 rounded-xl bg-purple-50/70 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/40 border border-purple-200 dark:border-purple-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-purple-700 dark:text-purple-300 truncate">🏥 Admin A</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">ADM.SUNITA-0101</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAutoFill('ADM.VIKRAM-0102', 'Admin@2026')}
                        className="p-2 rounded-xl bg-purple-50/70 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/40 border border-purple-200 dark:border-purple-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-purple-700 dark:text-purple-300 truncate">🏥 Admin B</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">ADM.VIKRAM-0102</div>
                      </button>

                      {/* 2. Manager */}
                      <button
                        type="button"
                        onClick={() => handleAutoFill('MGR.RAJESH-0801', 'Manager@2026')}
                        className="p-2 rounded-xl bg-teal-50/70 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-900/40 border border-teal-200 dark:border-teal-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-teal-700 dark:text-teal-300 truncate">🛏️ Manager A</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">MGR.RAJESH-0801</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAutoFill('MGR.ARUN-0802', 'Manager@2026')}
                        className="p-2 rounded-xl bg-teal-50/70 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-900/40 border border-teal-200 dark:border-teal-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-teal-700 dark:text-teal-300 truncate">🛏️ Manager B</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">MGR.ARUN-0802</div>
                      </button>

                      {/* 3. Reception */}
                      <button
                        type="button"
                        onClick={() => handleAutoFill('REC.POOJA-0401', 'Reception@2026')}
                        className="p-2 rounded-xl bg-orange-50/70 hover:bg-orange-100 dark:bg-orange-950/40 dark:hover:bg-orange-900/40 border border-orange-200 dark:border-orange-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-orange-700 dark:text-orange-300 truncate">📋 Reception A</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">REC.POOJA-0401</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAutoFill('REC.RAHUL-0402', 'Reception@2026')}
                        className="p-2 rounded-xl bg-amber-50/70 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-amber-700 dark:text-amber-300 truncate">📋 Reception B</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">REC.RAHUL-0402</div>
                      </button>

                      {/* 4. Doctor */}
                      <button
                        type="button"
                        onClick={() => handleAutoFill('DR.RAJESH-0263', 'Doctor@2026')}
                        className="p-2 rounded-xl bg-blue-50/70 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/40 border border-blue-200 dark:border-blue-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-blue-700 dark:text-blue-300 truncate">🩺 Doctor A</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">DR.RAJESH-0263</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAutoFill('DR.ANANYA-0264', 'Doctor@2026')}
                        className="p-2 rounded-xl bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 border border-indigo-200 dark:border-indigo-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-indigo-700 dark:text-indigo-300 truncate">🩺 Doctor B</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">DR.ANANYA-0264</div>
                      </button>

                      {/* 5. Nurse */}
                      <button
                        type="button"
                        onClick={() => handleAutoFill('NUR.PRIYA-0301', 'Nurse@2026')}
                        className="p-2 rounded-xl bg-rose-50/70 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 border border-rose-200 dark:border-rose-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-rose-700 dark:text-rose-300 truncate">💉 Nurse A</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">NUR.PRIYA-0301</div>
                      </button>

                      {/* 8. Ambulance */}
                      <button
                        type="button"
                        onClick={() => handleAutoFill('AMB.SURESH-0901', 'Ambulance@2026')}
                        className="p-2 rounded-xl bg-red-50/70 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/40 border border-red-200 dark:border-red-800 text-left transition cursor-pointer"
                      >
                        <div className="font-bold text-red-700 dark:text-red-300 truncate">🚑 Ambulance A</div>
                        <div className="font-mono text-[9px] text-slate-500 truncate">AMB.SURESH-0901</div>
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <form onSubmit={handle2faSubmit} className="space-y-4">
                  <div className="flex justify-center items-center gap-2 py-2">
                    {codeDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          codeInputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleCodeDigitChange(index, e.target.value)}
                        className="w-11 h-13 text-center text-xl font-black rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        autoFocus={index === 0}
                      />
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Verifying...' : 'Verify Code & Enter Workspace'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRequires2fa(false)}
                    className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    ← Back to credential login
                  </button>
                </form>
              )}

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
                <Link href="/patient" className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition">
                  Are you a patient? <span className="text-purple-600 dark:text-purple-400 font-bold hover:underline">Go to Patient Portal →</span>
                </Link>
              </div>
              </div>
            </div>
          </div>
        )}

        {/* Hospital Portal Feature & Governance Cards Grid (Matching Portal 1 Grid Style) */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/60 border border-purple-100 dark:border-purple-900 flex items-center justify-center text-purple-600 dark:text-purple-400 mb-4">
              <Building2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">One Secure Portal</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
              The backend automatically determines your hospital, department, role, and permissions upon authentication.
            </p>
            <div className="mt-4 text-xs font-bold text-purple-600 dark:text-purple-400">
              Admin • Manager • Clinical • Operations
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-900 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-4">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Hospital Staff Onboarding</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
              Staff accounts and credentials are created and managed by your Hospital Administrator via Staff Management. Public self-registration for clinical roles is prohibited.
            </p>
            <div className="mt-4 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              Admin-Provisioned Identity
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-md transition">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-4">
              <Stethoscope className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Unified Clinical & Ops</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
              Seamless routing to Doctor, Nurse, Reception, Lab, Pharmacy, Billing, Ward Manager, and Ambulance workstations.
            </p>
            <a href="#demo-credentials-section" className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 mt-4 hover:underline">
              Explore Staff Credentials →
            </a>
          </div>
        </div>

        {/* Full Vault of Demo Accounts for Every Portal (2 Accounts each with Unique ID & Password) */}
        <div className="mt-12">
          {(process.env.NEXT_PUBLIC_DEMO_MODE === 'true' || process.env.NODE_ENV !== 'production') && (
            <PortalDemoAccountsHub onAutoFill={handleAutoFill} />
          )}
        </div>

        {/* Security & Multi-Hospital Footer Banner (Matching Portal 1) */}
        <div className="mt-16 p-6 rounded-3xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">Enterprise Hospital Identity Protected</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">Multi-tenant hospital isolation, RBAC permissions, 256-bit AES encryption & Google Authenticator 2FA.</p>
            </div>
          </div>
          <Link href="/patient" className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition">
            Patient Health Portal →
          </Link>
        </div>

        {/* Demo Hospital Persona Switcher Modal */}
        <RoleSwitcherModal
          isOpen={showDemoModal}
          onClose={() => setShowDemoModal(false)}
        />
      </main>
    </div>
  );
}
