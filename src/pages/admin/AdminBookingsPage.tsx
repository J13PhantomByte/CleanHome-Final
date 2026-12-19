import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  fetchAllBookingsForAdmin,
  adminUpdateBookingStatus,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatRupiah, formatDateID } from '../../lib/supabase';
import { rejectReasonSchema } from '../../schemas';
import { Booking, BookingStatus } from '../../types';
import { BookingStatusBadge, PaymentStatusBadge } from '../../components/common/StatusLabels';
import { LocationMap } from '../../components/maps/LocationMap';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  Search,
  Eye,
  CheckCircle2,
  XCircle,
  PlayCircle,
  CheckCheck,
  MapPin,
  Phone,
  Calendar,
  Clock,
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';

const ITEMS_PER_PAGE = 8;

export const AdminBookingsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BookingStatus>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'schedule' | 'price'>('newest');
  const [page, setPage] = useState(1);

  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [adminNotesInput, setAdminNotesInput] = useState('');

  const [rejectModalBooking, setRejectModalBooking] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    booking: Booking;
    nextStatus: BookingStatus;
    title: string;
    description: string;
    confirmLabel: string;
    variant?: 'primary' | 'danger';
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadBookings = useCallback(async () => {
    const res = await fetchAllBookingsForAdmin();
    if (!res.error) {
      setBookings(res.data);
      setSelectedBooking((prev) =>
        prev ? res.data.find((b) => b.id === prev.id) || null : null
      );
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadBookings();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-bookings-page',
      onSync: () => loadBookings(),
    });
    return unsub;
  }, [loadBookings]);

  // Escape closes modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        if (rejectModalBooking) setRejectModalBooking(null);
        else if (selectedBooking) setSelectedBooking(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rejectModalBooking, selectedBooking, isSubmitting]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bookings.filter((b) => {
      if (statusFilter !== 'ALL' && b.booking_status !== statusFilter) return false;
      if (dateFilter && b.booking_date !== dateFilter) return false;
      if (q) {
        const hay = [
          b.booking_code,
          b.customer_name_snapshot,
          b.customer_phone_snapshot,
          b.address,
          b.city,
          b.district,
          ...b.items.map((i) => i.service_name_snapshot),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'price') return b.total_price - a.total_price;
      if (sortBy === 'schedule') {
        return `${a.booking_date}T${a.booking_time}`.localeCompare(
          `${b.booking_date}T${b.booking_time}`
        );
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [bookings, searchQuery, statusFilter, dateFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredBookings.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pagedBookings = filteredBookings.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const handleOpenDetail = (booking: Booking) => {
    setSelectedBooking(booking);
    setAdminNotesInput(booking.admin_notes || '');
  };

  const executeStatusUpdate = async (
    booking: Booking,
    newStatus: BookingStatus,
    options?: { notes?: string; rejectionReason?: string }
  ) => {
    if (!user) return;
    setIsSubmitting(true);
    const res = await adminUpdateBookingStatus({
      bookingId: booking.id,
      newStatus,
      adminId: user.id,
      notes: options?.notes,
      rejectionReason: options?.rejectionReason,
    });
    setIsSubmitting(false);

    if (!res.success) {
      showToast({
        type: 'error',
        title: 'Gagal memperbarui status',
        description: res.error || 'Terjadi kendala saat memperbarui pesanan.',
      });
      return false;
    }

    showToast({
      type: 'success',
      title: 'Status pesanan diperbarui',
      description: `Pesanan ${booking.booking_code} berhasil diubah menjadi ${newStatus}.`,
    });
    await loadBookings();
    return true;
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalBooking) return;
    const parsed = rejectReasonSchema.safeParse({ reason: rejectReason });
    if (!parsed.success) {
      setRejectError(parsed.error.issues[0]?.message || 'Alasan penolakan wajib diisi.');
      return;
    }
    setRejectError(null);
    const ok = await executeStatusUpdate(rejectModalBooking, 'REJECTED', {
      rejectionReason: parsed.data.reason,
      notes: adminNotesInput || undefined,
    });
    if (ok) {
      setRejectModalBooking(null);
      setRejectReason('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="clean-card p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-4 relative">
          <Search
            className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Cari kode, nama pelanggan, kota, layanan..."
            aria-label="Cari pesanan"
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] placeholder:text-[#56665E]/70 focus-clean"
          />
        </div>

        <div className="lg:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | BookingStatus);
              setPage(1);
            }}
            aria-label="Filter status pesanan"
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
          >
            <option value="ALL">Semua Status Pesanan</option>
            <option value="PENDING">Menunggu Persetujuan</option>
            <option value="APPROVED">Disetujui</option>
            <option value="IN_PROGRESS">Sedang Dikerjakan</option>
            <option value="COMPLETED">Selesai</option>
            <option value="REJECTED">Ditolak</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter tanggal kunjungan"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
          />
        </div>

        <div className="lg:col-span-3 flex gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'schedule' | 'price')}
            aria-label="Urutkan pesanan"
            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
          >
            <option value="newest">Urutkan: Terbaru</option>
            <option value="schedule">Urutkan: Jadwal Kunjungan</option>
            <option value="price">Urutkan: Nominal Tertinggi</option>
          </select>
          {(searchQuery || statusFilter !== 'ALL' || dateFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setDateFilter('');
                setPage(1);
              }}
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#A6E3C6]/40 border border-[#173C32]/15 focus-clean"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Bookings List / Table */}
      <div className="clean-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#56665E]">Memuat daftar pesanan...</div>
        ) : pagedBookings.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-base font-serif-luxury font-bold text-[#173C32]">
              Belum ada pesanan yang cocok
            </p>
            <p className="text-xs text-[#56665E]">
              Pesanan baru yang dibuat pelanggan akan muncul secara otomatis di sini secara real-time.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F2E9] border-b border-[#173C32]/10 text-[11px] font-bold uppercase tracking-wider text-[#56665E]">
                  <th className="py-3.5 px-4">Kode & Pelanggan</th>
                  <th className="py-3.5 px-4">Layanan & Jadwal</th>
                  <th className="py-3.5 px-4">Status Pesanan</th>
                  <th className="py-3.5 px-4">Pembayaran</th>
                  <th className="py-3.5 px-4 text-right">Total</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10 text-sm">
                {pagedBookings.map((bk) => (
                  <tr key={bk.id} className="hover:bg-[#F6F2E9]/50 transition-colors">
                    <td className="py-4 px-4 align-top">
                      <div className="font-bold text-xs text-[#173C32] num-tabular">
                        {bk.booking_code}
                      </div>
                      <div className="font-semibold text-[#173C32] mt-0.5">
                        {bk.customer_name_snapshot}
                      </div>
                      <div className="text-xs text-[#56665E]">{bk.customer_phone_snapshot}</div>
                    </td>
                    <td className="py-4 px-4 align-top">
                      <div className="font-medium text-[#173C32]">
                        {bk.items.map((i) => `${i.service_name_snapshot} (${i.quantity}x)`).join(', ')}
                      </div>
                      <div className="text-xs text-[#56665E] mt-1 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {formatDateID(bk.booking_date)} · {bk.booking_time} WIB
                        </span>
                      </div>
                      <div className="text-xs text-[#56665E] mt-0.5">
                        {bk.district}, {bk.city}
                      </div>
                    </td>
                    <td className="py-4 px-4 align-top">
                      <BookingStatusBadge status={bk.booking_status} />
                    </td>
                    <td className="py-4 px-4 align-top">
                      {bk.payment ? (
                        <div className="space-y-1">
                          <PaymentStatusBadge status={bk.payment.payment_status} />
                          <div className="text-[11px] text-[#56665E]">
                            {bk.payment.payment_method === 'BANK_TRANSFER'
                              ? 'Transfer Bank'
                              : 'Tunai di Lokasi'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-[#56665E]">Belum tercatat</span>
                      )}
                    </td>
                    <td className="py-4 px-4 align-top text-right font-bold text-[#173C32] num-tabular whitespace-nowrap">
                      {formatRupiah(bk.total_price)}
                    </td>
                    <td className="py-4 px-4 align-top text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(bk)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#A6E3C6]/45 border border-[#173C32]/15 inline-flex items-center gap-1 focus-clean"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Detail</span>
                        </button>

                        {bk.booking_status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  booking: bk,
                                  nextStatus: 'APPROVED',
                                  title: `Setujui Pesanan ${bk.booking_code}?`,
                                  description: `Sistem akan memeriksa potensi bentrok jadwal pada ${formatDateID(
                                    bk.booking_date
                                  )} pukul ${bk.booking_time} WIB sebelum menyetujui.`,
                                  confirmLabel: 'Ya, Setujui',
                                })
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] inline-flex items-center gap-1 focus-clean"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Setujui</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectModalBooking(bk);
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

                        {bk.booking_status === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                booking: bk,
                                nextStatus: 'IN_PROGRESS',
                                title: `Mulai Pengerjaan ${bk.booking_code}?`,
                                description:
                                  'Status pesanan akan berubah menjadi Sedang Dikerjakan dan langsung terlihat di dashboard pelanggan.',
                                confirmLabel: 'Mulai Pengerjaan',
                              })
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#9A5B13] bg-amber-50 hover:bg-amber-100 border border-amber-300/60 inline-flex items-center gap-1 focus-clean"
                          >
                            <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mulai</span>
                          </button>
                        )}

                        {bk.booking_status === 'IN_PROGRESS' && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                booking: bk,
                                nextStatus: 'COMPLETED',
                                title: `Selesaikan Pesanan ${bk.booking_code}?`,
                                description:
                                  'Pastikan seluruh pengerjaan di lokasi pelanggan telah selesai. Status akan berubah menjadi Selesai.',
                                confirmLabel: 'Tandai Selesai',
                              })
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#245746] hover:bg-[#173C32] inline-flex items-center gap-1 focus-clean"
                          >
                            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Selesai</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filteredBookings.length > ITEMS_PER_PAGE && (
          <div className="px-4 py-3.5 border-t border-[#173C32]/10 flex items-center justify-between gap-3 bg-white">
            <p className="text-xs text-[#56665E] num-tabular">
              Menampilkan {(safePage - 1) * ITEMS_PER_PAGE + 1} -{' '}
              {Math.min(safePage * ITEMS_PER_PAGE, filteredBookings.length)} dari{' '}
              {filteredBookings.length} pesanan
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[38px] px-3 rounded-lg border border-[#173C32]/15 text-xs font-semibold text-[#173C32] disabled:opacity-40 inline-flex items-center gap-1 focus-clean"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Sebelumnya</span>
              </button>
              <span className="text-xs font-semibold text-[#173C32] num-tabular">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[38px] px-3 rounded-lg border border-[#173C32]/15 text-xs font-semibold text-[#173C32] disabled:opacity-40 inline-flex items-center gap-1 focus-clean"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Booking Detail Modal */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-detail-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedBooking(null);
          }}
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl border border-[#173C32]/15 shadow-2xl overflow-hidden my-8 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-[#173C32] text-white flex items-center justify-between gap-4 shrink-0">
              <div>
                <h2
                  id="booking-detail-modal-title"
                  className="font-serif-luxury text-lg font-bold"
                >
                  Detail Pesanan {selectedBooking.booking_code}
                </h2>
                <p className="text-xs text-[#A6E3C6]">
                  Dibuat pada {new Date(selectedBooking.created_at).toLocaleString('id-ID')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                aria-label="Tutup detail pesanan"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10 focus-clean"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-6 overflow-y-auto">
              <div className="flex flex-wrap items-center gap-2">
                <BookingStatusBadge status={selectedBooking.booking_status} />
                {selectedBooking.payment && (
                  <PaymentStatusBadge status={selectedBooking.payment.payment_status} />
                )}
              </div>

              {/* Customer & Schedule */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#F6F2E9] space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#56665E]">
                    Informasi Pelanggan & Lokasi
                  </h3>
                  <p className="text-sm font-bold text-[#173C32]">
                    {selectedBooking.customer_name_snapshot}
                  </p>
                  <p className="text-xs text-[#173C32] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                    <span>{selectedBooking.customer_phone_snapshot}</span>
                  </p>
                  <p className="text-xs text-[#56665E] leading-relaxed flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#245746] mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedBooking.address}, Kec. {selectedBooking.district},{' '}
                      {selectedBooking.city}, {selectedBooking.province} {selectedBooking.postal_code}
                    </span>
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#F6F2E9] space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#56665E]">
                    Jadwal Kunjungan
                  </h3>
                  <p className="text-sm font-bold text-[#173C32] flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#245746]" aria-hidden="true" />
                    <span>{formatDateID(selectedBooking.booking_date)}</span>
                  </p>
                  <p className="text-xs text-[#173C32] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                    <span>
                      Pukul {selectedBooking.booking_time} WIB (Estimasi{' '}
                      {selectedBooking.duration_total_minutes} menit)
                    </span>
                  </p>
                  {selectedBooking.notes && (
                    <p className="text-xs text-[#56665E] pt-1 border-t border-[#173C32]/10">
                      Catatan pelanggan: {selectedBooking.notes}
                    </p>
                  )}
                </div>
              </div>

              {/* Coordinates Map if available */}
              {selectedBooking.latitude !== null && selectedBooking.longitude !== null && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#56665E]">
                      Titik Lokasi GPS Pelanggan
                    </h3>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${selectedBooking.latitude},${selectedBooking.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#245746] hover:underline"
                    >
                      <span>Buka Petunjuk Arah</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  <LocationMap
                    markers={[
                      {
                        id: selectedBooking.id,
                        lat: selectedBooking.latitude,
                        lng: selectedBooking.longitude,
                        title: selectedBooking.customer_name_snapshot,
                        subtitle: selectedBooking.address,
                        status: selectedBooking.booking_status,
                      },
                    ]}
                    className="h-52 w-full rounded-xl"
                  />
                </div>
              )}

              {/* Service Items */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#56665E]">
                  Rincian Layanan (Harga Terkunci Saat Pemesanan)
                </h3>
                <div className="border border-[#173C32]/10 rounded-xl divide-y divide-[#173C32]/10">
                  {selectedBooking.items.map((item) => (
                    <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="font-semibold text-[#173C32]">{item.service_name_snapshot}</p>
                        <p className="text-xs text-[#56665E] num-tabular">
                          {item.quantity} x {formatRupiah(item.unit_price)}
                        </p>
                      </div>
                      <span className="font-bold text-[#173C32] num-tabular">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </div>
                  ))}
                  <div className="p-3.5 bg-[#F6F2E9] flex items-center justify-between font-bold text-[#173C32]">
                    <span>Total Pesanan</span>
                    <span className="text-base num-tabular">
                      {formatRupiah(selectedBooking.total_price)}
                    </span>
                  </div>
                </div>
              </div>

              {selectedBooking.rejection_reason && (
                <div className="p-4 rounded-xl bg-red-50 border border-[#B42318]/20 text-xs text-[#B42318]">
                  <strong>Alasan Penolakan:</strong> {selectedBooking.rejection_reason}
                </div>
              )}

              {/* Optional Admin Notes for next action */}
              {['PENDING', 'APPROVED', 'IN_PROGRESS'].includes(selectedBooking.booking_status) && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-notes-input"
                    className="block text-xs font-semibold text-[#173C32]"
                  >
                    Catatan Operasional Admin (Opsional)
                  </label>
                  <textarea
                    id="admin-notes-input"
                    rows={2}
                    value={adminNotesInput}
                    onChange={(e) => setAdminNotesInput(e.target.value)}
                    placeholder="Contoh: Petugas membawa alat vakum khusus sofa."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
                  />
                </div>
              )}

              {/* Status History */}
              {selectedBooking.history.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#56665E]">
                    Riwayat Status Pesanan
                  </h3>
                  <div className="space-y-2">
                    {selectedBooking.history.map((h) => (
                      <div
                        key={h.id}
                        className="text-xs p-3 rounded-xl bg-[#F6F2E9]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                      >
                        <div>
                          <span className="font-semibold text-[#173C32]">
                            {h.old_status ? `${h.old_status} -> ${h.new_status}` : h.new_status}
                          </span>
                          {h.notes && <span className="text-[#56665E]"> · {h.notes}</span>}
                        </div>
                        <span className="text-[11px] text-[#56665E] num-tabular">
                          {new Date(h.created_at).toLocaleString('id-ID')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer actions inside Detail Modal */}
            <div className="px-6 py-4 bg-[#F6F2E9] border-t border-[#173C32]/10 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              {selectedBooking.booking_status === 'PENDING' && (
                <>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setRejectModalBooking(selectedBooking);
                      setRejectReason('');
                      setRejectError(null);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-[#B42318] bg-white border border-[#B42318]/25 hover:bg-red-50 focus-clean"
                  >
                    Tolak Pesanan
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      executeStatusUpdate(selectedBooking, 'APPROVED', {
                        notes: adminNotesInput || undefined,
                      })
                    }
                    className="min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] focus-clean"
                  >
                    Setujui Pesanan
                  </button>
                </>
              )}
              {selectedBooking.booking_status === 'APPROVED' && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() =>
                    executeStatusUpdate(selectedBooking, 'IN_PROGRESS', {
                      notes: adminNotesInput || undefined,
                    })
                  }
                  className="min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] focus-clean"
                >
                  Mulai Pengerjaan di Lokasi
                </button>
              )}
              {selectedBooking.booking_status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() =>
                    executeStatusUpdate(selectedBooking, 'COMPLETED', {
                      notes: adminNotesInput || undefined,
                    })
                  }
                  className="min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#245746] hover:bg-[#173C32] focus-clean"
                >
                  Tandai Pekerjaan Selesai
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-[#56665E] hover:text-[#173C32] focus-clean"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Rejection Reason Modal */}
      {rejectModalBooking && (
        <div
          className="fixed inset-0 z-[60] bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-booking-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) setRejectModalBooking(null);
          }}
        >
          <form
            onSubmit={handleConfirmReject}
            className="w-full max-w-md bg-white rounded-2xl border border-[#173C32]/15 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="reject-booking-title"
                  className="font-serif-luxury text-lg font-bold text-[#173C32]"
                >
                  Tolak Pesanan {rejectModalBooking.booking_code}
                </h3>
                <p className="text-xs text-[#56665E] mt-1">
                  Masukkan alasan penolakan yang jelas agar pelanggan memahami kendala jadwal atau lokasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalBooking(null)}
                aria-label="Tutup form penolakan"
                className="p-1.5 text-[#56665E] hover:text-[#173C32] rounded-lg focus-clean"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reject-reason-field" className="block text-xs font-semibold text-[#173C32]">
                Alasan Penolakan (Wajib)
              </label>
              <textarea
                id="reject-reason-field"
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  setRejectError(null);
                }}
                placeholder="Contoh: Jadwal petugas pada jam tersebut sudah penuh, silakan pilih jam lain."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
              />
              {rejectError && <p className="text-xs font-medium text-[#B42318]">{rejectError}</p>}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#173C32]/10">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setRejectModalBooking(null)}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#56665E] hover:text-[#173C32] rounded-xl focus-clean"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#B42318] hover:bg-[#912018] rounded-xl focus-clean disabled:opacity-50"
              >
                {isSubmitting ? 'Menyimpan...' : 'Konfirmasi Penolakan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        description={confirmAction?.description || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Lanjutkan'}
        variant={confirmAction?.variant || 'primary'}
        isProcessing={isSubmitting}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          await executeStatusUpdate(confirmAction.booking, confirmAction.nextStatus);
          setConfirmAction(null);
        }}
      />
    </div>
  );
};
