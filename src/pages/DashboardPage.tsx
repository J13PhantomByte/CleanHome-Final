import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import {
  fetchServices,
  fetchCustomerBookings,
  subscribeToCleanHomeRealtime,
} from '../services/cleanhomeApi';
import { formatRupiah, formatDateID } from '../lib/supabase';
import { Service, Booking } from '../types';
import { ServiceGraphic } from '../components/common/ServiceGraphic';
import { BookingStatusBadge, PaymentStatusBadge } from '../components/common/StatusLabels';
import { Plus, Calendar, Clock, MapPin, AlertCircle } from 'lucide-react';

export const DashboardPage: React.FC = () => {
  const { user, profile } = useAuth();

  const [services, setServices] = useState<Service[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const customerName = profile?.full_name || user?.user_metadata?.full_name || 'Pelanggan';

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setIsLoading(true);
      setLoadError(null);
      const [servicesRes, bookingsRes] = await Promise.all([
        fetchServices(false),
        fetchCustomerBookings(user.id),
      ]);
      if (servicesRes.error && bookingsRes.error) {
        setLoadError(bookingsRes.error);
      } else {
        setServices(servicesRes.data);
        setBookings(bookingsRes.data);
      }
      if (!silent) setIsLoading(false);
    },
    [user]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!user) return;
    return subscribeToCleanHomeRealtime({
      channelKey: `customer-overview-${user.id}`,
      customerId: user.id,
      onSync: () => loadData(true),
    });
  }, [user, loadData]);

  const totalBookings = bookings.length;
  const activeBookings = bookings.filter((b) =>
    ['PENDING', 'APPROVED', 'IN_PROGRESS'].includes(b.booking_status)
  ).length;
  const completedBookings = bookings.filter((b) => b.booking_status === 'COMPLETED').length;
  const waitingPayment = bookings.filter(
    (b) =>
      b.booking_status !== 'REJECTED' &&
      b.booking_status !== 'CANCELLED' &&
      b.payment?.payment_status === 'UNPAID'
  ).length;

  const recentBookings = bookings.slice(0, 3);

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Welcome Banner */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 bg-white rounded-2xl border border-[#173C32]/10">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#245746]">Dashboard Pelanggan CleanHome</p>
          <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32]">
            Halo, {customerName}
          </h1>
          <p className="text-xs sm:text-sm text-[#56665E]">
            Kelola jadwal pembersihan rumah, unggah bukti pembayaran, dan pantau progres pengerjaan dari satu tempat.
          </p>
        </div>

        <Link
          to="/dashboard/book"
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-xs sm:text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
          <span>Buat Pesanan Baru</span>
        </Link>
      </section>

      {loadError && (
        <div className="p-4 rounded-xl bg-red-50 border border-[#B42318]/25 flex items-center justify-between text-xs text-[#B42318]">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4" aria-hidden="true" />
            {loadError}
          </span>
          <button type="button" onClick={() => loadData()} className="font-semibold underline">
            Muat Ulang
          </button>
        </div>
      )}

      {/* Real Database-Derived Customer Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-[#173C32]/10 space-y-1.5">
          <span className="text-xs font-medium text-[#56665E]">Total Pesanan</span>
          <p className="text-3xl font-bold font-serif-luxury text-[#173C32] num-tabular">
            {totalBookings}
          </p>
          <p className="text-[11px] text-[#56665E]">Riwayat pesanan akun Anda</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-[#173C32]/10 space-y-1.5">
          <span className="text-xs font-medium text-[#56665E]">Pesanan Aktif</span>
          <p className="text-3xl font-bold font-serif-luxury text-[#245746] num-tabular">
            {activeBookings}
          </p>
          <p className="text-[11px] text-[#56665E]">Menunggu hingga dikerjakan</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-[#173C32]/10 space-y-1.5">
          <span className="text-xs font-medium text-[#56665E]">Belum Dibayar</span>
          <p className="text-3xl font-bold font-serif-luxury text-[#9A5B13] num-tabular">
            {waitingPayment}
          </p>
          <p className="text-[11px] text-[#56665E]">Menunggu konfirmasi bayar</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-[#173C32]/10 space-y-1.5">
          <span className="text-xs font-medium text-[#56665E]">Layanan Selesai</span>
          <p className="text-3xl font-bold font-serif-luxury text-[#1B6B46] num-tabular">
            {completedBookings}
          </p>
          <p className="text-[11px] text-[#56665E]">Kunjungan telah tuntas</p>
        </div>
      </section>

      {/* Recent Bookings */}
      <section className="p-6 sm:p-8 bg-white rounded-2xl border border-[#173C32]/10 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-serif-luxury font-bold text-[#173C32]">Pesanan Terbaru</h2>
            <p className="text-xs text-[#56665E]">
              Pembaruan status dari Admin muncul langsung tanpa perlu memuat ulang halaman.
            </p>
          </div>
          <Link
            to="/dashboard/bookings"
            className="text-xs font-semibold text-[#173C32] hover:underline focus-clean whitespace-nowrap"
          >
            Lihat Semua Pesanan
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 bg-[#F6F2E9] rounded-xl animate-pulse" />
            ))}
          </div>
        ) : recentBookings.length === 0 ? (
          <div className="py-10 px-4 text-center bg-[#F6F2E9] rounded-xl border border-dashed border-[#173C32]/15 space-y-3">
            <Calendar className="w-7 h-7 text-[#245746] mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#173C32]">Belum Ada Pesanan Tercatat</p>
              <p className="text-xs text-[#56665E] max-w-sm mx-auto">
                Anda belum membuat reservasi kebersihan rumah. Pilih paket layanan untuk memulai pesanan pertama Anda.
              </p>
            </div>
            <Link
              to="/dashboard/book"
              className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl"
            >
              Pesan Layanan Sekarang
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {recentBookings.map((booking) => (
              <div
                key={booking.id}
                className="p-4 sm:p-5 rounded-xl border border-[#173C32]/10 bg-[#F6F2E9]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#245746]">
                      {booking.booking_code}
                    </span>
                    <BookingStatusBadge status={booking.booking_status} />
                    {booking.payment && <PaymentStatusBadge status={booking.payment.payment_status} />}
                  </div>
                  <p className="text-sm font-bold text-[#173C32]">
                    {booking.items.map((i) => i.service_name_snapshot).join(', ') || 'Layanan Kebersihan'}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#56665E]">
                    <span className="inline-flex items-center gap-1 num-tabular">
                      <Calendar className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                      {formatDateID(booking.booking_date)}
                    </span>
                    <span className="inline-flex items-center gap-1 num-tabular">
                      <Clock className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                      {booking.booking_time} WIB
                    </span>
                    <span className="inline-flex items-center gap-1 truncate max-w-xs">
                      <MapPin className="w-3.5 h-3.5 text-[#245746] shrink-0" aria-hidden="true" />
                      <span className="truncate">{booking.address}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#173C32]/10">
                  <span className="text-base font-bold text-[#173C32] num-tabular">
                    {formatRupiah(booking.total_price)}
                  </span>
                  <Link
                    to="/dashboard/bookings"
                    className="min-h-[40px] inline-flex items-center px-3.5 py-2 text-xs font-semibold text-[#173C32] bg-white border border-[#173C32]/20 hover:bg-[#EAE3D5] rounded-xl focus-clean"
                  >
                    Kelola
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Services Catalog Highlight */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-serif-luxury font-bold text-[#173C32]">Layanan Tersedia</h2>
            <p className="text-xs text-[#56665E]">
              Tarif aktif dalam Rupiah langsung dari database CleanHome.
            </p>
          </div>
          <Link
            to="/dashboard/services"
            className="text-xs font-semibold text-[#173C32] hover:underline focus-clean whitespace-nowrap"
          >
            Lihat Semua Layanan
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {services.slice(0, 3).map((service) => (
            <div key={service.id} className="clean-card overflow-hidden flex flex-col justify-between">
              <div>
                <ServiceGraphic
                  slug={service.slug}
                  name={service.name}
                  imageUrl={service.image_url}
                  className="h-44"
                />
                <div className="p-5 space-y-2">
                  <p className="text-xs text-[#56665E] num-tabular">
                    {service.duration_minutes} Menit
                  </p>
                  <h3 className="font-bold text-base font-serif-luxury text-[#173C32]">
                    {service.name}
                  </h3>
                  <p className="text-xs text-[#56665E] line-clamp-2">{service.description}</p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-3 border-t border-[#173C32]/10 flex items-center justify-between gap-2">
                <span className="font-bold text-base text-[#173C32] num-tabular">
                  {formatRupiah(service.price)}
                </span>
                <Link
                  to={`/dashboard/book?service=${service.id}`}
                  className="min-h-[40px] inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean"
                >
                  Pesan Sekarang
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
