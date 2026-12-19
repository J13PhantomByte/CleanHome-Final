import { z } from 'zod';

const phoneRegex = /^(\+62|62|0)[0-9\-\s]{8,16}$/;

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Nama lengkap minimal 2 karakter')
      .max(100, 'Nama lengkap maksimal 100 karakter'),
    email: z
      .string()
      .trim()
      .email('Format email tidak valid')
      .max(255, 'Email terlalu panjang'),
    phone: z
      .string()
      .trim()
      .regex(phoneRegex, 'Nomor telepon harus format Indonesia yang valid (contoh: 081234567890)'),
    password: z
      .string()
      .min(8, 'Kata sandi minimal 8 karakter')
      .regex(/[A-Za-z]/, 'Kata sandi harus mengandung minimal 1 huruf')
      .regex(/[0-9]/, 'Kata sandi harus mengandung minimal 1 angka'),
    confirmPassword: z.string(),
    termsAccepted: z.literal(true, {
      message: 'Anda harus menyetujui Syarat dan Ketentuan',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
  rememberMe: z.boolean().optional(),
});

export type LoginFormData = z.infer<typeof loginSchema>;

export const adminLoginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(32, 'Username maksimal 32 karakter'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
});

export type AdminLoginFormData = z.infer<typeof adminLoginSchema>;

export const adminUsernameSchema = z.object({
  newUsername: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9._-]{3,32}$/,
      'Username harus 3 sampai 32 karakter (huruf kecil, angka, titik, garis bawah, atau strip)'
    ),
  currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi untuk verifikasi'),
});

export const adminPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi'),
    newPassword: z
      .string()
      .min(8, 'Kata sandi baru minimal 8 karakter')
      .regex(/[A-Za-z]/, 'Kata sandi baru harus mengandung minimal 1 huruf')
      .regex(/[0-9]/, 'Kata sandi baru harus mengandung minimal 1 angka'),
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'Konfirmasi kata sandi baru tidak cocok',
    path: ['confirmNewPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
});

export type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Kata sandi minimal 8 karakter')
      .regex(/[A-Za-z]/, 'Kata sandi harus mengandung minimal 1 huruf')
      .regex(/[0-9]/, 'Kata sandi harus mengandung minimal 1 angka'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok',
    path: ['confirmPassword'],
  });

export type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

export const multiBookingSchema = z.object({
  items: z
    .array(
      z.object({
        serviceId: z.string().min(1, 'Layanan tidak valid'),
        quantity: z.number().int().min(1, 'Jumlah minimal 1').max(20, 'Jumlah maksimal 20'),
      })
    )
    .min(1, 'Pilih minimal satu layanan kebersihan'),
  customerName: z
    .string()
    .trim()
    .min(2, 'Nama pemesan minimal 2 karakter')
    .max(100, 'Nama pemesan maksimal 100 karakter'),
  customerPhone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Nomor telepon harus valid (contoh: 081234567890)'),
  address: z
    .string()
    .trim()
    .min(8, 'Alamat lengkap minimal 8 karakter')
    .max(300, 'Alamat lengkap maksimal 300 karakter'),
  province: z.string().trim().min(2, 'Provinsi wajib diisi').max(80),
  city: z.string().trim().min(2, 'Kota atau Kabupaten wajib diisi').max(80),
  district: z.string().trim().min(2, 'Kecamatan wajib diisi').max(80),
  postalCode: z
    .string()
    .trim()
    .regex(/^[0-9]{5}$/, 'Kode pos harus terdiri dari 5 digit angka'),
  bookingDate: z
    .string()
    .min(1, 'Pilih tanggal kunjungan')
    .refine(
      (val) => {
        const selected = new Date(`${val}T00:00:00`);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return !isNaN(selected.getTime()) && selected >= today;
      },
      { message: 'Tanggal kunjungan tidak boleh di masa lampau' }
    ),
  bookingTime: z
    .string()
    .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Pilih jam kedatangan yang valid'),
  notes: z
    .string()
    .trim()
    .max(1000, 'Catatan tambahan maksimal 1000 karakter')
    .optional()
    .or(z.literal('')),
  paymentMethod: z.enum(['BANK_TRANSFER', 'CASH']),
  agreementConfirmed: z.literal(true, {
    message: 'Centang konfirmasi kebenaran informasi pemesanan sebelum mengirim',
  }),
});

export type MultiBookingFormData = z.infer<typeof multiBookingSchema>;

// Preserved single booking schema for backward test compatibility
export const bookingSchema = z.object({
  serviceId: z.string().min(1, 'Pilih layanan kebersihan'),
  scheduledDate: z
    .string()
    .min(1, 'Pilih tanggal reservasi')
    .refine(
      (val) => {
        const selected = new Date(val);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return selected >= today;
      },
      { message: 'Tanggal reservasi tidak boleh di masa lampau' }
    ),
  scheduledTime: z.string().min(1, 'Pilih jam kedatangan tim'),
  serviceAddress: z
    .string()
    .trim()
    .min(5, 'Alamat layanan minimal 5 karakter')
    .max(255, 'Alamat layanan maksimal 255 karakter'),
  notes: z
    .string()
    .trim()
    .max(500, 'Catatan tambahan maksimal 500 karakter')
    .optional()
    .or(z.literal('')),
});

export type BookingFormData = z.infer<typeof bookingSchema>;

export const serviceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Nama layanan minimal 3 karakter')
    .max(120, 'Nama layanan maksimal 120 karakter'),
  description: z
    .string()
    .trim()
    .min(10, 'Deskripsi layanan minimal 10 karakter')
    .max(1500, 'Deskripsi layanan maksimal 1500 karakter'),
  price: z.number().min(10000, 'Harga minimal Rp 10.000').max(100000000, 'Harga terlalu besar'),
  duration_minutes: z
    .number()
    .int()
    .min(30, 'Durasi minimal 30 menit')
    .max(1440, 'Durasi maksimal 24 jam'),
  category: z.string().trim().min(2, 'Pilih kategori layanan').max(50),
  image_url: z.string().trim().optional().or(z.literal('')),
  is_active: z.boolean(),
});

export type ServiceFormData = z.infer<typeof serviceSchema>;

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Nama lengkap minimal 2 karakter')
    .max(100, 'Nama lengkap maksimal 100 karakter'),
  phone: z
    .string()
    .trim()
    .max(30, 'Nomor telepon maksimal 30 karakter')
    .optional()
    .or(z.literal('')),
  address: z
    .string()
    .trim()
    .max(255, 'Alamat maksimal 255 karakter')
    .optional()
    .or(z.literal('')),
});

export type ProfileFormData = z.infer<typeof profileSchema>;

export const rejectReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Alasan penolakan minimal 5 karakter agar jelas bagi pelanggan')
    .max(500, 'Alasan penolakan maksimal 500 karakter'),
});
