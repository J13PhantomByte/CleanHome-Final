import React, { useEffect, useState, useCallback } from 'react';
import {
  fetchServices,
  adminCreateService,
  adminUpdateService,
  adminDeleteOrDeactivateService,
  subscribeToCleanHomeRealtime,
} from '../../services/cleanhomeApi';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatRupiah } from '../../lib/supabase';
import { serviceSchema } from '../../schemas';
import { Service } from '../../types';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { Plus, Pencil, Trash2, Power, Clock, X } from 'lucide-react';

const CATEGORY_OPTIONS = [
  { value: 'residential', label: 'Hunian & Kamar' },
  { value: 'specialized', label: 'Area Khusus (Dapur & Kamar Mandi)' },
  { value: 'deep-cleaning', label: 'Deep Cleaning & Borongan' },
];

const CATEGORY_LABEL_MAP: Record<string, string> = {
  residential: 'Hunian & Kamar',
  specialized: 'Area Khusus',
  'deep-cleaning': 'Deep Cleaning',
};

const PRESET_SERVICE_IMAGES = [
  { label: 'Pembersihan Rumah Standar', url: '/assets/aistudio/Pembersihan_Rumah_Standar_b062651e.jpg' },
  { label: 'Deep Cleaning Menyeluruh', url: '/assets/aistudio/Deep_Cleaning_Menyeluruh_6f358856.jpg' },
  { label: 'Pembersihan Dapur Intensif', url: '/assets/aistudio/Pembersihan_Dapur_Intensif_e446e6a3.jpg' },
  { label: 'Sanitasi Kamar Mandi', url: '/assets/aistudio/Sanitasi___Kerak_Kamar_Mand_eab80223.jpg' },
  { label: 'Kamar Tidur & Sprei', url: '/assets/aistudio/Kamar_Tidur___Pergantian_Sprei_7f1894f7.jpg' },
  { label: 'Ruang Keluarga & Sofa', url: '/assets/aistudio/Ruang_Keluarga___Perawatan_Sofa_599341be.jpg' },
];

interface ServiceFormState {
  name: string;
  description: string;
  price: string;
  duration_minutes: string;
  category: string;
  image_url: string;
  is_active: boolean;
}

const EMPTY_FORM: ServiceFormState = {
  name: '',
  description: '',
  price: '120000',
  duration_minutes: '120',
  category: 'residential',
  image_url: PRESET_SERVICE_IMAGES[0].url,
  is_active: true,
};

