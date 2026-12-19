import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Service, BusinessSettings } from '../types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';
export const googleClientId: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

// Detect if real Supabase credentials are configured in .env
export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('https://') &&
    supabaseUrl.includes('supabase.co') &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-supabase')
);

/**
 * Format currency to Rupiah Indonesia (Rp)
 */
export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Format YYYY-MM-DD date into readable Indonesian date string
 */
export function formatDateID(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = dateStr.includes('T') ? new Date(dateStr) : new Date(`${dateStr}T00:00:00`);
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// Initial catalog of cleaning services in Rupiah reflecting real Indonesian market rates
export const DEMO_SERVICES: Service[] = [
  {
    id: 'c1e48342-990a-40a2-9fa9-6f10d65b7901',
    name: 'Pembersihan Rumah Standar',
    slug: 'general-home-cleaning',
    description:
      'Pembersihan menyeluruh seluruh ruangan: menyapu, mengepel lantai, pembersihan debu perabot, sanitasi permukaan sering disentuh, dan pembuangan sampah. Tarif standar Rp 75.000 per jam.',
    price: 150000,
    image_url: '/assets/aistudio/Pembersihan_Rumah_Standar_b062651e.jpg',
    category: 'residential',
    duration_minutes: 120,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'c1e48342-990a-40a2-9fa9-6f10d65b7902',
    name: 'Pembersihan Dapur Intensif',
    slug: 'deep-kitchen-cleaning',
    description:
      'Pembersihan kerak minyak kompor, saringan exhaust hood, dinding keramik backsplash, sterilisasi bak cuci piring, dan lap kabinet luar. Tarif Rp 85.000 per jam.',
    price: 170000,
    image_url: '/assets/aistudio/Pembersihan_Dapur_Intensif_e446e6a3.jpg',
    category: 'specialized',
    duration_minutes: 120,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'c1e48342-990a-40a2-9fa9-6f10d65b7903',
    name: 'Sanitasi & Kerak Kamar Mandi',
    slug: 'bathroom-sanitization',
    description:
      'Pembersihan nat lantai dan dinding keramik, pengikisan kerak air dan sabun pada kaca shower, disinfeksi kloset standar higienis, serta pemolesan cermin dan keran. Tarif Rp 90.000 per jam.',
    price: 180000,
    image_url: '/assets/aistudio/Sanitasi___Kerak_Kamar_Mand_eab80223.jpg',
    category: 'specialized',
    duration_minutes: 120,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'c1e48342-990a-40a2-9fa9-6f10d65b7904',
    name: 'Kamar Tidur & Pergantian Sprei',
    slug: 'bedroom-linen-refresh',
    description:
      'Vakum kasur untuk pengurangan tungau debu, perapian dan pergantian sprei bersih, pembersihan kolong ranjang, lap lemari pakaian, dan penyegaran udara kamar. Tarif Rp 65.000 per jam.',
    price: 130000,
    image_url: '/assets/aistudio/Kamar_Tidur___Pergantian_Sprei_7f1894f7.jpg',
    category: 'residential',
    duration_minutes: 120,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'c1e48342-990a-40a2-9fa9-6f10d65b7905',
    name: 'Ruang Keluarga & Perawatan Sofa',
    slug: 'living-room-carpet-care',
    description:
      'Pembersihan serat sofa kain dan karpet menggunakan vakum berkekuatan tinggi, pengelapan kabinet TV dan rak buku, pembersihan sudut plin lantai, dan aromaterapi alami. Tarif Rp 80.000 per jam.',
    price: 160000,
    image_url: '/assets/aistudio/Ruang_Keluarga___Perawatan_Sofa_599341be.jpg',
    category: 'residential',
    duration_minutes: 120,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'c1e48342-990a-40a2-9fa9-6f10d65b7906',
    name: 'Deep Cleaning Menyeluruh (Paket Borongan)',
    slug: 'full-move-in-deep-cleaning',
    description:
      'Pembersihan total pasca renovasi atau persiapan pindah hunian. Mencakup detail rel jendela, ventilasi, bagian dalam lemari kosong, noda cat atau semen halus, dan disinfeksi total. Mulai Rp 25.000 per m2 atau paket borongan hunian.',
    price: 1250000,
    image_url: '/assets/aistudio/Deep_Cleaning_Menyeluruh_6f358856.jpg',
    category: 'deep-cleaning',
    duration_minutes: 240,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

// Honest placeholder business settings (never fabricate real bank account numbers)
export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  id: 1,
  payment_policy: 'FLEXIBLE',
  allow_bank_transfer: true,
  allow_cash: true,
  bank_name: '[NAMA BANK RESMI BELUM DIATUR]',
  bank_account_number: '[NOMOR REKENING RESMI BELUM DIATUR]',
  bank_account_holder: '[ATAS NAMA REKENING BELUM DIATUR]',
  payment_instructions:
    'Lakukan transfer sesuai total tagihan pada rincian pesanan, lalu unggah bukti transfer melalui halaman Pesanan Saya agar Admin dapat memverifikasi pembayaran Anda.',
  updated_at: '2026-01-01T00:00:00Z',
};

// Initialize live Supabase client or inert preview client
export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : createClient('https://mock-cleanhome-supabase.co', 'mock-anon-key-preview', {
      auth: {
        persistSession: false,
      },
    });

/**
 * Information Disclosure Prevention: Safe Error Sanitizer
 * Strips SQL errors, internal table/column names, and stack traces.
 */
export function sanitizeErrorMessage(error: unknown): string {
  if (!error) return 'Terjadi kendala tidak terduga. Silakan coba kembali.';

  const errorObj = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : null;
  const message =
    typeof error === 'string'
      ? error
      : typeof errorObj?.message === 'string'
        ? errorObj.message
        : '';
  const code =
    typeof errorObj?.code === 'string'
      ? errorObj.code.trim().toLowerCase()
      : typeof errorObj?.error_code === 'string'
        ? errorObj.error_code.trim().toLowerCase()
        : '';
  const status = typeof errorObj?.status === 'number' ? errorObj.status : undefined;

  const lower = message.toLowerCase();

  // Pass through explicit clean business-domain messages written in Indonesian
  if (
    message.includes('Akun Google ini belum terdaftar') ||
    message.includes('Jadwal yang dipilih bentrok') ||
    message.includes('Tidak dapat menyetujui: jadwal bentrok') ||
    message.includes('Jadwal reservasi tidak boleh berada di waktu lampau') ||
    message.includes('Pilih minimal satu layanan kebersihan') ||
    message.includes('Salah satu layanan yang dipilih tidak ditemukan') ||
    message.includes('Akses ditolak: Anda harus login terlebih dahulu') ||
    message.includes('Alasan penolakan') ||
    message.includes('Username atau kata sandi Admin salah') ||
    message.includes('Kata sandi saat ini tidak sesuai') ||
    message.includes('Kata sandi baru minimal') ||
    message.includes('Username harus 3 sampai 32 karakter') ||
    message.includes('Username tersebut sudah digunakan') ||
    message.includes('Sesi Admin tidak valid') ||
    message.includes('Pesanan tidak ditemukan') ||
    message.includes('Layanan tidak ditemukan') ||
    message.includes('Data pembayaran tidak ditemukan') ||
    message.includes('Terlalu banyak percobaan') ||
    message.includes('Pengiriman email sedang mencapai batas')
  ) {
    return message;
  }

  // Detect uninitialized Supabase RPCs safely (without exposing SQL or function names)
  if (
    code === 'pgrst202' ||
    lower.includes('could not find the function') ||
    lower.includes('pgrst202') ||
    (lower.includes('function') && lower.includes('does not exist'))
  ) {
    return 'Database Supabase belum selesai diinisialisasi. Jalankan ulang file supabase/setup.sql di Supabase SQL Editor lalu coba kembali.';
  }

  // Rate limiting & email quota mapping (check specific email limit before generic 429)
  if (
    code === 'over_email_send_rate_limit' ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email rate limit')
  ) {
    return 'Pengiriman email sedang mencapai batas. Silakan coba kembali beberapa saat lagi.';
  }
  if (
    code === 'over_request_rate_limit' ||
    status === 429 ||
    lower.includes('too many requests') ||
    lower.includes('rate limit')
  ) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Silakan tunggu beberapa menit lalu coba kembali.';
  }

  // Authentication error mapping (uses both GoTrue error.code and message)
  if (
    code === 'invalid_credentials' ||
    code === 'invalid_grant' ||
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_grant')
  ) {
    return 'Email atau kata sandi yang Anda masukkan salah.';
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    lower.includes('user already registered') ||
    lower.includes('already exists')
  ) {
    return 'Alamat email ini sudah terdaftar. Silakan masuk.';
  }
  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    return 'Alamat email Anda belum diverifikasi. Silakan periksa kotak masuk email Anda.';
  }
  if (code === 'weak_password' || lower.includes('password should be at least')) {
    return 'Kata sandi belum memenuhi ketentuan keamanan. Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.';
  }
  if (code === 'invalid_email' || code === 'email_address_invalid') {
    return 'Format alamat email tidak valid.';
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled') {
    return 'Pendaftaran dengan email sedang tidak tersedia sementara. Silakan gunakan Google atau hubungi Admin.';
  }
  if (code === 'validation_failed') {
    return 'Data yang dimasukkan belum valid. Periksa kembali alamat email dan kata sandi Anda.';
  }
  if (lower.includes('jwt expired') || lower.includes('token is expired')) {
    return 'Sesi Anda telah kedaluwarsa. Silakan masuk kembali.';
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'Akses ditolak. Anda tidak memiliki izin untuk mengakses data ini.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('fetch failed')) {
    return 'Koneksi jaringan terputus. Pastikan sambungan internet Anda aktif.';
  }
  if (lower.includes('access_denied') || lower.includes('user cancelled') || lower.includes('user_cancelled')) {
    return 'Proses masuk dengan akun Google dibatalkan.';
  }
  if (lower.includes('popup_closed') || lower.includes('closed by user')) {
    return 'Jendela otorisasi Google ditutup sebelum proses selesai.';
  }
  if (lower.includes('oauth') && (lower.includes('not configured') || lower.includes('disabled'))) {
    return 'Layanan masuk dengan Google saat ini sedang tidak tersedia. Silakan gunakan email dan kata sandi.';
  }
  if (code === 'unexpected_failure' || status === 500) {
    return 'Terjadi gangguan pada layanan autentikasi. Silakan coba kembali beberapa saat lagi.';
  }

  // Generic safe fallback (never leaks SQL, table names, or stack traces)
  return 'Permintaan Anda belum dapat diselesaikan saat ini. Silakan coba kembali beberapa saat lagi.';
}
