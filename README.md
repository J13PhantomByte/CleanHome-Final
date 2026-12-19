# CleanHome - Platform Layanan Kebersihan Rumah

**CleanHome** adalah platform layanan kebersihan rumah profesional untuk pasar Indonesia (tarif Rupiah) yang dibangun dengan **React 19, TypeScript, Vite, Tailwind CSS v4, dan Supabase**.

Aplikasi ini memiliki dua area terpisah yang tersinkronisasi secara real-time:
1. **Customer Dashboard (`/dashboard`)**: Registrasi/Login (Email atau Google), katalog layanan, pemesanan multi-layanan, peta alamat interaktif (Leaflet + OpenStreetMap), pembayaran manual (Transfer Bank / Tunai), unggah bukti transfer, dan pemantauan status kunjungan.
2. **Admin Dashboard (`/admin`)**: Kelola layanan (CRUD), persetujuan & penolakan pesanan, verifikasi pembayaran manual, penjadwalan kunjungan anti-bentrok, data pelanggan, laporan penjualan (ekspor CSV), pengaturan rekening bisnis, serta ubah username & password Admin secara real-time.

---

## Ringkasan Akses Cepat

| Halaman | Alamat URL | Keterangan |
| :--- | :--- | :--- |
| Halaman Utama (Publik) | `/` | Landing page & katalog layanan |
| Login Pelanggan | `/login` | Masuk dengan Email atau Google |
| Daftar Pelanggan | `/register` | Daftar baru dengan Email atau Google |
| Dashboard Pelanggan | `/dashboard` | Pemesanan & riwayat layanan pelanggan |
| **Login Admin** | `/admintersembunyi` (atau `/admin/login`) | Default: username **`admin`**, password **`admin`** |
| **Dashboard Admin** | `/admin` | Panel operasional pengelola utama |

---

## Langkah 1: Instalasi & Menjalankan Secara Lokal (Langsung Jalan)

Anda bisa langsung menjalankan CleanHome di komputer Anda hanya dalam 3 perintah (tanpa wajib menghubungkan Supabase terlebih dahulu karena tersedia mode pratinjau lokal otomatis).

