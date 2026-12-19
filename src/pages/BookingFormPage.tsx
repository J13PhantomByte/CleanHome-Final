import React, { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  fetchServices,
  fetchBusinessSettings,
  createMultiServiceBooking,
} from '../services/cleanhomeApi';
import { formatRupiah, formatDateID, DEFAULT_BUSINESS_SETTINGS } from '../lib/supabase';
import { multiBookingSchema } from '../schemas';
import { Service, Booking, BusinessSettings, PaymentMethod } from '../types';
import { LocationMap } from '../components/maps/LocationMap';
import {
  Plus,
  Minus,
  Trash2,
  MapPin,
  Navigation,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  CreditCard,
  Banknote,
} from 'lucide-react';

interface SelectedItem {
  serviceId: string;
  quantity: number;
}

export const BookingFormPage: React.FC = () => {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [services, setServices] = useState<Service[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Selected services (supports multi-service booking!)
  const [selectedItems, setSelectedItems] = useState<SelectedItem[]>([]);

  // Customer & Address details
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [province, setProvince] = useState('DKI Jakarta');
  const [city, setCity] = useState('Jakarta Selatan');
  const [district, setDistrict] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [bookingDate, setBookingDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [bookingTime, setBookingTime] = useState('09:00');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [agreementConfirmed, setAgreementConfirmed] = useState(false);

  // Voluntary GPS Coordinates
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  // Submission state
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setIsLoading(true);
      setLoadError(null);
      const [srvRes, setRes] = await Promise.all([fetchServices(false), fetchBusinessSettings()]);
      if (!mounted) return;
      if (srvRes.error) {
        setLoadError(srvRes.error);
      } else {
        setServices(srvRes.data);
        const preselectedId = searchParams.get('service');
        if (preselectedId && srvRes.data.some((s) => s.id === preselectedId)) {
          setSelectedItems([{ serviceId: preselectedId, quantity: 1 }]);
        } else if (srvRes.data.length > 0) {
          setSelectedItems([{ serviceId: srvRes.data[0].id, quantity: 1 }]);
        }
      }
      setSettings(setRes.data);
      if (!setRes.data.allow_bank_transfer && setRes.data.allow_cash) {
        setPaymentMethod('CASH');
      }
      setIsLoading(false);
    };
    init();
    return () => {
      mounted = false;
    };
  }, [searchParams]);

  useEffect(() => {
    if (profile) {
      setCustomerName((prev) => prev || profile.full_name || '');
      setCustomerPhone((prev) => prev || profile.phone || '');
      setAddress((prev) => prev || profile.address || '');
    }
  }, [profile]);

  const toggleService = (serviceId: string) => {
    setSelectedItems((prev) => {
      const exists = prev.find((i) => i.serviceId === serviceId);
      if (exists) {
        return prev.filter((i) => i.serviceId !== serviceId);
      }
      return [...prev, { serviceId, quantity: 1 }];
    });
  };

  const updateQuantity = (serviceId: string, delta: number) => {
    setSelectedItems((prev) =>
      prev
        .map((item) =>
          item.serviceId === serviceId
            ? { ...item, quantity: Math.max(0, Math.min(20, item.quantity + delta)) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const summary = useMemo(() => {
    let totalPrice = 0;
    let totalMinutes = 0;
    const detailed = selectedItems
      .map((item) => {
        const srv = services.find((s) => s.id === item.serviceId);
        if (!srv) return null;
        const subtotal = srv.price * item.quantity;
        totalPrice += subtotal;
        totalMinutes += srv.duration_minutes * item.quantity;
        return { ...item, service: srv, subtotal };
      })
      .filter(Boolean) as Array<{ serviceId: string; quantity: number; service: Service; subtotal: number }>;

    return { detailed, totalPrice, totalMinutes };
  }, [selectedItems, services]);

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Browser Anda tidak mendukung deteksi lokasi GPS. Alamat manual tetap mencukupi.');
      return;
    }
    setIsLocating(true);
    setGpsStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setGpsStatus('Titik GPS berhasil diambil. Anda juga dapat menggeser pin dengan klik pada peta.');
        setIsLocating(false);
      },
      () => {
        setGpsStatus('Izin lokasi tidak diberikan. Tidak masalah, alamat manual Anda tetap dapat digunakan.');
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setServerError(null);
    setErrors({});

    const validation = multiBookingSchema.safeParse({
      items: selectedItems,
      customerName,
      customerPhone,
      address,
      province,
      city,
      district,
      postalCode,
      bookingDate,
      bookingTime,
      notes,
      paymentMethod,
      agreementConfirmed,
    });

    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        const key = String(issue.path[0] || 'form');
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      });
      setErrors(fieldErrors);
      showToast({
        type: 'error',
        title: 'Periksa kembali formulir pemesanan',
        description: 'Beberapa informasi wajib belum dilengkapi dengan benar.',
      });
      return;
    }

    setIsSubmitting(true);
    const res = await createMultiServiceBooking({
      customerId: user.id,
      items: selectedItems,
      customerName,
      customerPhone,
      address,
      province,
      city,
      district,
      postalCode,
      bookingDate,
      bookingTime,
      notes,
      latitude,
      longitude,
      paymentMethod,
    });
    setIsSubmitting(false);

    if (res.error || !res.data) {
      setServerError(res.error || 'Gagal mengirim pemesanan.');
      return;
    }

    setConfirmedBooking(res.data);
    showToast({
      type: 'success',
      title: 'Pesanan berhasil dikirim',
      description: `Kode pesanan ${res.data.booking_code} menunggu persetujuan Admin.`,
    });
  };

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="h-28 bg-white rounded-2xl border border-[#173C32]/10 animate-pulse" />
        <div className="h-96 bg-white rounded-2xl border border-[#173C32]/10 animate-pulse" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-3xl mx-auto p-8 bg-white rounded-2xl border border-[#B42318]/20 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-[#B42318] mx-auto" aria-hidden="true" />
        <h1 className="text-xl font-bold text-[#173C32]">Gagal Memuat Layanan</h1>
        <p className="text-sm text-[#56665E]">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#173C32] rounded-xl"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  if (confirmedBooking) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-[#173C32]/15 p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-full bg-[#A6E3C6]/45 text-[#173C32] flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32]">
            Pesanan Berhasil Dibuat
          </h1>
          <p className="text-sm text-[#56665E] max-w-md mx-auto">
            Pesanan Anda telah tercatat dan langsung diteruskan ke Admin CleanHome untuk peninjauan jadwal.
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#F6F2E9] border border-[#173C32]/10 space-y-3 text-sm">
          <div className="flex items-center justify-between border-b border-[#173C32]/10 pb-2.5">
            <span className="text-[#56665E]">Kode Pesanan</span>
            <span className="font-mono font-bold text-[#173C32]">{confirmedBooking.booking_code}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#56665E]">Jadwal Kunjungan</span>
            <span className="font-semibold text-[#173C32] num-tabular">
              {formatDateID(confirmedBooking.booking_date)} · {confirmedBooking.booking_time} WIB
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#56665E]">Estimasi Durasi</span>
            <span className="font-semibold text-[#173C32] num-tabular">
              {confirmedBooking.duration_total_minutes} Menit
            </span>
          </div>
          <div className="space-y-1 pt-2 border-t border-[#173C32]/10">
            <span className="text-xs font-semibold text-[#56665E]">Rincian Layanan (Harga Terkunci):</span>
            {confirmedBooking.items.map((item) => (
              <div key={item.id} className="flex justify-between text-xs text-[#1C2A24]">
                <span>
                  {item.service_name_snapshot} x{item.quantity}
                </span>
                <span className="font-semibold num-tabular">{formatRupiah(item.subtotal)}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-[#173C32]/15">
            <span className="font-semibold text-[#173C32]">Total Pembayaran</span>
            <span className="text-lg font-bold text-[#173C32] num-tabular">
              {formatRupiah(confirmedBooking.total_price)}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => navigate('/dashboard/bookings')}
            className="flex-1 min-h-[44px] py-3 px-4 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean"
          >
            Lihat Pesanan & Unggah Pembayaran
          </button>
          <Link
            to="/dashboard"
            className="min-h-[44px] py-3 px-5 text-sm font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#EAE3D5] rounded-xl text-center transition-colors focus-clean"
          >
            Kembali ke Ringkasan
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="p-6 sm:p-8 bg-white rounded-2xl border border-[#173C32]/10">
        <p className="text-xs font-semibold text-[#245746]">Formulir Pemesanan Online</p>
        <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32] mt-1">
          Pesan Layanan Kebersihan Rumah
        </h1>
        <p className="text-xs sm:text-sm text-[#56665E] mt-1">
          Anda dapat memilih lebih dari satu layanan dalam satu kunjungan. Total biaya dan durasi dihitung otomatis dari daftar harga resmi.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-[#B42318]/25 flex items-start gap-3 text-sm text-[#B42318]"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" noValidate>
        {/* Left Main Form (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Step 1: Multi-Service Selection */}
          <section className="bg-white rounded-2xl border border-[#173C32]/10 p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-lg font-serif-luxury font-bold text-[#173C32]">
                1. Pilih Layanan dan Jumlah
              </h2>
              <p className="text-xs text-[#56665E]">
                Tambahkan satu atau beberapa jenis pembersihan sesuai kebutuhan rumah Anda.
              </p>
            </div>

            {errors.items && <p className="text-xs text-[#B42318]">{errors.items}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {services.map((srv) => {
                const picked = selectedItems.find((i) => i.serviceId === srv.id);
                return (
                  <div
                    key={srv.id}
                    className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      picked
                        ? 'bg-[#F6F2E9] border-[#173C32]'
                        : 'bg-white border-[#173C32]/12 hover:border-[#173C32]/30'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#173C32]">{srv.name}</h3>
                        <span className="text-xs font-semibold text-[#245746] num-tabular whitespace-nowrap">
                          {srv.duration_minutes} mnt
                        </span>
                      </div>
                      <p className="text-xs text-[#56665E] line-clamp-2">{srv.description}</p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#173C32]/10">
                      <span className="text-sm font-bold text-[#173C32] num-tabular">
                        {formatRupiah(srv.price)}
                      </span>

                      {picked ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQuantity(srv.id, -1)}
                            aria-label={`Kurangi jumlah ${srv.name}`}
                            className="w-9 h-9 rounded-lg bg-white border border-[#173C32]/20 flex items-center justify-center text-[#173C32] hover:bg-[#EAE3D5] focus-clean"
                          >
                            {picked.quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-[#B42318]" aria-hidden="true" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <span className="w-7 text-center text-sm font-bold text-[#173C32] num-tabular">
                            {picked.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(srv.id, 1)}
                            aria-label={`Tambah jumlah ${srv.name}`}
                            className="w-9 h-9 rounded-lg bg-[#173C32] text-white flex items-center justify-center hover:bg-[#245746] focus-clean"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleService(srv.id)}
                          className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#173C32] bg-white border border-[#173C32]/25 hover:bg-[#173C32] hover:text-white rounded-lg transition-colors focus-clean"
                        >
                          Tambahkan
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Step 2: Customer Contact & Schedule */}
          <section className="bg-white rounded-2xl border border-[#173C32]/10 p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-serif-luxury font-bold text-[#173C32]">
              2. Data Pemesan dan Jadwal Kunjungan
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bk-name" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Nama Lengkap Pemesan
                </label>
                <input
                  id="bk-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                  required
                />
                {errors.customerName && <p className="mt-1 text-xs text-[#B42318]">{errors.customerName}</p>}
              </div>

              <div>
                <label htmlFor="bk-phone" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Nomor Telepon / WhatsApp
                </label>
                <input
                  id="bk-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="081234567890"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                  required
                />
                {errors.customerPhone && <p className="mt-1 text-xs text-[#B42318]">{errors.customerPhone}</p>}
              </div>

              <div>
                <label htmlFor="bk-date" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Tanggal Kunjungan
                </label>
                <div className="relative">
                  <input
                    id="bk-date"
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                    required
                  />
                </div>
                {errors.bookingDate && <p className="mt-1 text-xs text-[#B42318]">{errors.bookingDate}</p>}
              </div>

              <div>
                <label htmlFor="bk-time" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Jam Kedatangan (WIB)
                </label>
                <select
                  id="bk-time"
                  value={bookingTime}
                  onChange={(e) => setBookingTime(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 bg-white focus-clean"
                >
                  <option value="08:00">08:00 WIB (Pagi)</option>
                  <option value="09:00">09:00 WIB (Pagi)</option>
                  <option value="10:30">10:30 WIB (Menjelang Siang)</option>
                  <option value="13:00">13:00 WIB (Siang)</option>
                  <option value="15:00">15:00 WIB (Sore)</option>
                </select>
                {errors.bookingTime && <p className="mt-1 text-xs text-[#B42318]">{errors.bookingTime}</p>}
              </div>
            </div>
          </section>

          {/* Step 3: Full Address + Voluntary GPS Location */}
          <section className="bg-white rounded-2xl border border-[#173C32]/10 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-serif-luxury font-bold text-[#173C32]">
                  3. Alamat Lengkap dan Lokasi Kunjungan
                </h2>
                <p className="text-xs text-[#56665E]">
                  Alamat manual wajib diisi lengkap. Lokasi GPS bersifat opsional untuk membantu Admin menemukan titik rumah Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRequestGps}
                disabled={isLocating}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#173C32] bg-[#A6E3C6]/45 hover:bg-[#A6E3C6]/70 rounded-xl transition-colors focus-clean shrink-0"
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span>{isLocating ? 'Mengambil Koordinat...' : 'Bagikan Lokasi GPS (Opsional)'}</span>
              </button>
            </div>

            {gpsStatus && (
              <p className="text-xs text-[#245746] bg-[#F6F2E9] px-3.5 py-2.5 rounded-xl border border-[#173C32]/10">
                {gpsStatus}
              </p>
            )}

            <div>
              <label htmlFor="bk-address" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                Alamat Lengkap (Jalan, Nomor Rumah, Blok, Patokan)
              </label>
              <textarea
                id="bk-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Contoh: Jl. Kemang Raya No. 18, RT 04/RW 02, pagar warna hijau"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                required
              />
              {errors.address && <p className="mt-1 text-xs text-[#B42318]">{errors.address}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bk-province" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Provinsi
                </label>
                <input
                  id="bk-province"
                  type="text"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                  required
                />
                {errors.province && <p className="mt-1 text-xs text-[#B42318]">{errors.province}</p>}
              </div>

              <div>
                <label htmlFor="bk-city" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Kota / Kabupaten
                </label>
                <input
                  id="bk-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                  required
                />
                {errors.city && <p className="mt-1 text-xs text-[#B42318]">{errors.city}</p>}
              </div>

              <div>
                <label htmlFor="bk-district" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Kecamatan
                </label>
                <input
                  id="bk-district"
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Contoh: Mampang Prapatan"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
                  required
                />
                {errors.district && <p className="mt-1 text-xs text-[#B42318]">{errors.district}</p>}
              </div>

              <div>
                <label htmlFor="bk-postal" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                  Kode Pos (5 Digit)
                </label>
                <input
                  id="bk-postal"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="12730"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#173C32]/20 focus-clean num-tabular"
                  required
                />
                {errors.postalCode && <p className="mt-1 text-xs text-[#B42318]">{errors.postalCode}</p>}
              </div>
            </div>

            {/* Interactive OpenStreetMap Preview */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs text-[#56665E]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#173C32]">
                  <MapPin className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                  Klik peta untuk menandai titik lokasi (opsional)
                </span>
                {latitude !== null && longitude !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setLatitude(null);
                      setLongitude(null);
                    }}
                    className="text-[#B42318] hover:underline font-medium"
                  >
                    Hapus titik GPS
                  </button>
                )}
              </div>
              <LocationMap
                interactive
                onSelectCoordinates={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
                markers={
                  latitude !== null && longitude !== null
                    ? [{ id: 'selected', lat: latitude, lng: longitude, title: 'Lokasi Kunjungan Anda' }]
                    : []
                }
                className="h-56 w-full rounded-xl"
              />
              {latitude !== null && longitude !== null && (
                <p className="text-[11px] font-mono text-[#56665E] num-tabular">
                  Koordinat tersimpan: {latitude}, {longitude}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="bk-notes" className="block text-xs font-semibold text-[#1C2A24] mb-1.5">
                Catatan Tambahan (Opsional)
              </label>
              <textarea
                id="bk-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Ada hewan peliharaan di rumah, fokus pembersihan di dapur dan kamar mandi utama"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#173C32]/20 focus-clean"
              />
            </div>
          </section>

          {/* Step 4: Manual Payment Method Preference */}
          <section className="bg-white rounded-2xl border border-[#173C32]/10 p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-serif-luxury font-bold text-[#173C32]">
              4. Metode Pembayaran Manual
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {settings.allow_bank_transfer && (
                <label
                  htmlFor="pay-bank"
                  className={`p-4 rounded-xl border flex items-start gap-3 transition-colors ${
                    paymentMethod === 'BANK_TRANSFER'
                      ? 'bg-[#F6F2E9] border-[#173C32]'
                      : 'bg-white border-[#173C32]/15'
                  }`}
                >
                  <input
                    id="pay-bank"
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'BANK_TRANSFER'}
                    onChange={() => setPaymentMethod('BANK_TRANSFER')}
                    className="mt-1 text-[#173C32]"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-[#173C32]">
                      <CreditCard className="w-4 h-4 text-[#245746]" aria-hidden="true" />
                      <span>Transfer Bank Manual</span>
                    </div>
                    <p className="text-xs text-[#56665E]">
                      Unggah bukti transfer melalui halaman Pesanan Saya untuk diverifikasi Admin.
                    </p>
                  </div>
                </label>
              )}

              {settings.allow_cash && (
                <label
                  htmlFor="pay-cash"
                  className={`p-4 rounded-xl border flex items-start gap-3 transition-colors ${
                    paymentMethod === 'CASH'
                      ? 'bg-[#F6F2E9] border-[#173C32]'
                      : 'bg-white border-[#173C32]/15'
                  }`}
                >
                  <input
                    id="pay-cash"
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'CASH'}
                    onChange={() => setPaymentMethod('CASH')}
                    className="mt-1 text-[#173C32]"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-[#173C32]">
                      <Banknote className="w-4 h-4 text-[#245746]" aria-hidden="true" />
                      <span>Pembayaran Tunai di Lokasi</span>
                    </div>
                    <p className="text-xs text-[#56665E]">
                      Bayar tunai langsung kepada Admin saat kunjungan selesai, lalu diverifikasi di sistem.
                    </p>
                  </div>
                </label>
              )}
            </div>
          </section>
        </div>

        {/* Right Sticky Order Summary (4 cols) */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 bg-white rounded-2xl border border-[#173C32]/15 p-5 sm:p-6 space-y-5 shadow-xs">
          <h2 className="text-lg font-serif-luxury font-bold text-[#173C32] border-b border-[#173C32]/10 pb-3">
            Ringkasan Pesanan
          </h2>

          {summary.detailed.length === 0 ? (
            <p className="text-xs text-[#56665E] py-4 text-center bg-[#F6F2E9] rounded-xl">
              Belum ada layanan dipilih.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.detailed.map((entry) => (
                <div key={entry.serviceId} className="flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#173C32]">{entry.service.name}</p>
                    <p className="text-[#56665E] num-tabular">
                      {entry.quantity} x {formatRupiah(entry.service.price)}
                    </p>
                  </div>
                  <span className="font-bold text-[#173C32] num-tabular whitespace-nowrap">
                    {formatRupiah(entry.subtotal)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-[#173C32]/10 space-y-2 text-xs">
            <div className="flex items-center justify-between text-[#56665E]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Jadwal
              </span>
              <span className="font-semibold text-[#173C32] num-tabular">
                {formatDateID(bookingDate)} · {bookingTime}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#56665E]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                Total Durasi
              </span>
              <span className="font-semibold text-[#173C32] num-tabular">
                {summary.totalMinutes} Menit
              </span>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[#173C32]/15">
              <span className="text-sm font-bold text-[#173C32]">Total Estimasi</span>
              <span className="text-xl font-bold text-[#173C32] num-tabular">
                {formatRupiah(summary.totalPrice)}
              </span>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <label htmlFor="bk-agree" className="flex items-start gap-2.5 text-xs text-[#56665E]">
              <input
                id="bk-agree"
                type="checkbox"
                checked={agreementConfirmed}
                onChange={(e) => setAgreementConfirmed(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-[#173C32]/30 text-[#173C32]"
              />
              <span>
                Saya memastikan alamat, jadwal, dan layanan yang dipilih sudah benar serta bersedia menunggu konfirmasi Admin.
              </span>
            </label>
            {errors.agreementConfirmed && (
              <p className="text-xs text-[#B42318]">{errors.agreementConfirmed}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || summary.detailed.length === 0}
            className="w-full min-h-[46px] py-3 px-4 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
          >
            {isSubmitting ? 'Mengirim Pesanan...' : 'Kirim Pemesanan Sekarang'}
          </button>
        </aside>
      </form>
    </div>
  );
};
