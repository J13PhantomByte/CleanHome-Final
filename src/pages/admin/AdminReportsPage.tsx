import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  fetchAllBookingsForAdmin,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { formatRupiah, formatDateID } from '../../lib/supabase';
import { Booking } from '../../types';
import { Download, Printer, BarChart3, Info } from 'lucide-react';

function getDefaultDateRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: now.toISOString().slice(0, 10),
  };
}

export const AdminReportsPage: React.FC = () => {
  const defaults = useMemo(() => getDefaultDateRange(), []);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [endDate, setEndDate] = useState(defaults.endDate);

  const loadBookings = useCallback(async () => {
    const res = await fetchAllBookingsForAdmin();
    if (!res.error) setBookings(res.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadBookings();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-reports-page',
      onSync: () => loadBookings(),
    });
    return unsub;
  }, [loadBookings]);

  const inRangeBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (startDate && b.booking_date < startDate) return false;
      if (endDate && b.booking_date > endDate) return false;
      return true;
    });
  }, [bookings, startDate, endDate]);

  // Consistent revenue rule: COMPLETED booking + PAID payment
  const verifiedSales = useMemo(
    () =>
      inRangeBookings.filter(
        (b) => b.booking_status === 'COMPLETED' && b.payment?.payment_status === 'PAID'
      ),
    [inRangeBookings]
  );

  const summary = useMemo(() => {
    const totalRevenue = verifiedSales.reduce((sum, b) => sum + b.total_price, 0);
    const bankTransferRevenue = verifiedSales
      .filter((b) => b.payment?.payment_method === 'BANK_TRANSFER')
      .reduce((sum, b) => sum + b.total_price, 0);
    const cashRevenue = verifiedSales
      .filter((b) => b.payment?.payment_method === 'CASH')
      .reduce((sum, b) => sum + b.total_price, 0);
    const avgOrder = verifiedSales.length > 0 ? Math.round(totalRevenue / verifiedSales.length) : 0;

    return {
      totalRevenue,
      bankTransferRevenue,
      cashRevenue,
      verifiedCount: verifiedSales.length,
      totalInRange: inRangeBookings.length,
      avgOrder,
    };
  }, [verifiedSales, inRangeBookings]);

  const serviceBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    verifiedSales.forEach((b) => {
      b.items.forEach((item) => {
        const cur = map.get(item.service_name_snapshot) || {
          name: item.service_name_snapshot,
          qty: 0,
          revenue: 0,
        };
        cur.qty += item.quantity;
        cur.revenue += item.subtotal;
        map.set(item.service_name_snapshot, cur);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [verifiedSales]);

  const handleExportCsv = () => {
    const headers = [
      'Kode Pesanan',
      'Tanggal Kunjungan',
      'Pelanggan',
      'Kota',
      'Layanan',
      'Metode Pembayaran',
      'Total (IDR)',
    ];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;

    const rows = verifiedSales.map((b) => [
      b.booking_code,
      b.booking_date,
      b.customer_name_snapshot,
      b.city,
      b.items.map((i) => `${i.service_name_snapshot} (${i.quantity}x)`).join('; '),
      b.payment?.payment_method || '-',
      b.total_price,
    ]);

    const csvContent =
      [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n') + '\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-penjualan-cleanhome-${startDate}-sd-${endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Consistent Revenue Definition Banner */}
      <div className="p-4 rounded-xl bg-[#A6E3C6]/35 border border-[#245746]/20 flex items-start gap-3 text-xs text-[#173C32]">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#245746]" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Definisi Pendapatan Resmi CleanHome:</strong> Laporan penjualan hanya menghitung
          transaksi yang berstatus pesanan <strong>Selesai (COMPLETED)</strong> dan status
          pembayaran <strong>Lunas Terverifikasi (PAID)</strong>. Pesanan menunggu, ditolak,
          dibatalkan, atau dana dikembalikan tidak dimasukkan ke pendapatan bersih.
        </p>
      </div>

      {/* Filter & Export Controls */}
      <div className="clean-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
          <div className="space-y-1">
            <label htmlFor="report-start" className="block text-xs font-semibold text-[#173C32]">
              Dari Tanggal
            </label>
            <input
              id="report-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="report-end" className="block text-xs font-semibold text-[#173C32]">
              Sampai Tanggal
            </label>
            <input
              id="report-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#173C32]/15 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={verifiedSales.length === 0}
            onClick={handleExportCsv}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#173C32] hover:bg-[#245746] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-40 focus-clean"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#173C32]/15 hover:bg-[#F6F2E9] text-xs font-semibold text-[#173C32] inline-flex items-center gap-2 focus-clean"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="clean-card p-5 space-y-1">
          <p className="text-xs font-medium text-[#56665E]">Pendapatan Bersih Periode</p>
          <p className="text-2xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {formatRupiah(summary.totalRevenue)}
          </p>
          <p className="text-[11px] text-[#56665E]">
            {summary.verifiedCount} transaksi terverifikasi dari {summary.totalInRange} pesanan.
          </p>
        </div>

        <div className="clean-card p-5 space-y-1">
          <p className="text-xs font-medium text-[#56665E]">Transfer Bank Terverifikasi</p>
          <p className="text-xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {formatRupiah(summary.bankTransferRevenue)}
          </p>
          <p className="text-[11px] text-[#56665E]">Pembayaran manual rekening resmi.</p>
        </div>

        <div className="clean-card p-5 space-y-1">
          <p className="text-xs font-medium text-[#56665E]">Pembayaran Tunai</p>
          <p className="text-xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {formatRupiah(summary.cashRevenue)}
          </p>
          <p className="text-[11px] text-[#56665E]">Diterima langsung di lokasi kunjungan.</p>
        </div>

        <div className="clean-card p-5 space-y-1">
          <p className="text-xs font-medium text-[#56665E]">Rata-rata Nilai Pesanan</p>
          <p className="text-xl font-serif-luxury font-bold text-[#173C32] num-tabular">
            {formatRupiah(summary.avgOrder)}
          </p>
          <p className="text-[11px] text-[#56665E]">Per transaksi selesai dan lunas.</p>
        </div>
      </div>

      {/* Breakdown by Service */}
      <div className="clean-card p-5 sm:p-6 space-y-4">
        <h2 className="font-serif-luxury text-lg font-bold text-[#173C32]">
          Rincian Pendapatan per Layanan
        </h2>
        {serviceBreakdown.length === 0 ? (
          <div className="py-8 text-center rounded-xl bg-[#F6F2E9] border border-dashed border-[#173C32]/15 text-xs text-[#56665E]">
            Belum ada penjualan terverifikasi pada rentang tanggal yang dipilih.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#173C32]/10 text-[11px] font-bold uppercase tracking-wider text-[#56665E]">
                  <th className="py-2.5 pr-4">Nama Layanan</th>
                  <th className="py-2.5 px-4 text-right">Jumlah Unit</th>
                  <th className="py-2.5 pl-4 text-right">Total Pendapatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10">
                {serviceBreakdown.map((row) => (
                  <tr key={row.name}>
                    <td className="py-3 pr-4 font-semibold text-[#173C32]">{row.name}</td>
                    <td className="py-3 px-4 text-right text-[#56665E] num-tabular">{row.qty}x</td>
                    <td className="py-3 pl-4 text-right font-bold text-[#173C32] num-tabular">
                      {formatRupiah(row.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Verified Transactions Ledger */}
      <div className="clean-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#173C32]/10 flex items-center justify-between">
          <h2 className="font-serif-luxury text-lg font-bold text-[#173C32]">
            Daftar Transaksi Terverifikasi
          </h2>
          <span className="text-xs font-semibold text-[#56665E] num-tabular">
            {verifiedSales.length} transaksi
          </span>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#56665E]">Memuat laporan penjualan...</div>
        ) : verifiedSales.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <BarChart3 className="w-8 h-8 text-[#56665E] mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#173C32]">
              Belum ada transaksi Selesai dan Lunas pada periode ini
            </p>
            <p className="text-xs text-[#56665E]">
              Ubah rentang tanggal atau selesaikan verifikasi pembayaran dan pekerjaan terlebih dahulu.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F6F2E9] border-b border-[#173C32]/10 text-[11px] font-bold uppercase tracking-wider text-[#56665E]">
                  <th className="py-3 px-4">Kode</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Pelanggan</th>
                  <th className="py-3 px-4">Metode</th>
                  <th className="py-3 px-4 text-right">Pendapatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10">
                {verifiedSales.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3.5 px-4 font-bold text-xs text-[#173C32] num-tabular">
                      {b.booking_code}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#56665E]">
                      {formatDateID(b.booking_date)}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#173C32]">
                      {b.customer_name_snapshot}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#56665E]">
                      {b.payment?.payment_method === 'BANK_TRANSFER' ? 'Transfer Bank' : 'Tunai'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-[#173C32] num-tabular">
                      {formatRupiah(b.total_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
