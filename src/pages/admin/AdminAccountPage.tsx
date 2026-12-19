import React, { useState, useEffect } from 'react';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { adminUsernameSchema, adminPasswordSchema } from '../../schemas';
import { ShieldCheck, KeyRound, UserCog, Eye, EyeOff, AlertTriangle } from 'lucide-react';

export const AdminAccountPage: React.FC = () => {
  const { profile, updateAdminUsername, updateAdminPassword } = useAuth();
  const { showToast } = useToast();

  // Username form
  const [newUsername, setNewUsername] = useState(profile?.username || '');
  const [usernamePassword, setUsernamePassword] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [isSavingUsername, setIsSavingUsername] = useState(false);

  // Sync username input whenever profile updates in real time (same tab or across tabs)
  useEffect(() => {
    if (profile?.username) {
      setNewUsername(profile.username);
    }
  }, [profile?.username]);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = adminUsernameSchema.safeParse({
      newUsername,
      currentPassword: usernamePassword,
    });
    if (!parsed.success) {
      setUsernameError(parsed.error.issues[0]?.message || 'Periksa format username.');
      return;
    }

    setUsernameError(null);
    setIsSavingUsername(true);
    const res = await updateAdminUsername(parsed.data.newUsername, parsed.data.currentPassword);
    setIsSavingUsername(false);

    if (res.error) {
      setUsernameError(res.error);
      return;
    }

    setUsernamePassword('');
    showToast({
      type: 'success',
      title: 'Username Admin diperbarui',
      description: `Username aktif langsung diperbarui menjadi "${parsed.data.newUsername}" secara real-time.`,
    });
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = adminPasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmNewPassword,
    });
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message || 'Periksa persyaratan kata sandi baru.');
      return;
    }

    setPasswordError(null);
    setIsSavingPassword(true);
    const res = await updateAdminPassword(parsed.data.currentPassword, parsed.data.newPassword);
    setIsSavingPassword(false);

    if (res.error) {
      setPasswordError(res.error);
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    showToast({
      type: 'success',
      title: 'Kata sandi Admin diperbarui',
      description: 'Kata sandi baru langsung aktif dan tersinkronisasi secara real-time.',
    });
  };

  const isUsingDefaultUsername = (profile?.username || '').toLowerCase() === 'admin';

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="clean-card p-5 flex items-start gap-3.5 bg-[#173C32] text-white">
        <ShieldCheck className="w-6 h-6 text-[#A6E3C6] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="font-serif-luxury text-lg font-bold">Keamanan Akun Admin Utama</h2>
          <p className="text-xs text-[#F6F2E9]/85 leading-relaxed">
            Setiap perubahan username maupun kata sandi memerlukan verifikasi kata sandi saat ini
            dan langsung diterapkan secara real-time di database serta seluruh tab aktif.
          </p>
        </div>
      </div>

      {isUsingDefaultUsername && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300/60 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">
            Anda masih menggunakan kredensial bawaan (<strong>admin</strong>). Untuk keamanan
            operasional produksi, segera ganti username dan kata sandi Admin Anda melalui formulir
            di bawah ini.
          </p>
        </div>
      )}

      {/* Update Username Form */}
      <form onSubmit={handleUpdateUsername} className="clean-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <UserCog className="w-5 h-5 text-[#245746]" aria-hidden="true" />
          <div>
            <h3 className="font-serif-luxury text-base font-bold text-[#173C32]">
              Ubah Username Admin
            </h3>
            <p className="text-xs text-[#56665E]">
              Username aktif saat ini: <strong className="text-[#173C32]">@{profile?.username || '-'}</strong>
            </p>
          </div>
        </div>

        {usernameError && (
          <div className="p-3 rounded-xl bg-red-50 border border-[#B42318]/25 text-xs font-medium text-[#B42318]">
            {usernameError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="admin-new-username" className="block text-xs font-semibold text-[#173C32]">
              Username Baru
            </label>
            <input
              id="admin-new-username"
              type="text"
              required
              autoComplete="username"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="contoh: pengelola.cleanhome"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-user-verify-pass" className="block text-xs font-semibold text-[#173C32]">
              Kata Sandi Saat Ini (Verifikasi)
            </label>
            <input
              id="admin-user-verify-pass"
              type="password"
              required
              autoComplete="current-password"
              value={usernamePassword}
              onChange={(e) => setUsernamePassword(e.target.value)}
              placeholder="Masukkan kata sandi saat ini"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSavingUsername}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#173C32] hover:bg-[#245746] text-white text-xs sm:text-sm font-semibold focus-clean disabled:opacity-50"
          >
            {isSavingUsername ? 'Memperbarui...' : 'Perbarui Username'}
          </button>
        </div>
      </form>

      {/* Update Password Form */}
      <form onSubmit={handleUpdatePassword} className="clean-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[#245746]" aria-hidden="true" />
            <div>
              <h3 className="font-serif-luxury text-base font-bold text-[#173C32]">
                Ubah Kata Sandi Admin
              </h3>
              <p className="text-xs text-[#56665E]">
                Minimal 8 karakter dengan kombinasi huruf dan angka.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[#245746] hover:bg-[#F6F2E9] inline-flex items-center gap-1.5 focus-clean"
          >
            {showPasswords ? (
              <>
                <EyeOff className="w-4 h-4" aria-hidden="true" />
                <span>Sembunyikan</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4" aria-hidden="true" />
                <span>Tampilkan</span>
              </>
            )}
          </button>
        </div>

        {passwordError && (
          <div className="p-3 rounded-xl bg-red-50 border border-[#B42318]/25 text-xs font-medium text-[#B42318]">
            {passwordError}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="admin-cur-pass" className="block text-xs font-semibold text-[#173C32]">
            Kata Sandi Saat Ini
          </label>
          <input
            id="admin-cur-pass"
            type={showPasswords ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="admin-new-pass" className="block text-xs font-semibold text-[#173C32]">
              Kata Sandi Baru
            </label>
            <input
              id="admin-new-pass"
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-confirm-pass" className="block text-xs font-semibold text-[#173C32]">
              Konfirmasi Kata Sandi Baru
            </label>
            <input
              id="admin-confirm-pass"
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSavingPassword}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#173C32] hover:bg-[#245746] text-white text-xs sm:text-sm font-semibold focus-clean disabled:opacity-50"
          >
            {isSavingPassword ? 'Memperbarui...' : 'Simpan Kata Sandi Baru'}
          </button>
        </div>
      </form>
    </div>
  );
};