export const AdminServicesPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [services, setServices] = useState<Service[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Service | null>(null);

  const loadServices = useCallback(async () => {
    const res = await fetchServices(true);
    if (!res.error) setServices(res.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadServices();
    const unsub = subscribeToCleanHomeRealtime({
      channelKey: 'admin-services-page',
      onSync: () => loadServices(),
    });
    return unsub;
  }, [loadServices]);

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) setIsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, isSaving]);

  const openCreateModal = () => {
    setEditingService(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (srv: Service) => {
    setEditingService(srv);
    setForm({
      name: srv.name,
      description: srv.description,
      price: String(srv.price),
      duration_minutes: String(srv.duration_minutes),
      category: srv.category,
      image_url: srv.image_url || '',
      is_active: srv.is_active,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const parsed = serviceSchema.safeParse({
      name: form.name,
      description: form.description,
      price: Number(form.price),
      duration_minutes: Number(form.duration_minutes),
      category: form.category,
      image_url: form.image_url,
      is_active: form.is_active,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Periksa kembali data layanan.');
      return;
    }

    setFormError(null);
    setIsSaving(true);

    const payload = {
      name: parsed.data.name,
      description: parsed.data.description,
      price: parsed.data.price,
      duration_minutes: parsed.data.duration_minutes,
      category: parsed.data.category,
      image_url: parsed.data.image_url || null,
      is_active: parsed.data.is_active,
    };

    const res = editingService
      ? await adminUpdateService(editingService.id, payload, user.id)
      : await adminCreateService(payload, user.id);

    setIsSaving(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }

    showToast({
      type: 'success',
      title: editingService ? 'Layanan diperbarui' : 'Layanan ditambahkan',
      description: `Perubahan katalog "${payload.name}" langsung tersinkron ke halaman pelanggan.`,
    });
    setIsModalOpen(false);
    await loadServices();
  };

  const handleToggleActive = async (srv: Service) => {
    if (!user) return;
    const res = await adminUpdateService(srv.id, { is_active: !srv.is_active }, user.id);
    if (res.error) {
      showToast({ type: 'error', title: 'Gagal mengubah status', description: res.error });
      return;
    }
    showToast({
      type: 'success',
      title: srv.is_active ? 'Layanan dinonaktifkan' : 'Layanan diaktifkan',
      description: `"${srv.name}" ${srv.is_active ? 'tidak lagi tampil' : 'kini tersedia'} untuk pemesanan baru.`,
    });
    await loadServices();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !user) return;
    setIsSaving(true);
    const res = await adminDeleteOrDeactivateService(deleteTarget.id, user.id);
    setIsSaving(false);

    if (res.error) {
      showToast({ type: 'error', title: 'Gagal memproses', description: res.error });
      return;
    }

    showToast({
      type: 'success',
      title: res.mode === 'deleted' ? 'Layanan dihapus permanen' : 'Layanan dinonaktifkan',
      description:
        res.mode === 'deleted'
          ? `"${deleteTarget.name}" telah dihapus dari katalog.`
          : `"${deleteTarget.name}" sudah pernah dipesan sehingga dinonaktifkan agar riwayat transaksi lama tetap utuh.`,
    });
    setDeleteTarget(null);
    await loadServices();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-[#56665E]">
          Kelola daftar layanan, harga Rupiah, estimasi durasi, dan status aktif katalog CleanHome.
        </p>
        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#173C32] hover:bg-[#245746] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-clean shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Tambah Layanan</span>
        </button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="clean-card h-72 animate-pulse bg-white/70" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {services.map((srv) => (
            <article
              key={srv.id}
              className={`clean-card overflow-hidden flex flex-col ${
                !srv.is_active ? 'opacity-75' : ''
              }`}
            >
              <div className="aspect-[16/10] w-full bg-[#F6F2E9] overflow-hidden relative">
                {srv.image_url ? (
                  <img
                    src={srv.image_url}
                    alt={srv.name}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-[#56665E]">
                    Tanpa gambar
                  </div>
                )}
                <span
                  className={`absolute top-3 left-3 px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                    srv.is_active
                      ? 'bg-[#173C32] text-white border-[#173C32]'
                      : 'bg-neutral-200 text-neutral-700 border-neutral-300'
                  }`}
                >
                  {srv.is_active ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#245746]">
                    <span>{CATEGORY_LABEL_MAP[srv.category] || srv.category}</span>
                    <span className="inline-flex items-center gap-1 text-[#56665E]">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      {srv.duration_minutes} menit
                    </span>
                  </div>
                  <h3 className="font-serif-luxury text-lg font-bold text-[#173C32] leading-snug">
                    {srv.name}
                  </h3>
                  <p className="text-xs text-[#56665E] line-clamp-3 leading-relaxed">
                    {srv.description}
                  </p>
                </div>

                <div className="space-y-3 pt-3 border-t border-[#173C32]/10">
                  <p className="text-lg font-bold text-[#173C32] num-tabular">
                    {formatRupiah(srv.price)}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(srv)}
                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F6F2E9] hover:bg-[#A6E3C6]/45 text-xs font-semibold text-[#173C32] inline-flex items-center justify-center gap-1.5 focus-clean"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(srv)}
                      aria-label={srv.is_active ? `Nonaktifkan ${srv.name}` : `Aktifkan ${srv.name}`}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#173C32]/15 hover:bg-[#F6F2E9] text-xs font-semibold text-[#173C32] inline-flex items-center justify-center gap-1 focus-clean"
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{srv.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(srv)}
                      aria-label={`Hapus ${srv.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-red-50 hover:bg-red-100 text-[#B42318] border border-[#B42318]/20 focus-clean"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Service Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) setIsModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl bg-white rounded-2xl border border-[#173C32]/15 shadow-2xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 bg-[#173C32] text-white flex items-center justify-between">
              <h2 id="service-modal-title" className="font-serif-luxury text-lg font-bold">
                {editingService ? 'Ubah Detail Layanan' : 'Tambah Layanan Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup form layanan"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10 focus-clean"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-[#B42318]/25 text-xs font-medium text-[#B42318]">
                  {formError}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="srv-name" className="block text-xs font-semibold text-[#173C32]">
                  Nama Layanan
                </label>
                <input
                  id="srv-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Contoh: Pembersihan Rumah Standar"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="srv-price" className="block text-xs font-semibold text-[#173C32]">
                    Harga (Rupiah)
                  </label>
                  <input
                    id="srv-price"
                    type="number"
                    min={10000}
                    step={5000}
                    required
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] num-tabular focus-clean"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="srv-duration" className="block text-xs font-semibold text-[#173C32]">
                    Estimasi Durasi (Menit)
                  </label>
                  <input
                    id="srv-duration"
                    type="number"
                    min={30}
                    max={1440}
                    step={15}
                    required
                    value={form.duration_minutes}
                    onChange={(e) => setForm((f) => ({ ...f, duration_minutes: e.target.value }))}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] num-tabular focus-clean"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="srv-category" className="block text-xs font-semibold text-[#173C32]">
                  Kategori Layanan
                </label>
                <select
                  id="srv-category"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
                >
                  {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="srv-desc" className="block text-xs font-semibold text-[#173C32]">
                  Deskripsi Cakupan Kerja
                </label>
                <textarea
                  id="srv-desc"
                  rows={3}
                  required
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Jelaskan ruang lingkup pengerjaan, perlengkapan, dan hasil layanan."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-sm text-[#173C32] focus-clean"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="srv-img" className="block text-xs font-semibold text-[#173C32]">
                  URL Gambar Layanan (atau pilih galeri resmi CleanHome)
                </label>
                <input
                  id="srv-img"
                  type="text"
                  value={form.image_url}
                  onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                  placeholder="/assets/aistudio/..."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#173C32]/20 bg-[#F6F2E9]/60 text-xs text-[#173C32] focus-clean"
                />
                <div className="grid grid-cols-3 gap-2">
                  {PRESET_SERVICE_IMAGES.map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, image_url: img.url }))}
                      className={`p-1.5 rounded-lg border text-left transition-colors focus-clean ${
                        form.image_url === img.url
                          ? 'border-[#173C32] bg-[#A6E3C6]/35'
                          : 'border-[#173C32]/15 hover:bg-[#F6F2E9]'
                      }`}
                    >
                      <img
                        src={img.url}
                        alt={img.label}
                        className="w-full h-12 object-cover rounded"
                      />
                      <span className="block text-[10px] font-medium text-[#173C32] truncate mt-1">
                        {img.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 text-xs font-semibold text-[#173C32] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  className="w-4 h-4 rounded accent-[#173C32]"
                />
                <span>Tampilkan layanan ini pada katalog pemesanan pelanggan</span>
              </label>
            </div>

            <div className="px-6 py-4 bg-[#F6F2E9] border-t border-[#173C32]/10 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-[#56665E] hover:text-[#173C32] focus-clean"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] focus-clean disabled:opacity-50"
              >
                {isSaving ? 'Menyimpan...' : editingService ? 'Simpan Perubahan' : 'Simpan Layanan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Hapus Layanan "${deleteTarget?.name || ''}"?`}
        description="Jika layanan sudah pernah digunakan pada pesanan pelanggan, sistem akan menonaktifkannya secara otomatis agar histori harga dan invoice tetap terjaga."
        confirmLabel="Ya, Lanjutkan"
        variant="danger"
        isProcessing={isSaving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