### Prasyarat
- **Node.js** versi 18 atau lebih baru ([unduh di sini](https://nodejs.org/))
- **npm** (otomatis terpasang bersama Node.js)

### Cara Menjalankan
1. Buka terminal di folder proyek `cleanhome`.
2. Pasang semua paket yang dibutuhkan:
   ```bash
   npm install
   ```
3. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
4. Buka browser dan kunjungi:
   - Website utama: `http://localhost:3000`
   - Login Admin: `http://localhost:3000/admintersembunyi`
     - **Username:** `admin`
     - **Password:** `admin`

> **Catatan:** Pada mode lokal (sebelum `.env.local` diisi), semua data pesanan, layanan, akun pelanggan, serta perubahan username/password Admin tersimpan di browser (`localStorage`) dan langsung tersinkronisasi antar tab secara real-time.

---

## Langkah 2: Menghubungkan Database Supabase via `.env.local` (Cukup 1 File SQL)

Untuk menyimpan data secara permanen di cloud database PostgreSQL (Supabase), Anda **tidak perlu** memasang Supabase CLI, Edge Functions, maupun Auth Hooks. Cukup isi file `.env.local` dan jalankan 1 file SQL.

### 2.1 Buat Proyek Supabase
1. Buka [https://supabase.com](https://supabase.com) lalu klik **New Project**.
2. Isi nama proyek (misalnya `cleanhome`), buat password database, pilih region terdekat (misalnya **Southeast Asia (Singapore)**), lalu klik **Create new project**.

### 2.2 Isi File `.env.local`
1. Di Dashboard Supabase, buka **Project Settings** -> **API**.
2. Salin **Project URL** dan **anon / public key** (atau **Publishable key**).
3. Di root folder proyek CleanHome, salin `.env.example` menjadi `.env.local` lalu isi seperti berikut:
   ```env
   VITE_SUPABASE_URL="https://xxxx-proyek-anda.supabase.co"
   VITE_SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
   ```
   *(Catatan: Anda boleh memakai `VITE_SUPABASE_ANON_KEY` atau `VITE_SUPABASE_PUBLISHABLE_KEY`, keduanya otomatis dikenali aplikasi. Jangan pernah menaruh `service_role` key di file `.env` frontend).*

### 2.3 Jalankan 1 File SQL Setup Database
1. Di Dashboard Supabase, buka menu **SQL Editor** -> **New query**.
2. Buka file `supabase/setup.sql` di proyek ini, salin seluruh isinya (`Ctrl+A` -> `Ctrl+C`), lalu tempel ke SQL Editor Supabase.
3. Klik tombol **Run**.

Hanya dalam satu klik **Run**, skrip `supabase/setup.sql` otomatis membuat:
- Seluruh tabel (`profiles`, `services`, `bookings`, `booking_items`, `payments`, `booking_status_history`, `business_settings`, `admin_credentials`, `admin_sessions`, `admin_logs`)
- 6 layanan kebersihan awal dengan tarif Rupiah
- Akun Admin default (`username: admin`, `password: admin`) yang sudah terenkripsi dengan `bcrypt` (`pgcrypto`)
- Row Level Security (RLS) dan fungsi RPC aman (`SECURITY DEFINER`) agar kredensial Admin tidak pernah bisa dibaca langsung dari client
- Storage bucket `payment-proofs` untuk unggah bukti transfer
- Publikasi **Supabase Realtime** untuk sinkronisasi otomatis

4. Setelah selesai, restart server lokal:
   ```bash
   npm run dev
   ```
   Sekarang website CleanHome sudah terhubung penuh ke database Supabase Anda!

---

## Langkah 3: Mengaktifkan "Login with Google" (Standar & Mudah)

Tombol **Masuk dengan Google** dan **Daftar dengan Google** menggunakan alur OAuth standar Supabase Auth, sehingga pelanggan bisa langsung masuk seperti biasa.

### 3.1 Buat OAuth Client di Google Cloud Console
1. Buka [Google Cloud Console](https://console.cloud.google.com/) -> pilih atau buat proyek baru.
2. Masuk ke **APIs & Services** -> **OAuth consent screen** (atau **Google Auth Platform** -> **Branding**):
   - Pilih **External**, isi App name `CleanHome` dan email support Anda, lalu simpan.
3. Masuk ke **Credentials** -> **+ Create Credentials** -> **OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins:
     - `http://localhost:3000`
     - *(tambahkan domain produksi Anda nanti, misal `https://cleanhome.vercel.app`)*
   - Authorized redirect URIs:
     - Masukkan Callback URL dari Supabase Anda:
       `https://<PROJECT-REF-ANDA>.supabase.co/auth/v1/callback`
4. Klik **Create**, lalu salin **Client ID** dan **Client Secret**.

### 3.2 Aktifkan Google Provider di Supabase
1. Di Dashboard Supabase, buka **Authentication** -> **Providers** -> **Google**.
2. Aktifkan toggle **Enable Sign in with Google**.
3. Tempel **Client ID** dan **Client Secret** dari Google Cloud Console, lalu klik **Save**.
4. Buka **Authentication** -> **URL Configuration**:
   - **Site URL**: `http://localhost:3000` (ganti ke domain produksi saat deploy)
   - **Redirect URLs**: tambahkan `http://localhost:3000/dashboard` dan `http://localhost:3000/**`
5. Selesai! Sekarang klik **Masuk dengan Google** di `/login` atau **Daftar dengan Google** di `/register` dan pelanggan akan langsung diarahkan ke Dashboard Pelanggan.

---

## Langkah 4: Mengubah Username & Password Admin Secara Real-Time

1. Buka halaman `/admintersembunyi` (atau `/admin/login`).
2. Masuk dengan kredensial default:
   - **Username:** `admin`
   - **Password:** `admin`
3. Di sidebar kiri Dashboard Admin, klik menu **Akun Admin** (`/admin/account`).
4. Anda dapat langsung mengubah **Username Admin** maupun **Kata Sandi Admin** (memerlukan verifikasi kata sandi saat ini).
5. Begitu disimpan:
   - Password baru otomatis di-hash dengan `bcrypt` di PostgreSQL (atau SHA-256 salted pada mode lokal).
   - Perubahan langsung aktif **secara real-time** di database dan tersinkronisasi ke seluruh tab Admin yang sedang terbuka.
   - Login berikutnya wajib memakai username dan kata sandi baru tersebut.

---

## Arsitektur Keamanan

Meskipun proses setup dibuat ringkas tanpa Edge Functions, CleanHome tetap menerapkan praktik keamanan lapis ganda:
- **Password Admin Terenkripsi (`bcrypt` / `pgcrypto`)**: Kata sandi Admin tidak pernah disimpan dalam bentuk teks biasa, dan tabel `admin_credentials` serta `admin_sessions` dicabut akses langsungnya (`REVOKE ALL`) dari `anon` dan `authenticated`.
- **Sesi Token Acak + Hash SHA-256**: Login Admin menerbitkan token acak 256-bit yang hanya disimpan hash SHA-256-nya di database dengan masa berlaku otomatis.
- **Row Level Security (RLS)**: Pelanggan hanya bisa membaca dan membatalkan pesanan milik sendiri. Role escalation dicegah langsung di level trigger PostgreSQL.
- **Anti-Manipulasi Harga & Anti-Bentrok Jadwal**: Total harga pesanan selalu dihitung ulang di sisi server berdasarkan harga layanan aktif di database, disertai pengecekan bentrok jadwal otomatis.
- **Sanitasi Error & Validasi Input**: Semua formulir divalidasi dengan `Zod` dan pesan error database internal disaring agar tidak membocorkan nama tabel atau kode SQL.

---

## Perintah Pengembangan & Pengujian

| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan di `http://localhost:3000` |
| `npm test` | Menjalankan seluruh pengujian otomatis (Vitest + Testing Library) |
| `npm run lint` | Pemeriksaan tipe TypeScript (`tsc --noEmit`) |
| `npm run build` | Membuat bundle produksi siap deploy di folder `dist/` |
| `npm run preview` | Menjalankan pratinjau hasil build produksi |

---

## Deployment Cepat ke Vercel

Proyek ini sudah dilengkapi `vercel.json` (SPA rewrite & header keamanan HTTP).
1. Push repositori proyek ke GitHub.
2. Impor proyek di [Vercel](https://vercel.com).
3. Pada menu **Environment Variables** di Vercel, tambahkan:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Klik **Deploy**.
5. Setelah mendapatkan URL domain Vercel (misal `https://cleanhome-anda.vercel.app`), tambahkan URL tersebut ke:
   - Supabase -> **Authentication** -> **URL Configuration** (**Site URL** & **Redirect URLs**: `https://cleanhome-anda.vercel.app/**`)
   - Google Cloud Console -> OAuth Client -> **Authorized JavaScript origins** (`https://cleanhome-anda.vercel.app`)
