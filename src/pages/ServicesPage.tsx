import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { fetchServices, subscribeToCleanHomeRealtime } from '../services/cleanhomeApi';
import { formatRupiah } from '../lib/supabase';
import { Service } from '../types';
import { ServiceGraphic } from '../components/common/ServiceGraphic';
import { Search, Clock, Info, X, AlertCircle } from 'lucide-react';

export const ServicesPage: React.FC = () => {
  const [services, setServices] = useState<Service[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [detailService, setDetailService] = useState<Service | null>(null);

  const loadServices = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setLoadError(null);
    const res = await fetchServices(false);
    if (res.error) {
      setLoadError(res.error);
    } else {
      setServices(res.data);
    }
    if (!silent) setIsLoading(false);
  }, []);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  useEffect(() => {
    return subscribeToCleanHomeRealtime({
      channelKey: 'customer-services-catalog',
      onSync: (reason) => {
        if (reason === 'services_changed' || reason === 'storage_sync') {
          loadServices(true);
        }
      },
    });
  }, [loadServices]);

  useEffect(() => {
    if (!detailService) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailService(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailService]);

  const filteredServices = services.filter((service) => {
    const matchesCategory = selectedCategory === 'all' || service.category === selectedCategory;
    const matchesSearch =
      service.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      service.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const categoryLabel = (cat: string) => {
    if (cat === 'residential') return 'Pembersihan Rumah';
    if (cat === 'specialized') return 'Dapur & Kamar Mandi';
    if (cat === 'deep-cleaning') return 'Deep Cleaning';
    return cat;
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 bg-white rounded-2xl border border-[#173C32]/10">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#245746]">Katalog Layanan Resmi</p>
          <h1 className="text-2xl sm:text-3xl font-serif-luxury font-bold text-[#173C32]">
            Daftar Layanan Kebersihan
          </h1>
          <p className="text-xs sm:text-sm text-[#56665E]">
            Pilih layanan yang sesuai kebutuhan hunian Anda. Seluruh harga dan ketersediaan sinkron langsung dengan sistem Admin.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <label htmlFor="service-search" className="sr-only">
            Cari layanan kebersihan
          </label>
          <input
            id="service-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari layanan..."
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-[#F6F2E9] border border-[#173C32]/15 rounded-xl focus-clean placeholder:text-[#56665E]/70"
          />
          <Search
            className="w-4 h-4 text-[#56665E] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter kategori layanan">
        {[
          { key: 'all', label: `Semua (${services.length})` },
          { key: 'residential', label: 'Pembersihan Rumah' },
          { key: 'specialized', label: 'Dapur & Kamar Mandi' },
          { key: 'deep-cleaning', label: 'Deep Cleaning' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={selectedCategory === tab.key}
            onClick={() => setSelectedCategory(tab.key)}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors focus-clean ${
              selectedCategory === tab.key
                ? 'bg-[#173C32] text-white'
                : 'bg-white text-[#56665E] border border-[#173C32]/12 hover:text-[#173C32]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-80 bg-white rounded-2xl border border-[#173C32]/10 animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <div className="p-10 text-center bg-white rounded-2xl border border-[#B42318]/20 space-y-3">
          <AlertCircle className="w-7 h-7 text-[#B42318] mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#173C32]">Gagal memuat katalog layanan</p>
          <p className="text-xs text-[#56665E]">{loadError}</p>
          <button
            type="button"
            onClick={() => loadServices()}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#173C32] rounded-xl"
          >
            Coba Lagi
          </button>
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-[#173C32]/10 space-y-2">
          <p className="text-base font-semibold text-[#173C32]">Tidak ada layanan yang sesuai</p>
          <p className="text-xs text-[#56665E]">
            Ganti kata kunci pencarian atau pilih kategori lain.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredServices.map((service) => (
            <article key={service.id} className="clean-card overflow-hidden flex flex-col justify-between">
              <div>
                <ServiceGraphic
                  slug={service.slug}
                  name={service.name}
                  imageUrl={service.image_url}
                  className="h-48"
                />
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#56665E]">
                    <span>{categoryLabel(service.category)}</span>
                    <span className="num-tabular font-medium inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#245746]" aria-hidden="true" />
                      {service.duration_minutes} Menit
                    </span>
                  </div>
                  <h2 className="text-lg font-bold font-serif-luxury text-[#173C32]">
                    {service.name}
                  </h2>
                  <p className="text-xs text-[#56665E] leading-relaxed line-clamp-3">
                    {service.description}
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-3 border-t border-[#173C32]/10 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-[#56665E] block">Tarif</span>
                  <span className="text-lg font-bold text-[#173C32] num-tabular">
                    {formatRupiah(service.price)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailService(service)}
                    aria-label={`Lihat rincian ${service.name}`}
                    className="min-h-[42px] min-w-[42px] flex items-center justify-center text-[#173C32] hover:bg-[#F6F2E9] border border-[#173C32]/20 rounded-xl transition-colors focus-clean"
                  >
                    <Info className="w-4 h-4 text-[#245746]" aria-hidden="true" />
                  </button>
                  <Link
                    to={`/dashboard/book?service=${service.id}`}
                    className="min-h-[42px] inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean"
                  >
                    Pesan Sekarang
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Service Detail Modal */}
      {detailService && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailService(null);
          }}
        >
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#173C32]/15 overflow-hidden">
            <div className="relative">
              <ServiceGraphic
                slug={detailService.slug}
                name={detailService.name}
                imageUrl={detailService.image_url}
                className="h-52"
              />
              <button
                type="button"
                onClick={() => setDetailService(null)}
                aria-label="Tutup rincian layanan"
                className="absolute top-3 right-3 p-2 rounded-xl bg-white/95 text-[#173C32] hover:bg-white shadow-sm focus-clean"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#245746]">
                  {categoryLabel(detailService.category)}
                </p>
                <h3 id="service-detail-title" className="text-xl font-bold font-serif-luxury text-[#173C32] mt-0.5">
                  {detailService.name}
                </h3>
              </div>

              <p className="text-xs sm:text-sm text-[#56665E] leading-relaxed">
                {detailService.description}
              </p>

              <div className="p-4 bg-[#F6F2E9] rounded-xl space-y-2 text-xs border border-[#173C32]/10">
                <div className="flex justify-between">
                  <span className="text-[#56665E]">Estimasi Durasi</span>
                  <span className="font-semibold text-[#173C32] num-tabular">
                    {detailService.duration_minutes} Menit
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#173C32]/10">
                  <span className="text-[#56665E]">Tarif Layanan</span>
                  <span className="font-bold text-base text-[#173C32] num-tabular">
                    {formatRupiah(detailService.price)}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDetailService(null)}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#56665E] hover:text-[#173C32]"
                >
                  Tutup
                </button>
                <Link
                  to={`/dashboard/book?service=${detailService.id}`}
                  className="min-h-[44px] inline-flex items-center px-5 py-2.5 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl focus-clean"
                >
                  Pesan Layanan Ini
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
