import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { adminLoginSchema } from '../schemas';
import { Eye, EyeOff, AlertCircle, Lock } from 'lucide-react';

export const AdminLoginPage: React.FC = () => {
  const { loginAsAdmin, user, isAdmin } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // If already logged in as Admin, jump directly to Admin Dashboard
  React.useEffect(() => {
    if (user && isAdmin) {
      navigate('/admin', { replace: true });
    }
  }, [user, isAdmin, navigate]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setErrors({});

    const validation = adminLoginSchema.safeParse({ username, password });
    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        fieldErrors[String(issue.path[0])] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    const res = await loginAsAdmin(username, password);
    setIsSubmitting(false);

    if (res.error) {
      setServerError(res.error);
      return;
    }

    navigate('/admin', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#173C32] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-3">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#245746] border border-[#A6E3C6]/25 flex items-center justify-center">
          <Lock className="w-6 h-6 text-[#A6E3C6]" aria-hidden="true" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#F6F2E9]">
          Portal Login Admin
        </h1>
        <p className="text-xs sm:text-sm text-[#A6E3C6]">
          Area operasional khusus pengelola utama CleanHome.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-[#F6F2E9] rounded-2xl p-6 sm:p-8 shadow-xl border border-white/10 space-y-6">
          {serverError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-[#B42318]/25 flex items-start gap-2.5 text-xs text-[#B42318]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="admin-username" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                Username Admin
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username Admin"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean"
                required
              />
              {errors.username && <p className="mt-1 text-xs text-[#B42318]">{errors.username}</p>}
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi Admin"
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

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[44px] py-3 px-4 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
            >
              {isSubmitting ? 'Memverifikasi Otorisasi...' : 'Masuk ke Dashboard Admin'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
