import React, { useEffect, useState, useCallback } from 'react';
import {
  fetchBusinessSettings,
  adminUpdateBusinessSettings,
  fetchAdminLogs,
} from '../../services/cleanhomeApi';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { DEFAULT_BUSINESS_SETTINGS } from '../../lib/supabase';
import { BusinessSettings, PaymentPolicy, AdminLog } from '../../types';
import { Save, ShieldAlert, History } from 'lucide-react';

export const AdminSettingsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const loadAll = useCallback(async () => {
    const [setRes, logRes] = await Promise.all([fetchBusinessSettings(), fetchAdminLogs()]);
    setSettings(setRes.data);
    if (!logRes.error) setLogs(logRes.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!settings.allow_bank_transfer && !settings.allow_cash) {
      showToast({
        type: 'error',
        title: 'Metode pembayaran wajib tersedia',
        description: 'Aktifkan minimal satu metode pembayaran (Transfer Bank atau Tunai).',
      });
      return;
    }

    setIsSaving(true);
    const res = await adminUpdateBusinessSettings(
      {
        payment_policy: settings.payment_policy,
        allow_bank_transfer: settings.allow_bank_transfer,
        allow_cash: settings.allow_cash,
        bank_name: settings.bank_name.trim(),
        bank_account_number: settings.bank_account_number.trim(),
        bank_account_holder: settings.bank_account_holder.trim(),
        payment_instructions: settings.payment_instructions.trim(),
      },
      user.id
    );
    setIsSaving(false);

    if (res.error) {
      showToast({ type: 'error', title: 'Gagal menyimpan pengaturan', description: res.error });
      return;
    }

    showToast({
      type: 'success',
      title: 'Pengaturan bisnis disimpan',
      description: 'Informasi rekening dan kebijakan pembayaran langsung diperbarui untuk pelanggan.',
    });
    await loadAll();
  };

  if (isLoading) {
    return <div className="clean-card p-8 text-center text-sm text-[#56665E]">Memuat pengaturan...</div>;
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="clean-card p-5 sm:p-6 space-y-6">
        <div>
          <h2 className="font-serif-luxury text-lg font-bold text-[#173C32]">
            Kebijakan & Rekening Pembayaran Manual
          </h2>
          <p className="text-xs text-[#56665E] mt-1">
            Atur rekening tujuan transfer resmi dan waktu unggah bukti pembayaran pelanggan. Jangan
            gunakan nomor rekening fiktif saat operasional berjalan.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="payment-policy" className="block text-xs font-semibold text-[#173C32]">
              Kebijakan Waktu Pembayaran
            </label>
            <select
              id="payment-policy"
              value={settings.payment_policy}
              onChange={(e) =>
                setSettings((s) => ({ ...s, payment_policy: e.target.value as PaymentPolicy }))
              }
              className="w-full max-w-md min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            >
              <option value="FLEXIBLE">Fleksibel (Sebelum atau Sesudah Persetujuan Admin)</option>
              <option value="BEFORE_APPROVAL">Wajib Bayar / Unggah Bukti Sebelum Persetujuan</option>
              <option value="AFTER_APPROVAL">Bayar Setelah Pesanan Disetujui Admin</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#173C32] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allow_bank_transfer}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, allow_bank_transfer: e.target.checked }))
                }
                className="w-4 h-4 accent-[#173C32] rounded"
              />
              <span>Aktifkan Transfer Bank Manual</span>
            </label>
            <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#173C32] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allow_cash}
                onChange={(e) => setSettings((s) => ({ ...s, allow_cash: e.target.checked }))}
                className="w-4 h-4 accent-[#173C32] rounded"
              />
              <span>Aktifkan Pembayaran Tunai di Lokasi</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="space-y-1.5">
              <label htmlFor="bank-name" className="block text-xs font-semibold text-[#173C32]">
                Nama Bank Resmi
              </label>
              <input
                id="bank-name"
                type="text"
                value={settings.bank_name}
                onChange={(e) => setSettings((s) => ({ ...s, bank_name: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bank-number" className="block text-xs font-semibold text-[#173C32]">
                Nomor Rekening Resmi
              </label>
              <input
                id="bank-number"
                type="text"
                value={settings.bank_account_number}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, bank_account_number: e.target.value }))
                }
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] num-tabular focus-clean"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bank-holder" className="block text-xs font-semibold text-[#173C32]">
                Atas Nama Rekening
              </label>
              <input
                id="bank-holder"
                type="text"
                value={settings.bank_account_holder}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, bank_account_holder: e.target.value }))
                }
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pay-instructions" className="block text-xs font-semibold text-[#173C32]">
              Instruksi Pembayaran untuk Pelanggan
            </label>
            <textarea
              id="pay-instructions"
              rows={3}
              value={settings.payment_instructions}
              onChange={(e) =>
                setSettings((s) => ({ ...s, payment_instructions: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#173C32]/10">
          <p className="text-[11px] text-[#56665E] flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-[#245746] shrink-0" aria-hidden="true" />
            <span>Hanya Admin terverifikasi yang dapat mengubah konfigurasi ini.</span>
          </p>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#173C32] hover:bg-[#245746] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 focus-clean disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>
      </form>

      {/* Admin Audit Logs */}
      <div className="clean-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#173C32]/10 flex items-center gap-2">
          <History className="w-4 h-4 text-[#245746]" aria-hidden="true" />
          <h2 className="font-serif-luxury text-lg font-bold text-[#173C32]">
            Log Aktivitas Operasional Admin
          </h2>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#56665E]">
            Belum ada riwayat aktivitas admin tercatat.
          </div>
        ) : (
          <div className="divide-y divide-[#173C32]/10 max-h-96 overflow-y-auto">
            {logs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <span className="inline-block px-2 py-0.5 rounded bg-[#F6F2E9] text-[#173C32] font-bold text-[10px] tracking-wide">
                    {log.action}
                  </span>
                  <p className="text-[#173C32]">{log.description}</p>
                </div>
                <span className="text-[11px] text-[#56665E] num-tabular shrink-0">
                  {new Date(log.created_at).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
