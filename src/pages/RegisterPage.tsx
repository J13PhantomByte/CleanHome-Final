import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { registerSchema } from '../schemas';
import { Eye, EyeOff, AlertCircle, CheckCircle2, X } from 'lucide-react';
import { GoogleIcon } from '../components/common/GoogleIcon';

export const RegisterPage: React.FC = () => {
  const { signUp, registerWithGoogle, isConfigured } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const submittingRef = useRef(false);

  // Local preview modal for testing Register with Google before live Supabase credentials are configured
  const [showLocalGoogleModal, setShowLocalGoogleModal] = useState(false);
  const [localGoogleEmail, setLocalGoogleEmail] = useState('');
  const [localGoogleName, setLocalGoogleName] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isGoogleSubmitting) return;

    setServerError(null);
    setErrors({});

    const validation = registerSchema.safeParse({
      fullName,
      email,
      phone,
      password,
      confirmPassword,
      termsAccepted,
    });

    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        const path = String(issue.path[0]);
        fieldErrors[path] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await signUp({ email, password, fullName, phone });

      if (result.error) {
        setServerError(result.error);
        return;
      }

      if (result.requiresVerification) {
        setNeedsVerification(true);
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch {
      setServerError('Permintaan Anda belum dapat diselesaikan saat ini. Silakan coba kembali beberapa saat lagi.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleGoogleRegisterClick = async () => {
    setServerError(null);
    if (!isConfigured) {
      setShowLocalGoogleModal(true);
      return;
    }

    setIsGoogleSubmitting(true);
    const result = await registerWithGoogle();
    setIsGoogleSubmitting(false);

    if (result.error) {
      setServerError(result.error);
      return;
    }
    navigate('/dashboard', { replace: true });
  };

  const handleLocalGoogleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setIsGoogleSubmitting(true);
    const result = await registerWithGoogle(localGoogleEmail, localGoogleName);
    setIsGoogleSubmitting(false);

    if (result.error) {
      setShowLocalGoogleModal(false);
      setServerError(result.error);
      return;
    }
    setShowLocalGoogleModal(false);
    navigate('/dashboard', { replace: true });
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
          Buat Akun Pelanggan
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-[#56665E]">
          Daftarkan akun untuk memesan layanan kebersihan rumah dan memantau jadwal kunjungan.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="neu-surface py-8 px-6 sm:px-10 space-y-6">
          {needsVerification ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#A6E3C6]/40 text-[#173C32] flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-[#173C32]">Pendaftaran Berhasil</h2>
                <p className="text-xs text-[#56665E] leading-relaxed">
                  Tautan konfirmasi telah dikirim ke <strong className="text-[#173C32]">{email}</strong>. Silakan periksa email Anda untuk mengaktifkan akun sebelum masuk.
                </p>
              </div>
              <Link
                to="/login"
                className="inline-flex items-center justify-center w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean"
              >
                Ke Halaman Masuk
              </Link>
            </div>
          ) : (
            <>
              {serverError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-[#B42318]/25 flex items-start gap-2.5 text-xs text-[#B42318]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              )}

              {/* Standard Register with Google Button */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleGoogleRegisterClick}
                  disabled={isSubmitting || isGoogleSubmitting}
                  className="w-full min-h-[44px] py-3 px-4 text-sm font-semibold text-[#173C32] bg-white hover:bg-[#F6F2E9] border border-[#173C32]/20 rounded-xl transition-colors focus-clean flex items-center justify-center gap-3 disabled:opacity-50"
                >
                  <GoogleIcon className="w-4 h-4 shrink-0" />
                  <span>
                    {isGoogleSubmitting ? 'Menghubungkan ke Google...' : 'Daftar dengan Google'}
                  </span>
                </button>
                <p className="text-[11px] text-[#56665E] text-center">
                  Buat akun pelanggan dan langsung masuk menggunakan akun Google Anda.
                </p>
              </div>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-[#173C32]/15 w-full" />
                <span className="bg-white px-3 text-xs text-[#56665E] font-medium shrink-0">
                  atau daftar dengan email
                </span>
                <div className="border-t border-[#173C32]/15 w-full" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="reg-fullname" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Nadia Kusuma"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean placeholder:text-[#56665E]/50"
                    required
                  />
                  {errors.fullName && <p className="mt-1 text-xs text-[#B42318]">{errors.fullName}</p>}
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                    Alamat Email
                  </label>
                  <input
                    id="reg-email"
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
                  <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                    Nomor Telepon / WhatsApp
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="081234567890"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean placeholder:text-[#56665E]/50"
                    required
                  />
                  {errors.phone && <p className="mt-1 text-xs text-[#B42318]">{errors.phone}</p>}
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                    Kata Sandi (Minimal 8 karakter, huruf dan angka)
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Buat kata sandi kuat"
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

                <div>
                  <label htmlFor="reg-confirm-password" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                    Konfirmasi Kata Sandi
                  </label>
                  <input
                    id="reg-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean"
                    required
                  />
                  {errors.confirmPassword && (
                    <p className="mt-1 text-xs text-[#B42318]">{errors.confirmPassword}</p>
                  )}
                </div>

                <div className="pt-1">
                  <label htmlFor="reg-terms" className="flex items-start gap-2.5">
                    <input
                      id="reg-terms"
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-1 w-4 h-4 text-[#173C32] border-[#173C32]/30 rounded focus:ring-[#173C32]"
                    />
                    <span className="text-xs text-[#56665E] leading-relaxed">
                      Saya menyetujui{' '}
                      <Link to="/terms" className="text-[#173C32] underline font-medium">
                        Syarat dan Ketentuan
                      </Link>{' '}
                      serta{' '}
                      <Link to="/privacy" className="text-[#173C32] underline font-medium">
                        Kebijakan Privasi
                      </Link>{' '}
                      CleanHome.
                    </span>
                  </label>
                  {errors.termsAccepted && (
                    <p className="mt-1 text-xs text-[#B42318]">{errors.termsAccepted}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || isGoogleSubmitting}
                  className="w-full min-h-[44px] py-3 px-4 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
                >
                  {isSubmitting ? 'Mendaftarkan Akun...' : 'Buat Akun'}
                </button>
              </form>

              <div className="pt-4 border-t border-[#173C32]/10 text-center text-xs text-[#56665E]">
                Sudah memiliki akun CleanHome?{' '}
                <Link to="/login" className="font-semibold text-[#173C32] hover:underline focus-clean">
                  Masuk ke Akun
                </Link>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Preview Mode Google Register Dialog */}
      {showLocalGoogleModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="local-google-reg-title"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#173C32]/15 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GoogleIcon className="w-5 h-5" />
                <h2 id="local-google-reg-title" className="text-base font-bold text-[#173C32]">
                  Daftar dengan Akun Google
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
              Mode pratinjau lokal aktif (Supabase belum diisi di .env.local). Masukkan nama dan email Google Anda untuk langsung mendaftar dan masuk.
            </p>
            <form onSubmit={handleLocalGoogleRegisterSubmit} className="space-y-3">
              <div>
                <label htmlFor="preview-google-reg-name" className="block text-xs font-semibold text-[#1C2A24] mb-1">
                  Nama Lengkap
                </label>
                <input
                  id="preview-google-reg-name"
                  type="text"
                  required
                  value={localGoogleName}
                  onChange={(e) => setLocalGoogleName(e.target.value)}
                  placeholder="Nama Lengkap Anda"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                />
              </div>
              <div>
                <label htmlFor="preview-google-reg-email" className="block text-xs font-semibold text-[#1C2A24] mb-1">
                  Alamat Email Google
                </label>
                <input
                  id="preview-google-reg-email"
                  type="email"
                  required
                  value={localGoogleEmail}
                  onChange={(e) => setLocalGoogleEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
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
                  {isGoogleSubmitting ? 'Mendaftarkan...' : 'Lanjutkan Pendaftaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
