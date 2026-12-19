import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  fetchCustomerBookings,
  fetchBusinessSettings,
  customerCancelOwnBooking,
  customerSubmitPayment,
  getPaymentProofSignedUrl,
  validatePaymentProofFile,
  subscribeToCleanHomeRealtime,
} from '../services/cleanhomeApi';
import { formatRupiah, formatDateID, DEFAULT_BUSINESS_SETTINGS } from '../lib/supabase';
import { Booking, BookingStatus, BusinessSettings, PaymentMethod } from '../types';
import { BookingStatusBadge, PaymentStatusBadge } from '../components/common/StatusLabels';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { LocationMap } from '../components/maps/LocationMap';
import {
  Calendar,
  Clock,
  MapPin,
  Plus,
  Upload,
  FileCheck,
  AlertCircle,
  X,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';

export const BookingsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | BookingStatus>('ALL');

  // Detail & Payment Modal
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [viewingProofUrl, setViewingProofUrl] = useState<string | null>(null);

  // Cancel confirmation dialog
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const loadBookings = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setIsLoading(true);
      setLoadError(null);
      const [bRes, sRes] = await Promise.all([
        fetchCustomerBookings(user.id),
        fetchBusinessSettings(),
      ]);
      if (bRes.error) {
        setLoadError(bRes.error);
      } else {
        setBookings(bRes.data);
        setSelectedBooking((prev) =>
          prev ? bRes.data.find((item) => item.id === prev.id) || null : null
        );
      }
      setSettings(sRes.data);
      if (!silent) setIsLoading(false);
    },
    [user]
  );

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  // Realtime sync with Admin approvals, job status changes, and payment verification
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToCleanHomeRealtime({
      channelKey: `customer-bookings-${user.id}`,
      customerId: user.id,
      onSync: (reason) => {
        loadBookings(true);
        if (reason === 'booking_updated' || reason === 'payment_updated') {
          showToast({
            type: 'info',
            title: 'Status pesanan diperbarui',
            description: 'Pembaruan terbaru dari Admin telah disinkronkan secara otomatis.',
          });
        }
      },
    });
    return unsubscribe;
  }, [user, loadBookings, showToast]);

  // Escape key handler for modal
  useEffect(() => {
    if (!selectedBooking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedBooking(null);
        setViewingProofUrl(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedBooking]);

  const openDetailModal = (booking: Booking) => {
    setSelectedBooking(booking);
    setPaymentMethod(booking.payment?.payment_method || 'BANK_TRANSFER');
    setProofFile(null);
    setPaymentError(null);
    setViewingProofUrl(null);
  };

  const handleConfirmCancel = async () => {
    if (!user || !cancelTarget) return;
    setIsCancelling(true);
    const res = await customerCancelOwnBooking(cancelTarget.id, user.id);
    setIsCancelling(false);
    setCancelTarget(null);

    if (res.error) {
      showToast({ type: 'error', title: 'Gagal membatalkan', description: res.error });
    } else {
      showToast({
        type: 'success',
        title: 'Pesanan dibatalkan',
        description: `Pesanan ${cancelTarget.booking_code} berhasil dibatalkan.`,
      });
      loadBookings(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPaymentError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setProofFile(null);
      return;
    }
    const err = validatePaymentProofFile(file);
    if (err) {
      setPaymentError(err);
      setProofFile(null);
      return;
    }
    setProofFile(file);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedBooking) return;
    setPaymentError(null);

    setIsSubmittingPayment(true);
    const res = await customerSubmitPayment({
      bookingId: selectedBooking.id,
      customerId: user.id,
      paymentMethod,
      proofFile,
    });
    setIsSubmittingPayment(false);

    if (res.error) {
      setPaymentError(res.error);
      return;
    }

    setProofFile(null);
    showToast({
      type: 'success',
      title: 'Konfirmasi pembayaran dikirim',
      description: 'Admin akan memeriksa bukti pembayaran Anda segera.',
    });
    loadBookings(true);
  };

  const handleViewOwnProof = async (proofPath: string) => {
    const res = await getPaymentProofSignedUrl(proofPath);
    if (res.error || !res.url) {
      showToast({ type: 'error', title: 'Gagal membuka bukti', description: res.error || undefined });
      return;
    }
    setViewingProofUrl(res.url);
  };

  const filteredBookings =
    statusFilter === 'ALL'
      ? bookings
      : bookings.filter((b) => b.booking_status === statusFilter);

  const filterOptions: Array<{ key: 'ALL' | BookingStatus; label: string }> = [
    { key: 'ALL', label: `Semua (${bookings.length})` },
    { key: 'PENDING', label: `Menunggu (${bookings.filter((b) => b.booking_status === 'PENDING').length})` },
    { key: 'APPROVED', label: `Disetujui (${bookings.filter((b) => b.booking_status === 'APPROVED').length})` },
    { key: 'IN_PROGRESS', label: `Dikerjakan (${bookings.filter((b) => b.booking_status === 'IN_PROGRESS').length})` },
    { key: 'COMPLETED', label: `Selesai (${bookings.filter((b) => b.booking_status === 'COMPLETED').length})` },
    { key: 'REJECTED', label: `Ditolak (${bookings.filter((b) => b.booking_status === 'REJECTED').length})` },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 bg-white rounded-2xl border border-[#173C32]/10">
        <div>
          <p className="text-xs font-semibold text-[#245746]">Pelacakan Pesanan dan Pembayaran</p>
          <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32] mt-1">
            Pesanan Saya
          </h1>
          <p className="text-xs sm:text-sm text-[#56665E] mt-1">
            Pantau persetujuan Admin, status pengerjaan di lokasi, dan verifikasi pembayaran secara real-time.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => loadBookings()}
            aria-label="Segarkan daftar pesanan"
            className="min-h-[44px] px-3.5 py-2.5 text-xs font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#EAE3D5] rounded-xl focus-clean inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Segarkan</span>
          </button>
          <Link
            to="/dashboard/book"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
            <span>Buat Pesanan Baru</span>
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter status pesanan">
        {filterOptions.map((opt) => (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={statusFilter === opt.key}
            onClick={() => setStatusFilter(opt.key)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors focus-clean ${
              statusFilter === opt.key
                ? 'bg-[#173C32] text-white'
                : 'bg-white text-[#56665E] border border-[#173C32]/12 hover:text-[#173C32]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Content States: Loading / Error / Empty / Data */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-white rounded-2xl border border-[#173C32]/10 animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <div className="p-10 bg-white rounded-2xl border border-[#B42318]/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-[#B42318] mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#173C32]">Gagal memuat daftar pesanan</p>
          <p className="text-xs text-[#56665E]">{loadError}</p>
          <button
            type="button"
            onClick={() => loadBookings()}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#173C32] rounded-xl"
          >
            Coba Lagi
          </button>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-[#173C32]/10 space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-[#F6F2E9] text-[#56665E] flex items-center justify-center">
            <Calendar className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#173C32]">Belum Ada Pesanan</h2>
            <p className="text-xs text-[#56665E] max-w-sm mx-auto">
              {statusFilter === 'ALL'
                ? 'Anda belum memiliki pesanan kebersihan rumah. Mulai dengan memilih paket layanan yang tersedia.'
                : 'Tidak ada pesanan dengan status yang dipilih.'}
            </p>
          </div>
          <Link
            to="/dashboard/book"
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl focus-clean"
          >
            Pesan Layanan Sekarang
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBookings.map((booking) => (
            <article
              key={booking.id}
              className="clean-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#245746]">
                    {booking.booking_code}
                  </span>
                  <BookingStatusBadge status={booking.booking_status} />
                  {booking.payment && <PaymentStatusBadge status={booking.payment.payment_status} />}
                </div>

                <h2 className="text-base font-bold text-[#173C32]">
                  {booking.items.length > 0
                    ? booking.items
                        .map((i) => `${i.service_name_snapshot}${i.quantity > 1 ? ` (x${i.quantity})` : ''}`)
                        .join(', ')
                    : 'Layanan Kebersihan Rumah'}
                </h2>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#56665E]">
                  <span className="inline-flex items-center gap-1.5 num-tabular">
                    <Calendar className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                    {formatDateID(booking.booking_date)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 num-tabular">
                    <Clock className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                    {booking.booking_time} WIB ({booking.duration_total_minutes} mnt)
                  </span>
                  <span className="inline-flex items-center gap-1.5 truncate max-w-md">
                    <MapPin className="w-3.5 h-3.5 text-[#245746] shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {booking.address}, {booking.district}, {booking.city}
                    </span>
                  </span>
                </div>

                {booking.rejection_reason && (
                  <p className="text-xs text-[#B42318] bg-red-50 px-3 py-2 rounded-lg border border-[#B42318]/20">
                    <strong>Alasan Penolakan:</strong> {booking.rejection_reason}
                  </p>
                )}

                {booking.admin_notes && (
                  <p className="text-xs text-[#173C32] bg-[#F6F2E9] px-3 py-2 rounded-lg border border-[#173C32]/10">
                    <strong>Catatan Admin:</strong> {booking.admin_notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#173C32]/10">
                <div className="text-left lg:text-right">
                  <span className="text-[11px] text-[#56665E] block">Total Tagihan</span>
                  <span className="text-lg font-bold text-[#173C32] num-tabular">
                    {formatRupiah(booking.total_price)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openDetailModal(booking)}
                    className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean"
                  >
                    Rincian & Bayar
                  </button>

                  {booking.booking_status === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(booking)}
                      className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#B42318] hover:bg-red-50 border border-[#B42318]/25 rounded-xl transition-colors focus-clean"
                    >
                      Batalkan
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Booking Detail, Tracking Timeline & Manual Payment Proof Upload Modal */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedBooking(null);
              setViewingProofUrl(null);
            }
          }}
        >
          <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-[#173C32]/15 overflow-hidden my-8">
            <div className="px-6 py-4 bg-[#F6F2E9] border-b border-[#173C32]/10 flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#245746]">{selectedBooking.booking_code}</p>
                <h2 id="booking-detail-title" className="text-lg font-serif-luxury font-bold text-[#173C32]">
                  Rincian Pesanan dan Pembayaran
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedBooking(null);
                  setViewingProofUrl(null);
                }}
                aria-label="Tutup rincian pesanan"
                className="p-2 text-[#56665E] hover:text-[#173C32] rounded-lg focus-clean"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 max-h-[78vh] overflow-y-auto space-y-6">
              {/* Dual Status Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#F6F2E9] border border-[#173C32]/10">
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#56665E] block">Status Pesanan</span>
                  <BookingStatusBadge status={selectedBooking.booking_status} />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#56665E] block">Status Pembayaran</span>
                  <PaymentStatusBadge status={selectedBooking.payment?.payment_status || 'UNPAID'} />
                </div>
                <div className="space-y-1 text-right">
                  <span className="text-[11px] font-semibold text-[#56665E] block">Total Tagihan</span>
                  <span className="text-lg font-bold text-[#173C32] num-tabular">
                    {formatRupiah(selectedBooking.total_price)}
                  </span>
                </div>
              </div>

              {/* Service Items Snapshot */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-[#173C32]">Layanan Dipesan</h3>
                <div className="rounded-xl border border-[#173C32]/10 divide-y divide-[#173C32]/10">
                  {selectedBooking.items.map((item) => (
                    <div key={item.id} className="px-4 py-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-[#173C32]">{item.service_name_snapshot}</p>
                        <p className="text-[#56665E] num-tabular">
                          {item.quantity} x {formatRupiah(item.unit_price)}
                        </p>
                      </div>
                      <span className="font-bold text-[#173C32] num-tabular">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Schedule & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-[#F6F2E9]/70 border border-[#173C32]/10 space-y-1.5">
                  <p className="font-bold text-[#173C32]">Jadwal Kunjungan</p>
                  <p className="text-[#56665E] num-tabular">
                    {formatDateID(selectedBooking.booking_date)} · Pukul {selectedBooking.booking_time} WIB
                  </p>
                  <p className="text-[#56665E] num-tabular">
                    Estimasi durasi: {selectedBooking.duration_total_minutes} Menit
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F6F2E9]/70 border border-[#173C32]/10 space-y-1.5">
                  <p className="font-bold text-[#173C32]">Alamat Layanan</p>
                  <p className="text-[#56665E]">
                    {selectedBooking.address}, {selectedBooking.district}, {selectedBooking.city},{' '}
                    {selectedBooking.province} {selectedBooking.postal_code}
                  </p>
                  <p className="text-[#56665E] num-tabular">
                    Kontak: {selectedBooking.customer_name_snapshot} ({selectedBooking.customer_phone_snapshot})
                  </p>
                </div>
              </div>

              {selectedBooking.latitude !== null && selectedBooking.longitude !== null && (
                <LocationMap
                  markers={[
                    {
                      id: selectedBooking.id,
                      lat: selectedBooking.latitude,
                      lng: selectedBooking.longitude,
                      title: selectedBooking.booking_code,
                      subtitle: selectedBooking.address,
                    },
                  ]}
                  className="h-44 w-full rounded-xl"
                />
              )}

              {/* Manual Payment Section */}
              {selectedBooking.booking_status !== 'REJECTED' &&
                selectedBooking.booking_status !== 'CANCELLED' && (
                  <div className="p-5 rounded-xl border border-[#173C32]/15 bg-white space-y-4">
                    <h3 className="text-sm font-bold text-[#173C32]">Informasi & Konfirmasi Pembayaran Manual</h3>

                    <div className="p-3.5 rounded-xl bg-[#F6F2E9] text-xs space-y-1.5 text-[#1C2A24]">
                      <p className="text-[#56665E]">{settings.payment_instructions}</p>
                      {settings.allow_bank_transfer && (
                        <div className="pt-2 border-t border-[#173C32]/10 space-y-1">
                          <p>
                            <strong>Bank:</strong> {settings.bank_name}
                          </p>
                          <p className="num-tabular">
                            <strong>No. Rekening:</strong> {settings.bank_account_number}
                          </p>
                          <p>
                            <strong>Atas Nama:</strong> {settings.bank_account_holder}
                          </p>
                        </div>
                      )}
                    </div>

                    {selectedBooking.payment?.rejection_reason && (
                      <div className="p-3 rounded-xl bg-red-50 border border-[#B42318]/25 text-xs text-[#B42318]">
                        <strong>Pembayaran sebelumnya ditolak Admin:</strong>{' '}
                        {selectedBooking.payment.rejection_reason}. Silakan unggah ulang bukti pembayaran yang valid.
                      </div>
                    )}

                    {selectedBooking.payment?.proof_url && (
                      <div className="flex items-center justify-between p-3 rounded-xl bg-[#A6E3C6]/25 border border-[#173C32]/15 text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-[#173C32]">
                          <FileCheck className="w-4 h-4 text-[#245746]" aria-hidden="true" />
                          Bukti pembayaran sudah diunggah (tersimpan privat)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleViewOwnProof(selectedBooking.payment!.proof_url!)}
                          className="font-semibold text-[#173C32] underline inline-flex items-center gap-1"
                        >
                          <span>Lihat Bukti</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {viewingProofUrl && (
                      <div className="p-3 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9] space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#173C32]">
                          <span>Pratinjau Bukti Pembayaran</span>
                          <button
                            type="button"
                            onClick={() => setViewingProofUrl(null)}
                            className="text-[#56665E] hover:text-[#173C32]"
                          >
                            Tutup
                          </button>
                        </div>
                        {viewingProofUrl.startsWith('data:application/pdf') ||
                        viewingProofUrl.includes('.pdf') ? (
                          <a
                            href={viewingProofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245746] underline"
                          >
                            Buka Dokumen PDF di Tab Baru
                          </a>
                        ) : (
                          <img
                            src={viewingProofUrl}
                            alt="Bukti transfer pembayaran"
                            className="max-h-64 rounded-lg object-contain mx-auto border border-[#173C32]/10"
                          />
                        )}
                      </div>
                    )}

                    {/* Allow upload only when UNPAID or REJECTED */}
                    {(selectedBooking.payment?.payment_status === 'UNPAID' ||
                      selectedBooking.payment?.payment_status === 'REJECTED') && (
                      <form onSubmit={handleSubmitPayment} className="space-y-3 pt-2 border-t border-[#173C32]/10">
                        {paymentError && (
                          <p className="text-xs text-[#B42318] bg-red-50 p-2.5 rounded-lg">{paymentError}</p>
                        )}

                        <div className="flex flex-wrap gap-3">
                          {settings.allow_bank_transfer && (
                            <label htmlFor="modal-pay-bank" className="inline-flex items-center gap-2 text-xs font-medium text-[#173C32]">
                              <input
                                id="modal-pay-bank"
                                type="radio"
                                checked={paymentMethod === 'BANK_TRANSFER'}
                                onChange={() => setPaymentMethod('BANK_TRANSFER')}
                              />
                              <span>Transfer Bank</span>
                            </label>
                          )}
                          {settings.allow_cash && (
                            <label htmlFor="modal-pay-cash" className="inline-flex items-center gap-2 text-xs font-medium text-[#173C32]">
                              <input
                                id="modal-pay-cash"
                                type="radio"
                                checked={paymentMethod === 'CASH'}
                                onChange={() => setPaymentMethod('CASH')}
                              />
                              <span>Tunai di Lokasi</span>
                            </label>
                          )}
                        </div>

                        {paymentMethod === 'BANK_TRANSFER' && (
                          <div>
                            <label htmlFor="payment-proof-input" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                              Unggah Bukti Transfer (JPG, PNG, WebP, atau PDF, maks 5 MB)
                            </label>
                            <input
                              id="payment-proof-input"
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              onChange={handleFileChange}
                              className="w-full text-xs text-[#56665E] file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#173C32] file:text-white hover:file:bg-[#245746]"
                            />
                            {proofFile && (
                              <p className="text-[11px] text-[#245746] mt-1">
                                File terpilih: {proofFile.name} ({Math.round(proofFile.size / 1024)} KB)
                              </p>
                            )}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={isSubmittingPayment}
                          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
                        >
                          <Upload className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
                          <span>
                            {isSubmittingPayment
                              ? 'Mengirim Konfirmasi...'
                              : paymentMethod === 'BANK_TRANSFER'
                              ? 'Kirim Bukti Pembayaran'
                              : 'Konfirmasi Pembayaran Tunai'}
                          </span>
                        </button>
                      </form>
                    )}
                  </div>
                )}

              {/* Status History Timeline */}
              {selectedBooking.history.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#173C32]">Riwayat Status Pesanan</h3>
                  <ol className="space-y-2 border-l-2 border-[#A6E3C6] pl-4 ml-1">
                    {selectedBooking.history.map((h) => (
                      <li key={h.id} className="text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#173C32]">{h.new_status}</span>
                          <span className="text-[11px] text-[#56665E] num-tabular">
                            {new Date(h.created_at).toLocaleString('id-ID')}
                          </span>
                        </div>
                        {h.notes && <p className="text-[#56665E]">{h.notes}</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Dialog */}
      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Batalkan Pesanan Ini?"
        description={`Pesanan ${cancelTarget?.booking_code || ''} akan dibatalkan dan tidak diproses lebih lanjut.`}
        confirmLabel="Ya, Batalkan Pesanan"
        variant="danger"
        isProcessing={isCancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
};
