import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  fetchCustomersForAdmin,
  fetchAllBookingsForAdmin,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { formatRupiah, formatDateID } from '../../lib/supabase';
import { Profile, Booking } from '../../types';
import { BookingStatusBadge } from '../../components/common/StatusLabels';
import { Search, Users, Phone, MapPin, Eye, X, Calendar } from 'lucide-react';

export const AdminCustomersPage: React.FC = () => {
  const [customers, setCustomers] = useState<Profile[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Profile | null>(null);

  const loadData = useCallback(async () => {
    const [custRes, bkRes] = await Promise.all([
      fetchCustomersForAdmin(),
      fetchAllBookingsForAdmin(),
    ]);
    if (!custRes.error) setCustomers(custRes.data);
    if (!bkRes.error) setBookings(bkRes.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-customers-page',
      onSync: () => loadData(),
    });
    return unsub;
  }, [loadData]);

  useEffect(() => {
    if (!selectedCustomer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCustomer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCustomer]);

  const bookingsByCustomer = useMemo(() => {
    const map = new Map<string, Booking[]>();
    bookings.forEach((b) => {
      const arr = map.get(b.customer_id) || [];
      arr.push(b);
      map.set(b.customer_id, arr);
    });
    return map;
  }, [bookings]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      [c.full_name, c.phone || '', c.address || ''].join(' ').toLowerCase().includes(q)
    );
  }, [customers, searchQuery]);

  const selectedCustomerBookings = selectedCustomer
    ? bookingsByCustomer.get(selectedCustomer.id) || []
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-[#56665E]">
          Daftar pelanggan terdaftar dan riwayat pesanan operasional. Data sensitif akun tetap terlindungi.
        </p>
        <div className="relative w-full sm:w-80">
          <Search
            className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, telepon, atau alamat..."
            aria-label="Cari pelanggan"
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#173C32]/15 bg-white text-sm text-[#173C32] focus-clean"
          />
        </div>
      </div>

      <div className="clean-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#56665E]">Memuat data pelanggan...</div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-[#56665E] mx-auto" aria-hidden="true" />
            <p className="text-base font-serif-luxury font-bold text-[#173C32]">
              Belum ada pelanggan terdaftar
            </p>
            <p className="text-xs text-[#56665E]">
              Pelanggan yang mendaftar melalui aplikasi CleanHome akan tercatat otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F2E9] border-b border-[#173C32]/10 text-[11px] font-bold uppercase tracking-wider text-[#56665E]">
                  <th className="py-3.5 px-4">Pelanggan</th>
                  <th className="py-3.5 px-4">Kontak Operasional</th>
                  <th className="py-3.5 px-4">Total Pesanan</th>
                  <th className="py-3.5 px-4">Bergabung</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10 text-sm">
                {filteredCustomers.map((cust) => {
                  const custBookings = bookingsByCustomer.get(cust.id) || [];
                  const verifiedSpend = custBookings
                    .filter((b) => b.booking_status === 'COMPLETED' && b.payment?.payment_status === 'PAID')
                    .reduce((sum, b) => sum + b.total_price, 0);

                  return (
                    <tr key={cust.id} className="hover:bg-[#F6F2E9]/50 transition-colors">
                      <td className="py-4 px-4">
                        <div className="font-semibold text-[#173C32]">{cust.full_name}</div>
                        {cust.address && (
                          <div className="text-xs text-[#56665E] truncate max-w-xs mt-0.5">
                            {cust.address}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-[#173C32]">
                        {cust.phone ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                            <span>{cust.phone}</span>
                          </span>
                        ) : (
                          <span className="text-[#56665E]">Belum dilengkapi</span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <div className="text-xs font-semibold text-[#173C32] num-tabular">
                          {custBookings.length} pesanan
                        </div>
                        <div className="text-[11px] text-[#56665E] num-tabular">
                          Terverifikasi: {formatRupiah(verifiedSpend)}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-xs text-[#56665E] num-tabular">
                        {formatDateID(cust.created_at)}
                      </td>
                      <td className="py-4 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomer(cust)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#A6E3C6]/45 border border-[#173C32]/15 inline-flex items-center gap-1 focus-clean"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Detail & Riwayat</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Detail Modal */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCustomer(null);
          }}
        >
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-[#173C32]/15 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 bg-[#173C32] text-white flex items-center justify-between gap-3">
              <div>
                <h2 id="customer-detail-title" className="font-serif-luxury text-lg font-bold">
                  {selectedCustomer.full_name}
                </h2>
                <p className="text-xs text-[#A6E3C6]">
                  Pelanggan terdaftar sejak {formatDateID(selectedCustomer.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                aria-label="Tutup detail pelanggan"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10 focus-clean"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              <div className="p-4 rounded-xl bg-[#F6F2E9] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="flex items-start gap-2">
                  <Phone className="w-4 h-4 text-[#245746] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <span className="text-[#56665E] block">Nomor Telepon</span>
                    <span className="font-semibold text-[#173C32]">
                      {selectedCustomer.phone || 'Belum diisi'}
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#245746] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <span className="text-[#56665E] block">Alamat Profil</span>
                    <span className="font-semibold text-[#173C32]">
                      {selectedCustomer.address || 'Belum diisi'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#56665E]">
                  Riwayat Pesanan ({selectedCustomerBookings.length})
                </h3>
                {selectedCustomerBookings.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-[#F6F2E9]/70 text-xs text-[#56665E]">
                    Pelanggan ini belum membuat pesanan.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {selectedCustomerBookings.map((bk) => (
                      <div
                        key={bk.id}
                        className="p-4 rounded-xl border border-[#173C32]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#173C32] num-tabular">
                              {bk.booking_code}
                            </span>
                            <BookingStatusBadge status={bk.booking_status} />
                          </div>
                          <p className="text-xs text-[#173C32] font-medium">
                            {bk.items.map((i) => i.service_name_snapshot).join(', ')}
                          </p>
                          <p className="text-[11px] text-[#56665E] flex items-center gap-1">
                            <Calendar className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {formatDateID(bk.booking_date)} · {bk.booking_time} WIB
                            </span>
                          </p>
                        </div>
                        <span className="text-sm font-bold text-[#173C32] num-tabular">
                          {formatRupiah(bk.total_price)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
