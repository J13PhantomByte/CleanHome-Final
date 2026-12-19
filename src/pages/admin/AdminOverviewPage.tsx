import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchAllBookingsForAdmin,
  fetchCustomersForAdmin,
  fetchServices,
  adminUpdateBookingStatus,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatRupiah, formatDateID } from '../../lib/supabase';
import { Booking, Profile, Service } from '../../types';
import { CleanBarChart, ServicePerformanceChart, ChartDataPoint } from '../../components/common/RevenueCharts';
import { BookingStatusBadge, PaymentStatusBadge } from '../../components/common/StatusLabels';
import {
  Wallet,
  ClipboardList,
  Clock,
  CheckCircle2,
  XCircle,
  Users,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';

type RevenuePeriod = 'daily' | 'weekly' | 'monthly';

export const AdminOverviewPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [customers, setCustomers] = useState<Profile[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<RevenuePeriod>('daily');
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    const [bkRes, custRes, srvRes] = await Promise.all([
      fetchAllBookingsForAdmin(),
      fetchCustomersForAdmin(),
      fetchServices(true),
    ]);

    if (bkRes.error) {
      setError(bkRes.error);
    } else {
      setBookings(bkRes.data);
    }
    if (!custRes.error) setCustomers(custRes.data);
    if (!srvRes.error) setServices(srvRes.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-overview',
      onSync: () => {
        loadData();
      },
    });
    return unsub;
  }, [loadData]);

  const handleQuickApprove = async (booking: Booking) => {
    if (!user) return;
    setApprovingId(booking.id);
    const res = await adminUpdateBookingStatus({
      bookingId: booking.id,
      newStatus: 'APPROVED',
      adminId: user.id,
    });
    setApprovingId(null);

    if (!res.success) {
      showToast({
        type: 'error',
        title: 'Gagal menyetujui pesanan',
        description: res.error || 'Terjadi kendala saat menyetujui pesanan.',
      });
      return;
    }

    showToast({
      type: 'success',
      title: 'Pesanan disetujui',
      description: `Pesanan ${booking.booking_code} langsung diperbarui secara real-time di dashboard pelanggan.`,
    });
    await loadData();
  };

  // Strict revenue definition: ONLY payments verified PAID on COMPLETED bookings
  const verifiedCompletedBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.booking_status === 'COMPLETED' && b.payment?.payment_status === 'PAID'
      ),
    [bookings]
  );

  const metrics = useMemo(() => {
    const totalRevenue = verifiedCompletedBookings.reduce((sum, b) => sum + b.total_price, 0);
    const totalBookings = bookings.length;
    const pendingBookings = bookings.filter((b) => b.booking_status === 'PENDING').length;
    const approvedOrActive = bookings.filter(
      (b) => b.booking_status === 'APPROVED' || b.booking_status === 'IN_PROGRESS'
    ).length;
    const completedBookings = bookings.filter((b) => b.booking_status === 'COMPLETED').length;
    const rejectedBookings = bookings.filter((b) => b.booking_status === 'REJECTED').length;
    const waitingPayments = bookings.filter(
      (b) => b.payment?.payment_status === 'WAITING_VERIFICATION'
    ).length;

    return {
      totalRevenue,
      totalBookings,
      pendingBookings,
      approvedOrActive,
      completedBookings,
      rejectedBookings,
      waitingPayments,
    };
  }, [bookings, verifiedCompletedBookings]);

  // Build revenue chart data according to selected period
  const revenueChartData = useMemo<ChartDataPoint[]>(() => {
    const now = new Date();
    if (period === 'daily') {
      const points: ChartDataPoint[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
        const total = verifiedCompletedBookings
          .filter((b) => b.booking_date === key)
          .reduce((sum, b) => sum + b.total_price, 0);
        points.push({ label, value: total });
      }
      return points;
    }

    if (period === 'weekly') {
      const points: ChartDataPoint[] = [];
      for (let w = 3; w >= 0; w--) {
        const end = new Date(now);
        end.setDate(now.getDate() - w * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        const startStr = start.toISOString().slice(0, 10);
        const endStr = end.toISOString().slice(0, 10);
        const total = verifiedCompletedBookings
          .filter((b) => b.booking_date >= startStr && b.booking_date <= endStr)
          .reduce((sum, b) => sum + b.total_price, 0);
        points.push({
          label: `${start.getDate()}/${start.getMonth() + 1} - ${end.getDate()}/${end.getMonth() + 1}`,
          value: total,
        });
      }
      return points;
    }

    // Monthly (last 6 months)
    const points: ChartDataPoint[] = [];
    for (let m = 5; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
      const total = verifiedCompletedBookings
        .filter((b) => b.booking_date.startsWith(ym))
        .reduce((sum, b) => sum + b.total_price, 0);
      points.push({ label, value: total });
    }
    return points;
  }, [period, verifiedCompletedBookings]);

  // Booking trends chart (last 7 days count of all created bookings)
  const bookingTrendData = useMemo<ChartDataPoint[]>(() => {
    const now = new Date();
    const points: ChartDataPoint[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      const count = bookings.filter((b) => b.created_at.slice(0, 10) === key).length;
      points.push({ label, value: count });
    }
    return points;
  }, [bookings]);

  // Service performance from verified completed bookings
  const servicePerformance = useMemo(() => {
    const map = new Map<string, { label: string; value: number; bookingsCount: number }>();
    verifiedCompletedBookings.forEach((b) => {
      b.items.forEach((item) => {
        const existing = map.get(item.service_name_snapshot) || {
          label: item.service_name_snapshot,
          value: 0,
          bookingsCount: 0,
        };
        existing.value += item.subtotal;
        existing.bookingsCount += item.quantity;
        map.set(item.service_name_snapshot, existing);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [verifiedCompletedBookings]);

  const pendingList = useMemo(
    () => bookings.filter((b) => b.booking_status === 'PENDING').slice(0, 5),
    [bookings]
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="clean-card p-5 h-28 animate-pulse bg-white/70" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="clean-card p-6 h-72 animate-pulse bg-white/70" />
          <div className="clean-card p-6 h-72 animate-pulse bg-white/70" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-sm text-[#56665E]">
            Ringkasan operasional dan pendapatan dihitung langsung dari data transaksi CleanHome.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#173C32]/15 text-xs font-semibold text-[#173C32] hover:bg-[#A6E3C6]/30 transition-colors focus-clean self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Muat Ulang Data</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-[#B42318]/25 text-sm text-[#B42318]">
          {error}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="clean-card p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#56665E]">
            <span>Total Pendapatan Terverifikasi</span>
            <Wallet className="w-4 h-4 text-[#245746]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {formatRupiah(metrics.totalRevenue)}
          </p>
          <p className="text-[11px] text-[#56665E]">
            Hanya pesanan Selesai dengan pembayaran Lunas.
          </p>
        </div>

        <div className="clean-card p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#56665E]">
            <span>Menunggu Persetujuan</span>
            <Clock className="w-4 h-4 text-[#9A5B13]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {metrics.pendingBookings}
          </p>
          <p className="text-[11px] text-[#56665E]">
            {metrics.waitingPayments} bukti pembayaran menunggu verifikasi.
          </p>
        </div>

        <div className="clean-card p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#56665E]">
            <span>Total & Selesai</span>
            <CheckCircle2 className="w-4 h-4 text-[#245746]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {metrics.totalBookings}{' '}
            <span className="text-sm font-sans font-medium text-[#56665E]">
              ({metrics.completedBookings} selesai)
            </span>
          </p>
          <p className="text-[11px] text-[#56665E]">
            {metrics.approvedOrActive} aktif terjadwal, {metrics.rejectedBookings} ditolak.
          </p>
        </div>

        <div className="clean-card p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#56665E]">
            <span>Pelanggan & Layanan Aktif</span>
            <Users className="w-4 h-4 text-[#245746]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {customers.length}{' '}
            <span className="text-sm font-sans font-medium text-[#56665E]">pelanggan</span>
          </p>
          <p className="text-[11px] text-[#56665E]">
            {services.filter((s) => s.is_active).length} dari {services.length} layanan aktif.
          </p>
        </div>
      </div>

      {/* Period selector + Revenue & Trend Charts */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-serif-luxury font-bold text-[#173C32]">
            Grafik Pendapatan & Tren Pemesanan
          </h2>
          <div
            className="inline-flex rounded-xl bg-white p-1 border border-[#173C32]/15"
            role="tablist"
            aria-label="Periode grafik pendapatan"
          >
            {(
              [
                { id: 'daily', label: 'Harian' },
                { id: 'weekly', label: 'Mingguan' },
                { id: 'monthly', label: 'Bulanan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={period === tab.id}
                onClick={() => setPeriod(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-clean ${
                  period === tab.id
                    ? 'bg-[#173C32] text-white'
                    : 'text-[#56665E] hover:text-[#173C32]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CleanBarChart
            title={
              period === 'daily'
                ? 'Pendapatan Harian (7 Hari Terakhir)'
                : period === 'weekly'
                ? 'Pendapatan Mingguan (4 Minggu Terakhir)'
                : 'Pendapatan Bulanan (6 Bulan Terakhir)'
            }
            subtitle="Dihitung hanya dari pesanan berstatus Selesai dan pembayaran Lunas."
            data={revenueChartData}
            emptyMessage="Belum ada pendapatan tercatat pada periode ini."
          />

          <CleanBarChart
            title="Tren Pesanan Masuk (7 Hari Terakhir)"
            subtitle="Jumlah seluruh pesanan yang dibuat pelanggan setiap hari."
            data={bookingTrendData}
            valueFormatter={(val) => `${val} pesanan`}
            emptyMessage="Belum ada pesanan baru masuk dalam 7 hari terakhir."
          />
        </div>
      </div>

      {/* Service Performance & Pending Bookings Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ServicePerformanceChart
          title="Performa Layanan Terverifikasi"
          subtitle="Kontribusi masing-masing layanan dari transaksi selesai dan lunas."
          data={servicePerformance}
        />

        <div className="clean-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base sm:text-lg font-serif-luxury font-bold text-[#173C32]">
                Antrean Pesanan Menunggu
              </h3>
              <p className="text-xs text-[#56665E] mt-0.5">
                Pesanan terbaru yang memerlukan tinjauan jadwal Anda.
              </p>
            </div>
            <Link
              to="/admin/bookings"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#245746] hover:text-[#173C32] focus-clean"
            >
              <span>Kelola Semua</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {pendingList.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl bg-[#F6F2E9] border border-dashed border-[#173C32]/15 space-y-2">
              <ClipboardList className="w-7 h-7 text-[#56665E] mx-auto" aria-hidden="true" />
              <p className="text-xs font-medium text-[#56665E]">
                Tidak ada pesanan menunggu persetujuan saat ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#173C32]/10">
              {pendingList.map((bk) => (
                <div key={bk.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#173C32] num-tabular">
                        {bk.booking_code}
                      </span>
                      <BookingStatusBadge status={bk.booking_status} />
                      {bk.payment && <PaymentStatusBadge status={bk.payment.payment_status} />}
                    </div>
                    <p className="text-sm font-semibold text-[#173C32] truncate">
                      {bk.customer_name_snapshot}
                    </p>
                    <p className="text-xs text-[#56665E]">
                      {formatDateID(bk.booking_date)} pukul {bk.booking_time} WIB · {bk.city}
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 shrink-0">
                    <span className="text-sm font-bold text-[#173C32] num-tabular">
                      {formatRupiah(bk.total_price)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={approvingId === bk.id}
                        onClick={() => handleQuickApprove(bk)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] transition-colors focus-clean disabled:opacity-50"
                      >
                        {approvingId === bk.id ? 'Menyetujui...' : 'Setujui'}
                      </button>
                      <Link
                        to="/admin/bookings"
                        className="text-xs font-semibold text-[#245746] hover:underline"
                      >
                        Detail
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {metrics.rejectedBookings > 0 && (
            <div className="pt-2 border-t border-[#173C32]/10 flex items-center gap-2 text-xs text-[#56665E]">
              <XCircle className="w-4 h-4 text-[#B42318] shrink-0" aria-hidden="true" />
              <span>Total {metrics.rejectedBookings} pesanan ditolak tersimpan dengan alasan resmi.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
