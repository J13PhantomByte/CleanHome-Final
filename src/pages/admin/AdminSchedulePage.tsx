import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  fetchAllBookingsForAdmin,
  adminUpdateBookingStatus,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatDateID } from '../../lib/supabase';
import { Booking, BookingStatus } from '../../types';
import { LocationMap, MapMarkerItem } from '../../components/maps/LocationMap';
import { BookingStatusBadge } from '../../components/common/StatusLabels';
import {
  MapPin,
  Navigation,
  Phone,
  Clock,
  Calendar,
  PlayCircle,
  CheckCheck,
  ExternalLink,
} from 'lucide-react';

export const AdminSchedulePage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState('');
  const [showPending, setShowPending] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    const res = await fetchAllBookingsForAdmin();
    if (!res.error) setBookings(res.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadBookings();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-schedule-page',
      onSync: () => loadBookings(),
    });
    return unsub;
  }, [loadBookings]);

  const activeVisits = useMemo(() => {
    const allowed: BookingStatus[] = showPending
      ? ['APPROVED', 'IN_PROGRESS', 'PENDING']
      : ['APPROVED', 'IN_PROGRESS'];

    return bookings
      .filter((b) => allowed.includes(b.booking_status))
      .filter((b) => (!dateFilter ? true : b.booking_date === dateFilter))
      .sort((a, b) =>
        `${a.booking_date}T${a.booking_time}`.localeCompare(`${b.booking_date}T${b.booking_time}`)
      );
  }, [bookings, dateFilter, showPending]);

  const mapMarkers = useMemo<MapMarkerItem[]>(() => {
    return activeVisits
      .filter((b) => b.latitude !== null && b.longitude !== null)
      .map((b) => ({
        id: b.id,
        lat: b.latitude!,
        lng: b.longitude!,
        title: `${b.booking_time} WIB · ${b.customer_name_snapshot}`,
        subtitle: `${b.address}, ${b.district}, ${b.city}`,
        status: b.booking_status,
      }));
  }, [activeVisits]);

  const handleQuickStatus = async (booking: Booking, newStatus: BookingStatus) => {
    if (!user) return;
    setUpdatingId(booking.id);
    const res = await adminUpdateBookingStatus({
      bookingId: booking.id,
      newStatus,
      adminId: user.id,
    });
    setUpdatingId(null);

    if (!res.success) {
      showToast({
        type: 'error',
        title: 'Gagal memperbarui status kunjungan',
        description: res.error || 'Terjadi kesalahan.',
      });
      return;
    }

    showToast({
      type: 'success',
      title: 'Status kunjungan diperbarui',
      description: `Pesanan ${booking.booking_code} kini berstatus ${newStatus}.`,
    });
    await loadBookings();
  };

  const buildDirectionsUrl = (b: Booking) => {
    if (b.latitude !== null && b.longitude !== null) {
      return `https://www.google.com/maps/dir/?api=1&destination=${b.latitude},${b.longitude}`;
    }
    const query = encodeURIComponent(
      `${b.address}, ${b.district}, ${b.city}, ${b.province} ${b.postal_code}`
    );
    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  };

  const buildOsmUrl = (b: Booking) => {
    if (b.latitude !== null && b.longitude !== null) {
      return `https://www.openstreetmap.org/?mlat=${b.latitude}&mlon=${b.longitude}#map=16/${b.latitude}/${b.longitude}`;
    }
    const query = encodeURIComponent(`${b.address}, ${b.city}, ${b.province}`);
    return `https://www.openstreetmap.org/search?query=${query}`;
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="clean-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="schedule-date-filter" className="text-xs font-semibold text-[#173C32]">
              Tanggal Kunjungan:
            </label>
            <input
              id="schedule-date-filter"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="min-h-[42px] px-3 py-1.5 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="min-h-[42px] px-3 rounded-xl text-xs font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#A6E3C6]/45 focus-clean"
              >
                Semua Tanggal
              </button>
            )}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#173C32] cursor-pointer">
          <input
            type="checkbox"
            checked={showPending}
            onChange={(e) => setShowPending(e.target.checked)}
            className="w-4 h-4 accent-[#173C32] rounded"
          />
          <span>Sertakan pesanan Menunggu Persetujuan</span>
        </label>
      </div>

      {/* Interactive Leaflet + OpenStreetMap */}
      <div className="clean-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-serif-luxury text-lg font-bold text-[#173C32]">
              Peta Lokasi Kunjungan (OpenStreetMap)
            </h2>
            <p className="text-xs text-[#56665E]">
              Menampilkan {mapMarkers.length} titik koordinat GPS pelanggan dari {activeVisits.length}{' '}
              jadwal kunjungan aktif.
            </p>
          </div>
        </div>

        <LocationMap markers={mapMarkers} className="h-72 sm:h-80 w-full rounded-xl" />

        {activeVisits.length > 0 && mapMarkers.length === 0 && (
          <p className="text-xs text-[#56665E]">
            Pelanggan pada jadwal aktif belum menyertakan pin GPS sukarela. Gunakan alamat lengkap dan
            tombol Petunjuk Arah pada kartu jadwal di bawah.
          </p>
        )}
      </div>

      {/* Visit Schedule Timeline Cards */}
      <div className="space-y-3">
        <h2 className="font-serif-luxury text-lg font-bold text-[#173C32]">
          Agenda Kunjungan Operasional ({activeVisits.length})
        </h2>

        {isLoading ? (
          <div className="clean-card p-8 text-center text-sm text-[#56665E]">
            Memuat jadwal kunjungan...
          </div>
        ) : activeVisits.length === 0 ? (
          <div className="clean-card p-10 text-center space-y-2">
            <MapPin className="w-8 h-8 text-[#56665E] mx-auto" aria-hidden="true" />
            <p className="text-base font-serif-luxury font-bold text-[#173C32]">
              Tidak ada jadwal kunjungan aktif
            </p>
            <p className="text-xs text-[#56665E]">
              Jadwal kunjungan dari pesanan yang masuk atau disetujui akan tersusun otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeVisits.map((bk) => (
              <article key={bk.id} className="clean-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#173C32] num-tabular">
                      {bk.booking_code}
                    </span>
                    <BookingStatusBadge status={bk.booking_status} />
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-[#173C32]">
                      {bk.customer_name_snapshot}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#56665E]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#173C32]">
                        <Calendar className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                        {formatDateID(bk.booking_date)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#173C32]">
                        <Clock className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                        {bk.booking_time} WIB ({bk.duration_total_minutes} mnt)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                        {bk.customer_phone_snapshot}
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#F6F2E9] space-y-1 text-xs">
                    <p className="font-medium text-[#173C32] leading-relaxed">
                      {bk.address}, Kec. {bk.district}, {bk.city}, {bk.province} {bk.postal_code}
                    </p>
                    {bk.latitude !== null && bk.longitude !== null && (
                      <p className="text-[11px] text-[#56665E] num-tabular">
                        Koordinat GPS: {bk.latitude}, {bk.longitude}
                      </p>
                    )}
                  </div>

                  <p className="text-xs text-[#56665E]">
                    Layanan: {bk.items.map((i) => `${i.service_name_snapshot} (${i.quantity}x)`).join(', ')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#173C32]/10">
                  <a
                    href={buildDirectionsUrl(bk)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F6F2E9] hover:bg-[#A6E3C6]/50 text-xs font-semibold text-[#173C32] inline-flex items-center gap-1.5 focus-clean"
                  >
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Google Maps</span>
                  </a>
                  <a
                    href={buildOsmUrl(bk)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#173C32]/15 hover:bg-[#F6F2E9] text-xs font-semibold text-[#173C32] inline-flex items-center gap-1.5 focus-clean"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>OpenStreetMap</span>
                  </a>

                  {bk.booking_status === 'APPROVED' && (
                    <button
                      type="button"
                      disabled={updatingId === bk.id}
                      onClick={() => handleQuickStatus(bk, 'IN_PROGRESS')}
                      className="ml-auto min-h-[40px] px-4 py-2 rounded-xl bg-[#173C32] hover:bg-[#245746] text-white text-xs font-semibold inline-flex items-center gap-1.5 focus-clean disabled:opacity-50"
                    >
                      <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mulai Pekerjaan</span>
                    </button>
                  )}

                  {bk.booking_status === 'IN_PROGRESS' && (
                    <button
                      type="button"
                      disabled={updatingId === bk.id}
                      onClick={() => handleQuickStatus(bk, 'COMPLETED')}
                      className="ml-auto min-h-[40px] px-4 py-2 rounded-xl bg-[#245746] hover:bg-[#173C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 focus-clean disabled:opacity-50"
                    >
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pekerjaan Selesai</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
