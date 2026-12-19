import React, { useState, useEffect } from 'react';
import { useAuth } from '../../features/auth/AuthContext';
import { Service, Booking } from '../../types';
import { createBooking } from '../../features/bookings/bookingService';
import { bookingSchema } from '../../schemas';
import { formatRupiah, formatDateID } from '../../lib/supabase';
import { X, Calendar, Clock, MapPin, AlertCircle, CheckCircle } from 'lucide-react';

interface BookingModalProps {
  service: Service | null;
  isOpen: boolean;
  onClose: () => void;
  onBookingSuccess?: (newBooking: Booking) => void;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  service,
  isOpen,
  onClose,
  onBookingSuccess,
}) => {
  const { user, profile } = useAuth();
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [serviceAddress, setServiceAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successBooking, setSuccessBooking] = useState<Booking | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (profile?.address) {
        setServiceAddress(profile.address);
      }
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      setScheduledDate(tomorrow.toISOString().split('T')[0]);
      setServerError(null);
      setSuccessBooking(null);
      setErrors({});
    }
  }, [isOpen, profile]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !service) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setServerError('Silakan masuk akun terlebih dahulu untuk melakukan reservasi.');
      return;
    }

    setServerError(null);
    setErrors({});

    const validation = bookingSchema.safeParse({
      serviceId: service.id,
      scheduledDate,
      scheduledTime,
      serviceAddress,
      notes,
    });

    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.issues.forEach((issue) => {
        const path = issue.path[0] as string;
        fieldErrors[path] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    const combinedTimestamp = new Date(`${scheduledDate}T${scheduledTime}:00`).toISOString();

    const result = await createBooking({
      userId: user.id,
      serviceId: service.id,
      scheduledAt: combinedTimestamp,
      serviceAddress,
      notes,
    });

    setIsSubmitting(false);

    if (result.error) {
      setServerError(result.error);
      return;
    }

    if (result.data) {
      setSuccessBooking(result.data);
      if (onBookingSuccess) {
        onBookingSuccess(result.data);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-xl border border-[#173C32]/15 overflow-hidden">
        <div className="px-6 py-5 bg-[#F6F2E9] border-b border-[#173C32]/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/logo_d6f115d4.png"
              alt="CleanHome"
              className="w-8 h-8 object-contain"
            />
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#245746] block">
                Reservasi Layanan Kebersihan
              </span>
              <h3 id="booking-modal-title" className="text-lg font-serif-luxury font-bold text-[#173C32]">
                {service.name}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#56665E] hover:text-[#173C32] hover:bg-[#173C32]/10 focus-clean"
            aria-label="Tutup formulir reservasi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {successBooking ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-[#A6E3C6]/45 text-[#173C32] flex items-center justify-center">
                <CheckCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xl font-bold text-[#173C32]">Reservasi Berhasil Diajukan</h4>
                <p className="text-xs text-[#56665E] max-w-sm mx-auto">
                  Kode pesanan <strong className="text-[#173C32]">{successBooking.booking_code}</strong>{' '}
                  telah dicatat dengan status{' '}
                  <span className="font-semibold text-[#245746]">Menunggu Persetujuan</span>.
                </p>
              </div>

              <div className="p-4 bg-[#F6F2E9] rounded-xl text-left text-xs space-y-2 border border-[#173C32]/10">
                <div className="flex justify-between gap-2">
                  <span className="text-[#56665E]">Paket Layanan:</span>
                  <span className="font-semibold text-[#173C32] text-right">{service.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#56665E]">Jadwal Kunjungan:</span>
                  <span className="font-semibold text-[#173C32] num-tabular text-right">
                    {formatDateID(successBooking.booking_date)} pukul {successBooking.booking_time} WIB
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#56665E]">Alamat Hunian:</span>
                  <span className="font-semibold text-[#173C32] text-right max-w-[220px] truncate">
                    {successBooking.address}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#173C32]/10">
                  <span className="text-[#56665E]">Total Terkunci:</span>
                  <span className="font-bold text-base text-[#173C32] num-tabular">
                    {formatRupiah(successBooking.total_price)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] py-3 px-4 bg-[#173C32] text-white text-sm font-semibold rounded-xl hover:bg-[#245746] transition-colors focus-clean"
              >
                Tutup & Lihat Riwayat Pesanan
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {serverError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-[#B42318]/20 flex items-start gap-2.5 text-xs text-[#B42318]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{serverError}</span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-[#F6F2E9] border border-[#173C32]/10 flex items-center justify-between text-xs">
                <div>
                  <span className="text-[#56665E]">Perkiraan Durasi:</span>{' '}
                  <span className="font-semibold text-[#173C32] num-tabular">
                    {service.duration_minutes} Menit
                  </span>
                </div>
                <div>
                  <span className="text-[#56665E]">Tarif Layanan:</span>{' '}
                  <span className="font-bold text-base text-[#173C32] num-tabular">
                    {formatRupiah(service.price)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#173C32] mb-1">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#245746]" />
                      Tanggal Kunjungan
                    </span>
                  </label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#173C32]/20 bg-white focus-clean"
                    required
                  />
                  {errors.scheduledDate && (
                    <p className="mt-1 text-xs text-[#B42318]">{errors.scheduledDate}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#173C32] mb-1">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#245746]" />
                      Jam Kedatangan Petugas
                    </span>
                  </label>
                  <select
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#173C32]/20 bg-white focus-clean"
                  >
                    <option value="08:00">08:00 WIB (Sesi Pagi)</option>
                    <option value="09:00">09:00 WIB (Sesi Pagi)</option>
                    <option value="11:00">11:00 WIB (Sesi Siang)</option>
                    <option value="13:30">13:30 WIB (Sesi Siang)</option>
                    <option value="15:30">15:30 WIB (Sesi Sore)</option>
                  </select>
                  {errors.scheduledTime && (
                    <p className="mt-1 text-xs text-[#B42318]">{errors.scheduledTime}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#173C32] mb-1">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#245746]" />
                    Alamat Lengkap Hunian
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={serviceAddress}
                  onChange={(e) => setServiceAddress(e.target.value)}
                  placeholder="Nama jalan, nomor rumah atau apartemen, tower, lantai, patokan..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#173C32]/20 bg-white focus-clean"
                  required
                />
                {errors.serviceAddress && (
                  <p className="mt-1 text-xs text-[#B42318]">{errors.serviceAddress}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#173C32] mb-1">
                  Catatan Khusus untuk Petugas (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Ada hewan peliharaan, mohon fokus area wastafel."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#173C32]/20 bg-white focus-clean"
                />
                {errors.notes && <p className="mt-1 text-xs text-[#B42318]">{errors.notes}</p>}
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-[#173C32]/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 py-2 text-xs font-medium text-[#56665E] hover:text-[#173C32] rounded-lg focus-clean"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[42px] px-5 py-2.5 text-xs font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean disabled:opacity-50"
                >
                  {isSubmitting ? 'Memproses...' : 'Ajukan Reservasi Ini'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
