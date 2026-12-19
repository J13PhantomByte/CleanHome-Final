import React, { useState, useEffect } from 'react';
import { useAuth } from '../features/auth/AuthContext';
import { profileSchema } from '../schemas';
import { User, Mail, Phone, CheckCircle, AlertCircle, Save, ShieldCheck } from 'lucide-react';

export const ProfilePage: React.FC = () => {
  const { user, profile, updateProfile } = useAuth();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
      setAddress(profile.address || '');
    } else if (user?.user_metadata?.full_name) {
      setFullName(user.user_metadata.full_name);
    }
  }, [profile, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccessMessage(null);
    setErrors({});

    const validation = profileSchema.safeParse({ fullName, phone, address });
    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        const path = issue.path[0] as string;
        fieldErrors[path] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    const result = await updateProfile({ fullName, phone, address });
    setIsSubmitting(false);

    if (result.error) {
      setServerError(result.error);
    } else {
      setSuccessMessage('Profil pelanggan berhasil diperbarui.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div className="clean-card p-6 sm:p-8 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#245746]">
          Pengaturan Akun & Kontak
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32]">
          Profil Pelanggan
        </h1>
        <p className="text-xs sm:text-sm text-[#56665E]">
          Kelola nama pemesan, nomor telepon, dan alamat hunian utama untuk mempercepat pengisian
          formulir reservasi.
        </p>
      </div>

      <div className="clean-card p-6 sm:p-8 space-y-6">
        {successMessage && (
          <div className="p-4 rounded-xl bg-[#A6E3C6]/35 border border-[#245746]/20 flex items-center gap-2.5 text-xs font-medium text-[#173C32]">
            <CheckCircle className="w-4 h-4 text-[#245746] shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        )}

        {serverError && (
          <div className="p-4 rounded-xl bg-red-50 border border-[#B42318]/20 flex items-center gap-2.5 text-xs font-medium text-[#B42318]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="profile-email" className="block text-xs font-semibold text-[#173C32] mb-1">
              Alamat Email (Akun Utama)
            </label>
            <div className="relative">
              <input
                id="profile-email"
                type="email"
                disabled
                value={user?.email || ''}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/10 bg-[#F6F2E9] text-[#56665E] pl-10 cursor-not-allowed select-none"
              />
              <Mail
                className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
            <p className="mt-1 text-[11px] text-[#56665E]">
              Email terikat pada akun CleanHome Anda dan tidak dapat diubah langsung dari formulir ini.
            </p>
          </div>

          <div>
            <label htmlFor="profile-fullname" className="block text-xs font-semibold text-[#173C32] mb-1">
              Nama Lengkap Pemesan
            </label>
            <div className="relative">
              <input
                id="profile-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nama lengkap Anda"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean pl-10"
                required
              />
              <User
                className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
            {errors.fullName && <p className="mt-1 text-xs text-[#B42318]">{errors.fullName}</p>}
          </div>

          <div>
            <label htmlFor="profile-phone" className="block text-xs font-semibold text-[#173C32] mb-1">
              Nomor Telepon / WhatsApp
            </label>
            <div className="relative">
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean pl-10"
              />
              <Phone
                className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
            {errors.phone && <p className="mt-1 text-xs text-[#B42318]">{errors.phone}</p>}
            <p className="mt-1 text-[11px] text-[#56665E]">
              Digunakan oleh petugas untuk koordinasi kedatangan di lokasi.
            </p>
          </div>

          <div>
            <label htmlFor="profile-address" className="block text-xs font-semibold text-[#173C32] mb-1">
              Alamat Hunian Utama
            </label>
            <textarea
              id="profile-address"
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Nama jalan, nomor rumah atau apartemen, unit, lantai..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean"
            />
            {errors.address && <p className="mt-1 text-xs text-[#B42318]">{errors.address}</p>}
          </div>

          <div className="p-3.5 rounded-xl bg-[#F6F2E9] border border-[#173C32]/10 flex items-center gap-2.5 text-xs text-[#56665E]">
            <ShieldCheck className="w-4 h-4 text-[#245746] shrink-0" aria-hidden="true" />
            <span>
              Data profil Anda dilindungi kebijakan isolasi akses pengguna (Row-Level Security).
            </span>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
            >
              <Save className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
              <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
