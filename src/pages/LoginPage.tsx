import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { loginSchema } from '../schemas';
import { Eye, EyeOff, AlertCircle, X } from 'lucide-react';
import { GoogleIcon } from '../components/common/GoogleIcon';

export const LoginPage: React.FC = () => {
  const { signIn, loginWithGoogle, isConfigured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  // Local preview Google email prompt (used only when live Supabase is not yet connected)
  const [showLocalGoogleModal, setShowLocalGoogleModal] = useState(false);
  const [localGoogleEmail, setLocalGoogleEmail] = useState('');

  const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setErrors({});

    const validation = loginSchema.safeParse({ email, password, rememberMe });
    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        const path = String(issue.path[0]);
        fieldErrors[path] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    const result = await signIn(email, password, rememberMe);
    setIsSubmitting(false);

    if (result.error) {
      setServerError(result.error);
      return;
    }

    navigate(result.role === 'admin' ? '/admin' : from, { replace: true });
  };

  const handleGoogleLoginClick = async () => {
    setServerError(null);
    if (!isConfigured) {
      setShowLocalGoogleModal(true);
      return;
    }

    setIsGoogleSubmitting(true);
    const result = await loginWithGoogle();
    setIsGoogleSubmitting(false);

    if (result.error) {
      setServerError(result.error);
      return;
    }
    navigate(from, { replace: true });
  };

  const handleLocalGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setIsGoogleSubmitting(true);
    const result = await loginWithGoogle(localGoogleEmail);
    setIsGoogleSubmitting(false);

    if (result.error) {
      setShowLocalGoogleModal(false);
      setServerError(result.error);
      return;
    }
    setShowLocalGoogleModal(false);
    navigate(from, { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F6F2E9] flex flex-col justify-center py-10 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link
          to="/"
          className="inline-flex items-center gap-3 text-2xl font-serif-luxury font-bold text-[#173C32] focus-clean"
        >
          <img
            src="/assets/aistudio/logo_d6f115d4.png"
            alt="Logo CleanHome"
            width={44}
            height={44}
            className="w-11 h-11 object-contain"
          />
          <span>CleanHome</span>
        </Link>
        <h1 className="mt-4 text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32]">
          Masuk ke Akun Pelanggan
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-[#56665E]">
          Akses daftar layanan, buat pesanan kebersihan, dan pantau status kunjungan Anda.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="neu-surface py-8 px-6 sm:px-10 space-y-6">
          {serverError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-[#B42318]/25 flex items-start gap-2.5 text-xs text-[#B42318]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          {/* Standard Google Login Button */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleGoogleLoginClick}
              disabled={isSubmitting || isGoogleSubmitting}
              className="w-full min-h-[44px] py-3 px-4 text-sm font-semibold text-[#173C32] bg-white hover:bg-[#F6F2E9] border border-[#173C32]/20 rounded-xl transition-colors focus-clean flex items-center justify-center gap-3 disabled:opacity-50"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              <span>
                {isGoogleSubmitting ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
              </span>
            </button>
            <p className="text-[11px] text-[#56665E] text-center">
              Masuk cepat menggunakan akun Google Anda.
            </p>
          </div>

          <div className="relative flex items-center justify-center">
            <div className="border-t border-[#173C32]/15 w-full" />
            <span className="bg-white px-3 text-xs text-[#56665E] font-medium shrink-0">
              atau masuk dengan email
            </span>
            <div className="border-t border-[#173C32]/15 w-full" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                Alamat Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean placeholder:text-[#56665E]/50"
                required
              />
              {errors.email && <p className="mt-1 text-xs text-[#B42318]">{errors.email}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="text-xs font-semibold text-[#1C2A24]">
                  Kata Sandi
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-[#245746] hover:underline focus-clean"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean pr-11"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#56665E] hover:text-[#173C32] focus-clean"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-[#B42318]">{errors.password}</p>}
            </div>

            <div className="flex items-center justify-between pt-1">
              <label htmlFor="login-remember" className="inline-flex items-center gap-2 text-xs text-[#56665E]">
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#173C32]/30 text-[#173C32] focus:ring-[#173C32]"
                />
                <span>Ingat sesi saya di perangkat ini</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isGoogleSubmitting}
              className="w-full min-h-[44px] py-3 px-4 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
            >
              {isSubmitting ? 'Memverifikasi...' : 'Masuk ke Akun'}
            </button>
          </form>

          <div className="pt-4 border-t border-[#173C32]/10 text-center text-xs text-[#56665E]">
            Belum memiliki akun CleanHome?{' '}
            <Link to="/register" className="font-semibold text-[#173C32] hover:underline focus-clean">
              Buat Akun Baru
            </Link>
          </div>
        </div>
      </div>

      {/* Preview Mode Google Login Dialog (used only before Supabase .env is connected) */}
      {showLocalGoogleModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="local-google-login-title"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#173C32]/15 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GoogleIcon className="w-5 h-5" />
                <h2 id="local-google-login-title" className="text-base font-bold text-[#173C32]">
                  Masuk dengan Akun Google
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowLocalGoogleModal(false)}
                aria-label="Tutup dialog"
                className="p-1.5 text-[#56665E] hover:text-[#173C32] rounded-lg"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[#56665E] leading-relaxed">
              Mode pratinjau lokal aktif (Supabase belum diisi di .env.local). Masukkan email Google Anda untuk langsung masuk ke Dashboard Pelanggan.
            </p>
            <form onSubmit={handleLocalGoogleSubmit} className="space-y-4">
              <div>
                <label htmlFor="preview-google-login-email" className="block text-xs font-semibold text-[#1C2A24] mb-1">
                  Alamat Email Google
                </label>
                <input
                  id="preview-google-login-email"
                  type="email"
                  required
                  value={localGoogleEmail}
                  onChange={(e) => setLocalGoogleEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLocalGoogleModal(false)}
                  className="min-h-[44px] px-4 py-2 text-xs font-medium text-[#56665E]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isGoogleSubmitting}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl"
                >
                  {isGoogleSubmitting ? 'Memproses...' : 'Lanjutkan dengan Google'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
