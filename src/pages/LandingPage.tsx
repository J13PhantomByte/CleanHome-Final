import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Navbar } from '../components/navigation/Navbar';
import { Footer } from '../components/navigation/Footer';
import { ServiceGraphic } from '../components/common/ServiceGraphic';
import { CleanerVisual } from '../components/common/CleanerVisual';
import { fetchServices, subscribeToCleanHomeRealtime } from '../services/cleanhomeApi';
import { formatRupiah } from '../lib/supabase';
import { useAuth } from '../features/auth/AuthContext';
import { Service } from '../types';
import { ArrowRight } from 'lucide-react';

const CATEGORY_LABELS: Record<string, string> = {
  residential: 'Hunian & Kamar',
  specialized: 'Area Khusus',
  'deep-cleaning': 'Deep Cleaning',
};

export const LandingPage: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [services, setServices] = useState<Service[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');

  const loadServices = useCallback(async () => {
    const res = await fetchServices(false);
    setServices(res.data);
    setIsLoadingServices(false);
  }, []);

  useEffect(() => {
    loadServices();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'landing-services-sync',
      onSync: (reason) => {
        if (reason === 'services_changed' || reason === 'storage_sync') {
          loadServices();
        }
      },
    });
    return unsub;
  }, [loadServices]);

  const handleStartBooking = (service: Service) => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (isAdmin) {
      navigate('/admin/services');
      return;
    }
    navigate(`/dashboard/book?service=${encodeURIComponent(service.id)}`);
  };

  const filteredServices =
    categoryFilter === 'all'
      ? services
      : services.filter((s) => s.category === categoryFilter);

  const primaryCtaDestination = user ? (isAdmin ? '/admin' : '/dashboard') : '/register';
  const primaryCtaLabel = user
    ? isAdmin
      ? 'Buka Panel Admin'
      : 'Buka Dashboard Pelanggan'
    : 'Daftar Akun Pelanggan';

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F2E9] text-[#173C32]">
      <Navbar />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative overflow-hidden pt-10 pb-20 md:pt-16 md:pb-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Left Column */}
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#A6E3C6]/45 text-[#173C32] text-xs font-semibold border border-[#245746]/15">
                  <img
                    src="/assets/aistudio/logo_d6f115d4.png"
                    alt="CleanHome"
                    className="w-4 h-4 object-contain"
                  />
                  <span>Jasa Kebersihan Hunian Profesional Indonesia</span>
                </div>

                <h1 className="text-3xl sm:text-5xl lg:text-6xl font-serif-luxury font-bold text-[#173C32] tracking-tight leading-[1.15]">
                  Hunian Bersih Menyeluruh, <br />
                  <span className="italic text-[#245746]">Keseharian Lebih Nyaman.</span>
                </h1>

                <p className="text-sm sm:text-base lg:text-lg text-[#56665E] leading-relaxed max-w-xl">
                  Nikmati suasana rumah dan apartemen yang bersih, sehat, dan segar tanpa repot.
                  CleanHome memudahkan Anda memesan satu atau beberapa layanan sekaligus dengan
                  tarif Rupiah yang transparan, jadwal terverifikasi, dan pemantauan status secara
                  real-time.
                </p>

                {/* CTAs */}
                <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4">
                  <a
                    href="#layanan"
                    className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3.5 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors shadow-sm focus-clean text-center"
                  >
                    <span>Pilih Layanan & Reservasi</span>
                    <ArrowRight className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
                  </a>
                  <Link
                    to={primaryCtaDestination}
                    className="inline-flex items-center justify-center min-h-[48px] px-6 py-3.5 text-sm font-semibold text-[#173C32] bg-white hover:bg-[#F6F2E9] border border-[#173C32]/20 rounded-xl transition-colors focus-clean text-center"
                  >
                    <span>{primaryCtaLabel}</span>
                  </Link>
                </div>

                {/* Transparent Market Pricing Overview */}
                <div className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 border-t border-[#173C32]/10 text-xs text-[#173C32]">
                  <div className="p-3.5 neu-surface rounded-xl space-y-1">
                    <p className="font-bold text-[#173C32] text-sm">Layanan Standar</p>
                    <p className="text-[#56665E] text-[11px] leading-snug">
                      Rp 60.000 sampai Rp 180.000 per jam
                    </p>
                  </div>
                  <div className="p-3.5 neu-surface rounded-xl space-y-1">
                    <p className="font-bold text-[#173C32] text-sm">Deep Cleaning</p>
                    <p className="text-[#56665E] text-[11px] leading-snug">
                      Rp 15.000 sampai Rp 35.000 per m2
                    </p>
                  </div>
                  <div className="p-3.5 neu-surface rounded-xl space-y-1">
                    <p className="font-bold text-[#173C32] text-sm">Paket Borongan</p>
                    <p className="text-[#56665E] text-[11px] leading-snug">
                      Pembersihan total hingga Rp 4.000.000+
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column: Non-Clickable Autoplay Cleaning Video */}
              <div className="lg:col-span-5 w-full">
                <div className="relative rounded-2xl overflow-hidden border border-[#173C32]/15 shadow-lg bg-white p-2 max-w-xl mx-auto lg:max-w-none">
                  <CleanerVisual className="w-full aspect-[4/3] sm:aspect-video lg:aspect-[4/3] min-h-[260px] sm:min-h-[340px] lg:min-h-[420px]" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SERVICES SECTION */}
        <section id="layanan" className="py-20 bg-white border-y border-[#173C32]/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#245746]">
                  Pilihan Paket & Tarif Resmi Indonesia
                </span>
                <h2 className="text-3xl sm:text-4xl font-serif-luxury font-bold text-[#173C32] mt-1">
                  Katalog Layanan Kebersihan
                </h2>
                <p className="text-sm text-[#56665E] mt-2 max-w-xl">
                  Seluruh tarif tertera transparan dalam Rupiah tanpa biaya tersembunyi. Harga
                  dikunci saat konfirmasi pesanan di database.
                </p>
              </div>

              {/* Category Filter */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F6F2E9] rounded-xl border border-[#173C32]/10 shrink-0">
                {(
                  [
                    { id: 'all', label: 'Semua Layanan' },
                    { id: 'residential', label: 'Hunian & Kamar' },
                    { id: 'specialized', label: 'Dapur & Kamar Mandi' },
                    { id: 'deep-cleaning', label: 'Deep Cleaning' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap focus-clean ${
                      categoryFilter === cat.id
                        ? 'bg-[#173C32] text-white'
                        : 'text-[#56665E] hover:text-[#173C32]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {isLoadingServices ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-[#173C32]/10 overflow-hidden animate-pulse"
                  >
                    <div className="h-48 bg-[#F6F2E9]" />
                    <div className="p-6 space-y-3">
                      <div className="h-5 bg-[#F6F2E9] rounded w-2/3" />
                      <div className="h-4 bg-[#F6F2E9] rounded w-full" />
                      <div className="pt-4 flex justify-between items-center">
                        <div className="h-6 bg-[#F6F2E9] rounded w-24" />
                        <div className="h-8 bg-[#F6F2E9] rounded w-28" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredServices.length === 0 ? (
              <div className="p-12 text-center bg-[#F6F2E9] rounded-2xl border border-[#173C32]/10">
                <p className="text-base font-semibold text-[#173C32]">
                  Layanan pada kategori ini sedang tidak tersedia.
                </p>
                <p className="text-xs text-[#56665E] mt-1">
                  Silakan pilih kategori lain untuk melihat layanan yang aktif.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {filteredServices.map((service) => (
                  <article
                    key={service.id}
                    className="clean-card flex flex-col justify-between overflow-hidden group"
                  >
                    <div>
                      <ServiceGraphic
                        slug={service.slug}
                        name={service.name}
                        imageUrl={service.image_url}
                        className="h-52"
                      />

                      <div className="p-6 space-y-3">
                        <div className="flex items-center justify-between text-xs text-[#56665E]">
                          <span>{CATEGORY_LABELS[service.category] || service.category}</span>
                          <span className="num-tabular font-medium">
                            {service.duration_minutes} Menit
                          </span>
                        </div>

                        <h3 className="text-xl font-bold font-serif-luxury text-[#173C32] group-hover:text-[#245746] transition-colors">
                          {service.name}
                        </h3>

                        <p className="text-xs text-[#56665E] leading-relaxed line-clamp-3">
                          {service.description}
                        </p>
                      </div>
                    </div>

                    <div className="px-6 pb-6 pt-3 border-t border-[#173C32]/10 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[11px] text-[#56665E] block">Tarif Paket</span>
                        <span className="text-xl font-bold text-[#173C32] num-tabular">
                          {formatRupiah(service.price)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartBooking(service)}
                        className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean inline-flex items-center gap-1.5"
                      >
                        <span>Pesan Sekarang</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="cara-kerja" className="py-20 bg-[#F6F2E9]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-14 space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#245746]">
                Alur Pemesanan Praktis
              </span>
              <h2 className="text-3xl sm:text-4xl font-serif-luxury font-bold text-[#173C32]">
                Tiga Langkah Mudah Menuju Rumah Bersih
              </h2>
              <p className="text-sm text-[#56665E]">
                Jadwalkan kunjungan tim kebersihan CleanHome dengan proses yang transparan dan
                terverifikasi.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              <div className="p-6 sm:p-8 neu-surface rounded-2xl space-y-4">
                <div className="w-12 h-12 rounded-xl bg-[#A6E3C6]/45 text-[#173C32] flex items-center justify-center font-bold text-lg font-serif-luxury">
                  01
                </div>
                <h3 className="text-lg font-bold text-[#173C32]">Pilih Satu atau Beberapa Layanan</h3>
                <p className="text-xs text-[#56665E] leading-relaxed">
                  Tentukan jenis pembersihan sesuai kebutuhan hunian Anda, mulai dari pembersihan
                  rutin hingga deep cleaning borongan dengan total biaya terhitung otomatis.
                </p>
              </div>

              <div className="p-6 sm:p-8 neu-surface rounded-2xl space-y-4">
                <div className="w-12 h-12 rounded-xl bg-[#A6E3C6]/45 text-[#173C32] flex items-center justify-center font-bold text-lg font-serif-luxury">
                  02
                </div>
                <h3 className="text-lg font-bold text-[#173C32]">Isi Jadwal, Alamat & Pembayaran</h3>
                <p className="text-xs text-[#56665E] leading-relaxed">
                  Pilih tanggal dan jam kunjungan, lengkapi alamat serta titik lokasi peta secara
                  sukarela, lalu pilih pembayaran Transfer Bank atau Tunai di lokasi.
                </p>
              </div>

              <div className="p-6 sm:p-8 neu-surface rounded-2xl space-y-4">
                <div className="w-12 h-12 rounded-xl bg-[#A6E3C6]/45 text-[#173C32] flex items-center justify-center font-bold text-lg font-serif-luxury">
                  03
                </div>
                <h3 className="text-lg font-bold text-[#173C32]">Pantau Status Secara Real-Time</h3>
                <p className="text-xs text-[#56665E] leading-relaxed">
                  Lacak persetujuan jadwal, verifikasi bukti transfer, hingga pengerjaan selesai
                  langsung dari Dashboard Pelanggan Anda.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ABOUT SECTION */}
        <section id="tentang" className="py-20 bg-white border-t border-[#173C32]/10">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#245746]">
              Tentang CleanHome
            </span>
            <h2 className="text-3xl sm:text-4xl font-serif-luxury font-bold text-[#173C32]">
              Solusi Kebersihan Hunian Modern di Indonesia
            </h2>
            <p className="text-sm sm:text-base text-[#56665E] leading-relaxed">
              CleanHome dirancang khusus untuk memenuhi standar kebersihan keluarga Indonesia.
              Setiap reservasi dilengkapi pencatatan harga terkunci, verifikasi jadwal anti bentrok,
              serta perlindungan privasi penuh atas alamat dan dokumen bukti pembayaran Anda.
            </p>
          </div>
        </section>

        {/* FINAL CALL TO ACTION */}
        <section id="kontak" className="py-20 bg-[#173C32] text-white">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A6E3C6]">
              Mulai Hari Ini
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-serif-luxury font-bold text-white">
              Ingin Hunian Anda Kembali Bersih dan Segar?
            </h2>
            <p className="text-sm sm:text-base text-[#F6F2E9]/85 max-w-xl mx-auto leading-relaxed">
              Buat akun pelanggan sekarang dan jadwalkan kunjungan petugas kebersihan CleanHome
              sesuai waktu luang Anda.
            </p>

            <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                to={primaryCtaDestination}
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center px-8 py-3.5 text-sm font-semibold text-[#173C32] bg-[#A6E3C6] hover:bg-white rounded-xl transition-colors focus-clean"
              >
                {primaryCtaLabel}
              </Link>
              <a
                href="#layanan"
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center px-6 py-3.5 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-colors focus-clean"
              >
                Lihat Rincian Tarif
              </a>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};
