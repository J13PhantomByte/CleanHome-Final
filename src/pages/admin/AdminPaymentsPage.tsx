import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  fetchAllBookingsForAdmin,
  getPaymentProofSignedUrl,
  adminVerifyPayment,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatRupiah, formatDateID } from '../../lib/supabase';
import { rejectReasonSchema } from '../../schemas';
import { Booking, PaymentStatus } from '../../types';
import { BookingStatusBadge, PaymentStatusBadge } from '../../components/common/StatusLabels';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  CreditCard,
  FileImage,
  CheckCircle2,
  XCircle,
  RefreshCcw,
  X,
  ExternalLink,
  Search,
} from 'lucide-react';

export const AdminPaymentsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [proofModal, setProofModal] = useState<{
    booking: Booking;
    signedUrl: string | null;
    isPdf: boolean;
    loading: boolean;
    error: string | null;
  } | null>(null);

  const [rejectTarget, setRejectTarget] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    booking: Booking;
    status: 'PAID' | 'REFUNDED';
    title: string;
    description: string;
    confirmLabel: string;
    variant?: 'primary' | 'danger';
  } | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetchAllBookingsForAdmin();
    if (!res.error) setBookings(res.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-payments-page',
      onSync: () => loadData(),
    });
    return unsub;
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        if (rejectTarget) setRejectTarget(null);
        else if (proofModal) setProofModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rejectTarget, proofModal, isProcessing]);

  const paymentRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings
      .filter((b) => b.payment !== null)
      .filter((b) => {
        if (statusFilter !== 'ALL' && b.payment?.payment_status !== statusFilter) return false;
        if (q) {
          const hay = [b.booking_code, b.customer_name_snapshot, b.customer_phone_snapshot]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [bookings, statusFilter, searchQuery]);

  const handleOpenProof = async (booking: Booking) => {
    const proofPath = booking.payment?.proof_url;
    if (!proofPath) return;

    const isPdf = proofPath.toLowerCase().endsWith('.pdf');
    setProofModal({
      booking,
      signedUrl: null,
      isPdf,
      loading: true,
      error: null,
    });

    const { url, error } = await getPaymentProofSignedUrl(proofPath);
    setProofModal((prev) =>
      prev
        ? {
            ...prev,
            signedUrl: url,
            isPdf: isPdf || Boolean(url?.startsWith('data:application/pdf')),
            loading: false,
            error,
          }
        : null
    );
  };

  const handleVerify = async (
    booking: Booking,
    newStatus: 'PAID' | 'REJECTED' | 'REFUNDED',
    reason?: string
  ) => {
    if (!user || !booking.payment) return false;
    setIsProcessing(true);
    const res = await adminVerifyPayment({
      paymentId: booking.payment.id,
      bookingId: booking.id,
      newStatus,
      adminId: user.id,
      rejectionReason: reason,
    });
    setIsProcessing(false);

    if (!res.success) {
      showToast({
        type: 'error',
        title: 'Gagal memverifikasi pembayaran',
        description: res.error || 'Terjadi kesalahan saat menyimpan status pembayaran.',
      });
      return false;
    }

    showToast({
      type: 'success',
      title: 'Status pembayaran diperbarui',
      description: `Pembayaran pesanan ${booking.booking_code} diperbarui menjadi ${newStatus}.`,
    });
    await loadData();
    return true;
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const parsed = rejectReasonSchema.safeParse({ reason: rejectReason });
    if (!parsed.success) {
      setRejectError(parsed.error.issues[0]?.message || 'Alasan penolakan wajib diisi.');
      return;
    }
    setRejectError(null);
    const ok = await handleVerify(rejectTarget, 'REJECTED', parsed.data.reason);
    if (ok) {
      setRejectTarget(null);
      setRejectReason('');
      setProofModal(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="clean-card p-4 sm:p-5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kode pesanan atau nama pelanggan..."
            aria-label="Cari pembayaran"
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PaymentStatus)}
          aria-label="Filter status pembayaran"
          className="sm:w-60 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
        >
          <option value="ALL">Semua Status Pembayaran</option>
          <option value="WAITING_VERIFICATION">Menunggu Verifikasi</option>
          <option value="UNPAID">Belum Dibayar</option>
          <option value="PAID">Lunas Terverifikasi</option>
          <option value="REJECTED">Ditolak</option>
          <option value="REFUNDED">Dana Dikembalikan</option>
        </select>
      </div>

      <div className="clean-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#56665E]">Memuat data pembayaran...</div>
        ) : paymentRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CreditCard className="w-8 h-8 text-[#56665E] mx-auto" aria-hidden="true" />
            <p className="text-base font-serif-luxury font-bold text-[#173C32]">
              Belum ada data pembayaran
            </p>
            <p className="text-xs text-[#56665E]">
              Bukti transfer manual maupun transaksi tunai dari pelanggan akan muncul di sini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F2E9] border-b border-[#173C32]/10 text-[11px] font-bold uppercase tracking-wider text-[#56665E]">
                  <th className="py-3.5 px-4">Pesanan & Pelanggan</th>
                  <th className="py-3.5 px-4">Metode & Bukti</th>
                  <th className="py-3.5 px-4">Status Pembayaran</th>
                  <th className="py-3.5 px-4">Status Pesanan</th>
                  <th className="py-3.5 px-4 text-right">Nominal</th>
                  <th className="py-3.5 px-4 text-right">Verifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10 text-sm">
                {paymentRows.map((bk) => {
                  const pay = bk.payment!;
                  return (
                    <tr key={pay.id} className="hover:bg-[#F6F2E9]/50 transition-colors">
                      <td className="py-4 px-4 align-top">
                        <div className="font-bold text-xs text-[#173C32] num-tabular">
                          {bk.booking_code}
                        </div>
                        <div className="font-semibold text-[#173C32] mt-0.5">
                          {bk.customer_name_snapshot}
                        </div>
                        <div className="text-xs text-[#56665E]">
                          Jadwal: {formatDateID(bk.booking_date)} · {bk.booking_time} WIB
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top space-y-1.5">
                        <div className="text-xs font-semibold text-[#173C32]">
                          {pay.payment_method === 'BANK_TRANSFER'
                            ? 'Transfer Bank Manual'
                            : 'Tunai di Lokasi'}
                        </div>
                        {pay.proof_url ? (
                          <button
                            type="button"
                            onClick={() => handleOpenProof(bk)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#A6E3C6]/40 hover:bg-[#A6E3C6]/70 text-xs font-semibold text-[#173C32] inline-flex items-center gap-1.5 focus-clean"
                          >
                            <FileImage className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Lihat Bukti (Private URL)</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[#56665E] block">
                            Belum ada berkas bukti
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 align-top space-y-1">
                        <PaymentStatusBadge status={pay.payment_status} />
                        {pay.rejection_reason && (
                          <p className="text-[11px] text-[#B42318] max-w-[200px]">
                            Alasan: {pay.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-4 align-top">
                        <BookingStatusBadge status={bk.booking_status} />
                      </td>
                      <td className="py-4 px-4 align-top text-right font-bold text-[#173C32] num-tabular whitespace-nowrap">
                        {formatRupiah(pay.amount)}
                      </td>
                      <td className="py-4 px-4 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {(pay.payment_status === 'WAITING_VERIFICATION' ||
                            (pay.payment_status === 'UNPAID' && pay.payment_method === 'CASH')) && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({
                                    booking: bk,
                                    status: 'PAID',
                                    title: `Setujui Pembayaran ${bk.booking_code}?`,
                                    description: `Pastikan dana sebesar ${formatRupiah(
                                      pay.amount
                                    )} telah benar-benar diterima sebelum menandai pembayaran Lunas Terverifikasi.`,
                                    confirmLabel: 'Ya, Tandai Lunas',
                                  })
                                }
                                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] inline-flex items-center gap-1 focus-clean"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Setujui Lunas</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTarget(bk);
                                  setRejectReason('');
                                  setRejectError(null);
                                }}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#B42318] bg-red-50 hover:bg-red-100 border border-[#B42318]/20 inline-flex items-center gap-1 focus-clean"
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Tolak</span>
                              </button>
                            </>
                          )}

                          {pay.payment_status === 'PAID' && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  booking: bk,
                                  status: 'REFUNDED',
                                  title: `Tandai Dana Dikembalikan (${bk.booking_code})?`,
                                  description:
                                    'Gunakan status ini jika pembayaran pelanggan telah dikembalikan (refund). Transaksi ini tidak lagi dihitung sebagai pendapatan bersih.',
                                  confirmLabel: 'Tandai Refunded',
                                  variant: 'danger',
                                })
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#56665E] bg-[#F6F2E9] hover:bg-neutral-200 border border-[#173C32]/15 inline-flex items-center gap-1 focus-clean"
                            >
                              <RefreshCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Tandai Refund</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Private Signed URL Proof Preview Modal */}
      {proofModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="proof-preview-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProofModal(null);
          }}
        >
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-[#173C32]/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-[#173C32] text-white flex items-center justify-between">
              <div>
                <h2 id="proof-preview-title" className="font-serif-luxury text-lg font-bold">
                  Bukti Pembayaran {proofModal.booking.booking_code}
                </h2>
                <p className="text-xs text-[#A6E3C6]">
                  Nominal tagihan: {formatRupiah(proofModal.booking.total_price)} · Akses tautan privat sementara
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofModal(null)}
                aria-label="Tutup pratinjau bukti"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10 focus-clean"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-[#F6F2E9]">
              {proofModal.loading ? (
                <p className="text-sm text-[#56665E] py-12">Membuat tautan aman sementara...</p>
              ) : proofModal.error || !proofModal.signedUrl ? (
                <p className="text-sm text-[#B42318] py-12">
                  {proofModal.error || 'Bukti pembayaran tidak dapat dimuat.'}
                </p>
              ) : proofModal.isPdf ? (
                <div className="text-center space-y-4 py-8">
                  <p className="text-sm text-[#173C32] font-medium">
                    Berkas bukti berformat PDF.
                  </p>
                  <a
                    href={proofModal.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#173C32] text-white text-xs font-semibold hover:bg-[#245746]"
                  >
                    <span>Buka PDF di Tab Baru</span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              ) : (
                <img
                  src={proofModal.signedUrl}
                  alt={`Bukti transfer ${proofModal.booking.booking_code}`}
                  className="max-h-[60vh] w-auto rounded-xl border border-[#173C32]/15 object-contain bg-white"
                />
              )}
            </div>

            <div className="px-6 py-4 bg-white border-t border-[#173C32]/10 flex flex-wrap items-center justify-end gap-2.5">
              {proofModal.booking.payment?.payment_status === 'WAITING_VERIFICATION' && (
                <>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => {
                      setRejectTarget(proofModal.booking);
                      setRejectReason('');
                      setRejectError(null);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-[#B42318] bg-red-50 hover:bg-red-100 border border-[#B42318]/20 focus-clean"
                  >
                    Tolak Bukti
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={async () => {
                      const ok = await handleVerify(proofModal.booking, 'PAID');
                      if (ok) setProofModal(null);
                    }}
                    className="min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] focus-clean"
                  >
                    Setujui Pembayaran Lunas
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setProofModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-[#56665E] hover:text-[#173C32] focus-clean"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Payment Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-[60] bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-payment-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isProcessing) setRejectTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmReject}
            className="w-full max-w-md bg-white rounded-2xl border border-[#173C32]/15 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="reject-payment-title" className="font-serif-luxury text-lg font-bold text-[#173C32]">
                  Tolak Bukti Pembayaran
                </h3>
                <p className="text-xs text-[#56665E] mt-1">
                  Jelaskan alasan penolakan agar pelanggan dapat mengunggah ulang bukti yang benar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                aria-label="Tutup form penolakan pembayaran"
                className="p-1.5 text-[#56665E] hover:text-[#173C32] rounded-lg focus-clean"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reject-pay-reason" className="block text-xs font-semibold text-[#173C32]">
                Alasan Penolakan (Wajib)
              </label>
              <textarea
                id="reject-pay-reason"
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  setRejectError(null);
                }}
                placeholder="Contoh: Nominal transfer belum sesuai total tagihan atau foto bukti buram."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
              />
              {rejectError && <p className="text-xs font-medium text-[#B42318]">{rejectError}</p>}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#173C32]/10">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setRejectTarget(null)}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#56665E] rounded-xl focus-clean"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isProcessing}
                className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#B42318] hover:bg-[#912018] rounded-xl focus-clean disabled:opacity-50"
              >
                {isProcessing ? 'Memproses...' : 'Tolak Pembayaran'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        description={confirmAction?.description || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Konfirmasi'}
        variant={confirmAction?.variant || 'primary'}
        isProcessing={isProcessing}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          await handleVerify(confirmAction.booking, confirmAction.status);
          setConfirmAction(null);
        }}
      />
    </div>
  );
};
