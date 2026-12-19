-- ============================================================================
-- CleanHome All-in-One Supabase Setup Script (Idempotent & Auto-Upgrading)
-- Cukup salin dan jalankan SEKALI di Supabase Dashboard -> SQL Editor -> Run
--
-- Aman dijalankan baik pada database baru maupun database yang sebelumnya
-- pernah menjalankan migrasi versi lama.
--
-- Mencakup:
-- 1. Tabel lengkap (profiles, services, bookings, booking_items, payments,
--    booking_status_history, business_settings, admin_credentials,
--    admin_sessions, admin_logs) + auto-upgrade kolom versi lama
-- 2. Katalog layanan awal (6 layanan dalam Rupiah)
-- 3. Akun Admin default (username: admin | password: admin, terenkripsi bcrypt)
-- 4. Keamanan RLS + RPC terparameterisasi dengan search_path public, extensions
-- 5. Storage bucket payment-proofs, Realtime, & reload schema cache otomatis
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. PROFILES (Pelanggan)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Pelanggan CleanHome',
  username TEXT UNIQUE,
  phone TEXT,
  address TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer';

-- 2. SERVICES (Katalog Layanan)
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 120 CHECK (duration_minutes >= 30),
  category TEXT NOT NULL DEFAULT 'residential',
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.services ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 120;
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'residential';
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. BOOKINGS (Pesanan Pelanggan)
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name_snapshot TEXT NOT NULL,
  customer_phone_snapshot TEXT NOT NULL,
  address TEXT NOT NULL,
  province TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  booking_date DATE NOT NULL,
  booking_time TEXT NOT NULL,
  duration_total_minutes INTEGER NOT NULL DEFAULT 120,
  notes TEXT,
  admin_notes TEXT,
  rejection_reason TEXT,
  total_price NUMERIC(12, 2) NOT NULL CHECK (total_price >= 0),
  booking_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (booking_status IN ('PENDING', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED')),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-upgrade tabel bookings jika sebelumnya memakai schema migrasi lama
DO $$
DECLARE
  v_con RECORD;
BEGIN
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booking_code TEXT;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS customer_id UUID;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS customer_name_snapshot TEXT NOT NULL DEFAULT 'Pelanggan';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS customer_phone_snapshot TEXT NOT NULL DEFAULT '-';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS province TEXT NOT NULL DEFAULT '';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT '';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT '';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booking_date DATE;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booking_time TEXT;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS duration_total_minutes INTEGER NOT NULL DEFAULT 120;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS notes TEXT;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS admin_notes TEXT;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS total_price NUMERIC(12, 2) NOT NULL DEFAULT 0;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booking_status TEXT NOT NULL DEFAULT 'PENDING';
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS approved_by TEXT;
  ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

  -- Longgarkan kolom lama agar insert multi-layanan baru tidak terhambat NOT NULL lama
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'user_id') THEN
    ALTER TABLE public.bookings ALTER COLUMN user_id DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'service_id') THEN
    ALTER TABLE public.bookings ALTER COLUMN service_id DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'scheduled_at') THEN
    ALTER TABLE public.bookings ALTER COLUMN scheduled_at DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'service_address') THEN
    ALTER TABLE public.bookings ALTER COLUMN service_address DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'price_snapshot') THEN
    ALTER TABLE public.bookings ALTER COLUMN price_snapshot DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'status') THEN
    ALTER TABLE public.bookings ALTER COLUMN status DROP NOT NULL;
  END IF;

  -- Pastikan booking_time bertipe TEXT (bukan TIME)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookings'
      AND column_name = 'booking_time' AND data_type <> 'text'
  ) THEN
    ALTER TABLE public.bookings
      ALTER COLUMN booking_time TYPE TEXT USING left(booking_time::TEXT, 5);
  END IF;

  -- Pastikan approved_by bertipe TEXT dan bebas dari FK lama ke auth.users
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookings'
      AND column_name = 'approved_by' AND data_type <> 'text'
  ) THEN
    FOR v_con IN
      SELECT tc.constraint_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.table_schema = 'public' AND tc.table_name = 'bookings'
        AND kcu.column_name = 'approved_by' AND tc.constraint_type = 'FOREIGN KEY'
    LOOP
      EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS %I', v_con.constraint_name);
    END LOOP;
    ALTER TABLE public.bookings ALTER COLUMN approved_by TYPE TEXT USING approved_by::TEXT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_booking_code_unique
  ON public.bookings (booking_code) WHERE booking_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON public.bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status_date ON public.bookings(booking_status, booking_date);

-- 4. BOOKING ITEMS (Multi-Layanan + Price Snapshot)
CREATE TABLE IF NOT EXISTS public.booking_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  service_name_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 20),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_items_booking_id ON public.booking_items(booking_id);

-- 5. PAYMENTS (Pembayaran Manual & Verifikasi)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'BANK_TRANSFER'
    CHECK (payment_method IN ('BANK_TRANSFER', 'CASH')),
  proof_url TEXT,
  payment_status TEXT NOT NULL DEFAULT 'UNPAID'
    CHECK (payment_status IN ('UNPAID', 'WAITING_VERIFICATION', 'PAID', 'REJECTED', 'REFUNDED')),
  rejection_reason TEXT,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payments'
      AND column_name = 'verified_by' AND data_type <> 'text'
  ) THEN
    FOR v_con IN
      SELECT tc.constraint_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.table_schema = 'public' AND tc.table_name = 'payments'
        AND kcu.column_name = 'verified_by' AND tc.constraint_type = 'FOREIGN KEY'
    LOOP
      EXECUTE format('ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS %I', v_con.constraint_name);
    END LOOP;
    ALTER TABLE public.payments ALTER COLUMN verified_by TYPE TEXT USING verified_by::TEXT;
  END IF;
END $$;

-- 6. BOOKING STATUS HISTORY
CREATE TABLE IF NOT EXISTS public.booking_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  changed_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'booking_status_history'
      AND column_name = 'changed_by' AND data_type <> 'text'
  ) THEN
    FOR v_con IN
      SELECT tc.constraint_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.table_schema = 'public' AND tc.table_name = 'booking_status_history'
        AND kcu.column_name = 'changed_by' AND tc.constraint_type = 'FOREIGN KEY'
    LOOP
      EXECUTE format('ALTER TABLE public.booking_status_history DROP CONSTRAINT IF EXISTS %I', v_con.constraint_name);
    END LOOP;
    ALTER TABLE public.booking_status_history ALTER COLUMN changed_by TYPE TEXT USING changed_by::TEXT;
  END IF;
END $$;

-- 7. BUSINESS SETTINGS
CREATE TABLE IF NOT EXISTS public.business_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payment_policy TEXT NOT NULL DEFAULT 'FLEXIBLE'
    CHECK (payment_policy IN ('FLEXIBLE', 'BEFORE_APPROVAL', 'AFTER_APPROVAL')),
  allow_bank_transfer BOOLEAN NOT NULL DEFAULT TRUE,
  allow_cash BOOLEAN NOT NULL DEFAULT TRUE,
  bank_name TEXT NOT NULL DEFAULT '[NAMA BANK RESMI BELUM DIATUR]',
  bank_account_number TEXT NOT NULL DEFAULT '[NOMOR REKENING RESMI BELUM DIATUR]',
  bank_account_holder TEXT NOT NULL DEFAULT '[ATAS NAMA REKENING BELUM DIATUR]',
  payment_instructions TEXT NOT NULL DEFAULT 'Lakukan transfer sesuai total tagihan pada rincian pesanan, lalu unggah bukti transfer melalui halaman Pesanan Saya agar Admin dapat memverifikasi pembayaran Anda.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.business_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 8. ADMIN CREDENTIALS & SESSIONS (Tertutup penuh dari akses client langsung)
CREATE TABLE IF NOT EXISTS public.admin_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT 'Pengelola CleanHome',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES public.admin_credentials(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id TEXT,
  action TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'admin_logs'
      AND column_name = 'admin_id' AND data_type <> 'text'
  ) THEN
    FOR v_con IN
      SELECT tc.constraint_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.table_schema = 'public' AND tc.table_name = 'admin_logs'
        AND kcu.column_name = 'admin_id' AND tc.constraint_type = 'FOREIGN KEY'
    LOOP
      EXECUTE format('ALTER TABLE public.admin_logs DROP CONSTRAINT IF EXISTS %I', v_con.constraint_name);
    END LOOP;
    ALTER TABLE public.admin_logs ALTER COLUMN admin_id TYPE TEXT USING admin_id::TEXT;
  END IF;
END $$;

-- Seed 1 akun Admin default (username: admin, password: admin) jika belum ada
DO $$
BEGIN
  SET LOCAL search_path = public, extensions;
  INSERT INTO public.admin_credentials (username, password_hash, full_name)
  SELECT 'admin', crypt('admin', gen_salt('bf')), 'Pengelola CleanHome'
  WHERE NOT EXISTS (SELECT 1 FROM public.admin_credentials);
END $$;

-- Cabut akses langsung ke tabel sensitif Admin dari anon & authenticated
REVOKE ALL ON public.admin_credentials FROM anon, authenticated;
REVOKE ALL ON public.admin_sessions FROM anon, authenticated;
REVOKE ALL ON public.admin_logs FROM anon, authenticated;

-- 9. TRIGGER AUTO-PROFILE UNTUK PELANGGAN BARU (Email & Google OAuth)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, avatar_url, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'phone',
    NEW.raw_user_meta_data->>'avatar_url',
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Cegah pelanggan mengubah role mereka sendiri
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.role := OLD.role;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_role_escalation();

-- 10. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: pelanggan hanya membaca & mengubah profil sendiri
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Services: publik bisa membaca layanan aktif
DROP POLICY IF EXISTS "services_select_active" ON public.services;
CREATE POLICY "services_select_active" ON public.services
  FOR SELECT USING (is_active = TRUE);

-- Business settings: publik bisa membaca instruksi pembayaran
DROP POLICY IF EXISTS "settings_select_public" ON public.business_settings;
CREATE POLICY "settings_select_public" ON public.business_settings
  FOR SELECT USING (TRUE);

-- Bookings: pelanggan hanya melihat & membatalkan pesanan milik sendiri
DROP POLICY IF EXISTS "bookings_select_own" ON public.bookings;
CREATE POLICY "bookings_select_own" ON public.bookings
  FOR SELECT USING (auth.uid() = customer_id);

DROP POLICY IF EXISTS "bookings_cancel_own_pending" ON public.bookings;
CREATE POLICY "bookings_cancel_own_pending" ON public.bookings
  FOR UPDATE USING (auth.uid() = customer_id AND booking_status = 'PENDING')
  WITH CHECK (auth.uid() = customer_id AND booking_status = 'CANCELLED');

-- Booking Items, Payments, History: pelanggan hanya membaca milik sendiri
DROP POLICY IF EXISTS "booking_items_select_own" ON public.booking_items;
CREATE POLICY "booking_items_select_own" ON public.booking_items
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid())
  );

DROP POLICY IF EXISTS "payments_select_own" ON public.payments;
CREATE POLICY "payments_select_own" ON public.payments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid())
  );

DROP POLICY IF EXISTS "history_select_own" ON public.booking_status_history;
CREATE POLICY "history_select_own" ON public.booking_status_history
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = auth.uid())
  );

-- 11. HELPER VERIFIKASI TOKEN SESI ADMIN (Internal SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public._verify_admin_token(p_token TEXT)
RETURNS public.admin_credentials
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash TEXT;
  v_admin public.admin_credentials;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
    RAISE EXCEPTION 'Sesi Admin tidak valid atau telah berakhir.';
  END IF;

  v_hash := encode(digest(p_token, 'sha256'), 'hex');

  SELECT ac.* INTO v_admin
  FROM public.admin_sessions s
  JOIN public.admin_credentials ac ON ac.id = s.admin_id
  WHERE s.token_hash = v_hash
    AND s.expires_at > NOW()
  LIMIT 1;

  IF v_admin.id IS NULL THEN
    RAISE EXCEPTION 'Sesi Admin tidak valid atau telah kedaluwarsa.';
  END IF;

  RETURN v_admin;
END;
$$;

REVOKE ALL ON FUNCTION public._verify_admin_token(TEXT) FROM PUBLIC, anon, authenticated;

-- 12. RPC AUTH ADMIN (Tanpa Edge Functions!)
CREATE OR REPLACE FUNCTION public.admin_login(p_username TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_token TEXT;
  v_hash TEXT;
BEGIN
  SELECT * INTO v_admin
  FROM public.admin_credentials
  WHERE lower(username) = lower(trim(p_username))
  LIMIT 1;

  IF v_admin.id IS NULL OR crypt(p_password, v_admin.password_hash) <> v_admin.password_hash THEN
    RAISE EXCEPTION 'Username atau kata sandi Admin salah.';
  END IF;

  -- Bersihkan sesi kadaluwarsa
  DELETE FROM public.admin_sessions WHERE expires_at <= NOW();

  v_token := encode(gen_random_bytes(32), 'hex');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.admin_sessions (admin_id, token_hash, expires_at)
  VALUES (v_admin.id, v_hash, NOW() + INTERVAL '7 days');

  INSERT INTO public.admin_logs (admin_id, action, description)
  VALUES (v_admin.id::TEXT, 'ADMIN_LOGIN', 'Admin masuk ke dashboard operasional.');

  RETURN jsonb_build_object(
    'token', v_token,
    'admin', jsonb_build_object(
      'id', v_admin.id,
      'username', v_admin.username,
      'full_name', v_admin.full_name,
      'updated_at', v_admin.updated_at
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_validate_session(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
BEGIN
  v_admin := public._verify_admin_token(p_token);
  RETURN jsonb_build_object(
    'id', v_admin.id,
    'username', v_admin.username,
    'full_name', v_admin.full_name,
    'updated_at', v_admin.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_logout(p_token TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF p_token IS NOT NULL AND length(trim(p_token)) > 0 THEN
    DELETE FROM public.admin_sessions
    WHERE token_hash = encode(digest(p_token, 'sha256'), 'hex');
  END IF;
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_credentials(
  p_token TEXT,
  p_current_password TEXT,
  p_new_username TEXT DEFAULT NULL,
  p_new_password TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_clean_username TEXT;
BEGIN
  v_admin := public._verify_admin_token(p_token);

  IF crypt(p_current_password, v_admin.password_hash) <> v_admin.password_hash THEN
    RAISE EXCEPTION 'Kata sandi saat ini tidak sesuai.';
  END IF;

  IF p_new_username IS NOT NULL AND length(trim(p_new_username)) > 0 THEN
    v_clean_username := lower(trim(p_new_username));
    IF v_clean_username !~ '^[a-z0-9._-]{3,32}$' THEN
      RAISE EXCEPTION 'Username harus 3 sampai 32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).';
    END IF;

    UPDATE public.admin_credentials
    SET username = v_clean_username, updated_at = NOW()
    WHERE id = v_admin.id;

    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (v_admin.id::TEXT, 'ADMIN_USERNAME_UPDATED', 'Memperbarui username Admin menjadi ' || v_clean_username);
  END IF;

  IF p_new_password IS NOT NULL AND length(p_new_password) > 0 THEN
    IF length(p_new_password) < 6 THEN
      RAISE EXCEPTION 'Kata sandi baru minimal 6 karakter.';
    END IF;

    UPDATE public.admin_credentials
    SET password_hash = crypt(p_new_password, gen_salt('bf')), updated_at = NOW()
    WHERE id = v_admin.id;

    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (v_admin.id::TEXT, 'ADMIN_PASSWORD_UPDATED', 'Memperbarui kata sandi akun Admin.');
  END IF;

  SELECT * INTO v_admin FROM public.admin_credentials WHERE id = v_admin.id;

  RETURN jsonb_build_object(
    'id', v_admin.id,
    'username', v_admin.username,
    'full_name', v_admin.full_name,
    'updated_at', v_admin.updated_at
  );
END;
$$;

-- 13. HELPER ANTI-BENTROK JADWAL & RPC PELANGGAN
CREATE OR REPLACE FUNCTION public.has_schedule_conflict(
  p_booking_date DATE,
  p_booking_time TEXT,
  p_duration_minutes INTEGER,
  p_exclude_booking_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_new_start INTEGER;
  v_new_end INTEGER;
BEGIN
  v_new_start := split_part(p_booking_time::TEXT, ':', 1)::INTEGER * 60 + split_part(p_booking_time::TEXT, ':', 2)::INTEGER;
  v_new_end := v_new_start + GREATEST(COALESCE(p_duration_minutes, 120), 30);

  RETURN EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.booking_date = p_booking_date
      AND b.booking_status IN ('APPROVED', 'IN_PROGRESS')
      AND (p_exclude_booking_id IS NULL OR b.id <> p_exclude_booking_id)
      AND b.booking_time IS NOT NULL
      AND (
        (split_part(b.booking_time::TEXT, ':', 1)::INTEGER * 60 + split_part(b.booking_time::TEXT, ':', 2)::INTEGER) < v_new_end
        AND
        (split_part(b.booking_time::TEXT, ':', 1)::INTEGER * 60 + split_part(b.booking_time::TEXT, ':', 2)::INTEGER + GREATEST(COALESCE(b.duration_total_minutes, 120), 30)) > v_new_start
      )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_customer_booking(
  p_items JSONB,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_address TEXT,
  p_province TEXT,
  p_city TEXT,
  p_district TEXT,
  p_postal_code TEXT,
  p_booking_date DATE,
  p_booking_time TEXT,
  p_notes TEXT DEFAULT NULL,
  p_latitude DOUBLE PRECISION DEFAULT NULL,
  p_longitude DOUBLE PRECISION DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'BANK_TRANSFER'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_item JSONB;
  v_srv public.services;
  v_qty INTEGER;
  v_total_price NUMERIC(12, 2) := 0;
  v_total_duration INTEGER := 0;
  v_booking_id UUID;
  v_code TEXT;
  v_today_wib DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::DATE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: Anda harus login terlebih dahulu.';
  END IF;

  IF p_booking_date < v_today_wib THEN
    RAISE EXCEPTION 'Jadwal reservasi tidak boleh berada di waktu lampau.';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu layanan kebersihan.';
  END IF;

  -- Hitung total harga & durasi dari tabel services (anti manipulasi harga)
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT * INTO v_srv
    FROM public.services
    WHERE id = (v_item->>'service_id')::UUID AND is_active = TRUE;

    IF v_srv.id IS NULL THEN
      RAISE EXCEPTION 'Salah satu layanan yang dipilih tidak ditemukan atau sedang nonaktif.';
    END IF;

    v_qty := GREATEST(1, LEAST(20, COALESCE((v_item->>'quantity')::INTEGER, 1)));
    v_total_price := v_total_price + (v_srv.price * v_qty);
    v_total_duration := v_total_duration + (v_srv.duration_minutes * v_qty);
  END LOOP;

  IF public.has_schedule_conflict(p_booking_date, p_booking_time, v_total_duration, NULL) THEN
    RAISE EXCEPTION 'Jadwal yang dipilih bentrok dengan kunjungan operasional lain. Silakan pilih jam atau tanggal lain.';
  END IF;

  v_code := 'CH-' || to_char(p_booking_date, 'YYYYMMDD') || '-' || upper(substring(encode(gen_random_bytes(3), 'hex') from 1 for 5));

  INSERT INTO public.bookings (
    booking_code, customer_id, customer_name_snapshot, customer_phone_snapshot,
    address, province, city, district, postal_code, latitude, longitude,
    booking_date, booking_time, duration_total_minutes, notes, total_price, booking_status
  ) VALUES (
    v_code, v_uid, trim(p_customer_name), trim(p_customer_phone),
    trim(p_address), trim(p_province), trim(p_city), trim(p_district), trim(p_postal_code),
    p_latitude, p_longitude, p_booking_date, left(trim(p_booking_time), 5), v_total_duration,
    NULLIF(trim(COALESCE(p_notes, '')), ''), v_total_price, 'PENDING'
  ) RETURNING id INTO v_booking_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT * INTO v_srv FROM public.services WHERE id = (v_item->>'service_id')::UUID;
    v_qty := GREATEST(1, LEAST(20, COALESCE((v_item->>'quantity')::INTEGER, 1)));
    INSERT INTO public.booking_items (booking_id, service_id, service_name_snapshot, quantity, unit_price, subtotal)
    VALUES (v_booking_id, v_srv.id, v_srv.name, v_qty, v_srv.price, v_srv.price * v_qty);
  END LOOP;

  INSERT INTO public.payments (booking_id, amount, payment_method, payment_status)
  VALUES (v_booking_id, v_total_price, CASE WHEN p_payment_method = 'CASH' THEN 'CASH' ELSE 'BANK_TRANSFER' END, 'UNPAID');

  INSERT INTO public.booking_status_history (booking_id, old_status, new_status, changed_by, notes)
  VALUES (v_booking_id, NULL, 'PENDING', v_uid::TEXT, 'Pesanan berhasil dibuat oleh pelanggan.');

  -- Kembalikan rincian pesanan lengkap secara atomik agar langsung tampil di UI tanpa query tambahan
  RETURN (
    SELECT to_jsonb(b.*) || jsonb_build_object(
      'booking_items', COALESCE((SELECT jsonb_agg(to_jsonb(bi.*)) FROM public.booking_items bi WHERE bi.booking_id = b.id), '[]'::jsonb),
      'payments', (SELECT to_jsonb(p.*) FROM public.payments p WHERE p.booking_id = b.id LIMIT 1),
      'booking_status_history', COALESCE((SELECT jsonb_agg(to_jsonb(h.*) ORDER BY h.created_at ASC) FROM public.booking_status_history h WHERE h.booking_id = b.id), '[]'::jsonb)
    )
    FROM public.bookings b
    WHERE b.id = v_booking_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_submit_payment_proof(
  p_booking_id UUID,
  p_payment_method TEXT,
  p_proof_url TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_bk public.bookings;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  SELECT * INTO v_bk FROM public.bookings WHERE id = p_booking_id AND customer_id = v_uid;
  IF v_bk.id IS NULL THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan.';
  END IF;

  UPDATE public.payments
  SET
    payment_method = CASE WHEN p_payment_method = 'CASH' THEN 'CASH' ELSE 'BANK_TRANSFER' END,
    proof_url = COALESCE(p_proof_url, proof_url),
    payment_status = 'WAITING_VERIFICATION',
    rejection_reason = NULL,
    updated_at = NOW()
  WHERE booking_id = p_booking_id;

  RETURN TRUE;
END;
$$;

-- 14. RPC OPERASIONAL ADMIN (Dilindungi token sesi Admin)
CREATE OR REPLACE FUNCTION public.admin_fetch_all_bookings(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._verify_admin_token(p_token);
  RETURN COALESCE((
    SELECT jsonb_agg(
      to_jsonb(b.*) || jsonb_build_object(
        'booking_items', COALESCE((SELECT jsonb_agg(to_jsonb(bi.*)) FROM public.booking_items bi WHERE bi.booking_id = b.id), '[]'::jsonb),
        'payments', (SELECT to_jsonb(p.*) FROM public.payments p WHERE p.booking_id = b.id LIMIT 1),
        'booking_status_history', COALESCE((SELECT jsonb_agg(to_jsonb(h.*) ORDER BY h.created_at ASC) FROM public.booking_status_history h WHERE h.booking_id = b.id), '[]'::jsonb)
      )
      ORDER BY b.created_at DESC
    )
    FROM public.bookings b
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_fetch_customers(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._verify_admin_token(p_token);
  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(p.*) ORDER BY p.created_at DESC)
    FROM public.profiles p
    WHERE p.role = 'customer'
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_fetch_services(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._verify_admin_token(p_token);
  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(s.*) ORDER BY s.price ASC)
    FROM public.services s
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_fetch_logs(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._verify_admin_token(p_token);
  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(l.*))
    FROM (SELECT * FROM public.admin_logs ORDER BY created_at DESC LIMIT 100) l
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_save_service(
  p_token TEXT,
  p_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_price NUMERIC DEFAULT NULL,
  p_duration_minutes INTEGER DEFAULT NULL,
  p_category TEXT DEFAULT NULL,
  p_image_url TEXT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_row public.services;
BEGIN
  v_admin := public._verify_admin_token(p_token);

  IF p_id IS NULL THEN
    INSERT INTO public.services (name, slug, description, price, duration_minutes, category, image_url, is_active)
    VALUES (trim(p_name), trim(p_slug), trim(p_description), p_price, p_duration_minutes, p_category, NULLIF(trim(COALESCE(p_image_url, '')), ''), COALESCE(p_is_active, TRUE))
    RETURNING * INTO v_row;

    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (v_admin.id::TEXT, 'SERVICE_CREATED', 'Menambahkan layanan baru "' || v_row.name || '".');
  ELSE
    UPDATE public.services
    SET
      name = COALESCE(NULLIF(trim(p_name), ''), name),
      description = COALESCE(NULLIF(trim(p_description), ''), description),
      price = COALESCE(p_price, price),
      duration_minutes = COALESCE(p_duration_minutes, duration_minutes),
      category = COALESCE(NULLIF(trim(p_category), ''), category),
      image_url = CASE WHEN p_image_url IS NOT NULL THEN NULLIF(trim(p_image_url), '') ELSE image_url END,
      is_active = COALESCE(p_is_active, is_active),
      updated_at = NOW()
    WHERE id = p_id
    RETURNING * INTO v_row;

    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (v_admin.id::TEXT, 'SERVICE_UPDATED', 'Memperbarui layanan "' || v_row.name || '".');
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_or_deactivate_service(p_token TEXT, p_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_name TEXT;
  v_used BOOLEAN;
BEGIN
  v_admin := public._verify_admin_token(p_token);
  SELECT name INTO v_name FROM public.services WHERE id = p_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Layanan tidak ditemukan.';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.booking_items WHERE service_id = p_id) INTO v_used;
  IF v_used THEN
    UPDATE public.services SET is_active = FALSE, updated_at = NOW() WHERE id = p_id;
    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (v_admin.id::TEXT, 'SERVICE_DEACTIVATED', 'Menonaktifkan layanan "' || v_name || '" karena tercatat pada pesanan lama.');
    RETURN 'deactivated';
  ELSE
    DELETE FROM public.services WHERE id = p_id;
    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (v_admin.id::TEXT, 'SERVICE_DELETED', 'Menghapus layanan "' || v_name || '".');
    RETURN 'deleted';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_booking_status_rpc(
  p_token TEXT,
  p_booking_id UUID,
  p_new_status TEXT,
  p_notes TEXT DEFAULT NULL,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_bk public.bookings;
BEGIN
  v_admin := public._verify_admin_token(p_token);
  SELECT * INTO v_bk FROM public.bookings WHERE id = p_booking_id;
  IF v_bk.id IS NULL THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan.';
  END IF;

  IF p_new_status = 'REJECTED' AND (p_rejection_reason IS NULL OR length(trim(p_rejection_reason)) < 5) THEN
    RAISE EXCEPTION 'Alasan penolakan wajib diisi minimal 5 karakter.';
  END IF;

  IF p_new_status = 'APPROVED' THEN
    IF public.has_schedule_conflict(v_bk.booking_date, v_bk.booking_time, v_bk.duration_total_minutes, v_bk.id) THEN
      RAISE EXCEPTION 'Tidak dapat menyetujui: jadwal bentrok dengan pesanan lain yang sudah disetujui.';
    END IF;
  END IF;

  UPDATE public.bookings
  SET
    booking_status = p_new_status,
    admin_notes = COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), admin_notes),
    rejection_reason = CASE WHEN p_new_status = 'REJECTED' THEN trim(p_rejection_reason) ELSE rejection_reason END,
    approved_by = CASE WHEN p_new_status = 'APPROVED' THEN v_admin.username ELSE approved_by END,
    approved_at = CASE WHEN p_new_status = 'APPROVED' THEN NOW() ELSE approved_at END,
    updated_at = NOW()
  WHERE id = p_booking_id;

  INSERT INTO public.booking_status_history (booking_id, old_status, new_status, changed_by, notes)
  VALUES (p_booking_id, v_bk.booking_status, p_new_status, v_admin.username, COALESCE(NULLIF(trim(COALESCE(p_rejection_reason, '')), ''), NULLIF(trim(COALESCE(p_notes, '')), ''), 'Status diubah menjadi ' || p_new_status));

  INSERT INTO public.admin_logs (admin_id, action, description)
  VALUES (v_admin.id::TEXT, 'BOOKING_' || p_new_status, 'Mengubah status pesanan ' || v_bk.booking_code || ' menjadi ' || p_new_status);

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_verify_payment_rpc(
  p_token TEXT,
  p_payment_id UUID,
  p_new_status TEXT,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_pay public.payments;
  v_code TEXT;
BEGIN
  v_admin := public._verify_admin_token(p_token);
  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id;
  IF v_pay.id IS NULL THEN
    RAISE EXCEPTION 'Data pembayaran tidak ditemukan.';
  END IF;

  IF p_new_status = 'REJECTED' AND (p_rejection_reason IS NULL OR length(trim(p_rejection_reason)) < 5) THEN
    RAISE EXCEPTION 'Alasan penolakan pembayaran wajib diisi minimal 5 karakter.';
  END IF;

  UPDATE public.payments
  SET
    payment_status = p_new_status,
    rejection_reason = CASE WHEN p_new_status = 'REJECTED' THEN trim(p_rejection_reason) ELSE NULL END,
    verified_by = v_admin.username,
    verified_at = NOW(),
    updated_at = NOW()
  WHERE id = p_payment_id;

  SELECT booking_code INTO v_code FROM public.bookings WHERE id = v_pay.booking_id;
  INSERT INTO public.admin_logs (admin_id, action, description)
  VALUES (v_admin.id::TEXT, 'PAYMENT_' || p_new_status, 'Memverifikasi pembayaran pesanan ' || COALESCE(v_code, '-') || ' menjadi ' || p_new_status);

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_settings_rpc(
  p_token TEXT,
  p_payment_policy TEXT,
  p_allow_bank_transfer BOOLEAN,
  p_allow_cash BOOLEAN,
  p_bank_name TEXT,
  p_bank_account_number TEXT,
  p_bank_account_holder TEXT,
  p_payment_instructions TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_credentials;
  v_row public.business_settings;
BEGIN
  v_admin := public._verify_admin_token(p_token);

  UPDATE public.business_settings
  SET
    payment_policy = p_payment_policy,
    allow_bank_transfer = p_allow_bank_transfer,
    allow_cash = p_allow_cash,
    bank_name = trim(p_bank_name),
    bank_account_number = trim(p_bank_account_number),
    bank_account_holder = trim(p_bank_account_holder),
    payment_instructions = trim(p_payment_instructions),
    updated_at = NOW()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.admin_logs (admin_id, action, description)
  VALUES (v_admin.id::TEXT, 'SETTINGS_UPDATED', 'Memperbarui kebijakan dan instruksi pembayaran.');

  RETURN to_jsonb(v_row);
END;
$$;

-- Pastikan izin eksekusi RPC diberikan secara eksplisit ke anon & authenticated
GRANT EXECUTE ON FUNCTION public.admin_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_validate_session(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_credentials(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_fetch_all_bookings(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_fetch_customers(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_fetch_services(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_fetch_logs(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_service(TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_or_deactivate_service(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_status_rpc(TEXT, UUID, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_payment_rpc(TEXT, UUID, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_settings_rpc(TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_schedule_conflict(DATE, TEXT, INTEGER, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.customer_submit_payment_proof(UUID, TEXT, TEXT) TO authenticated;

-- 15. STORAGE BUCKET UNTUK BUKTI PEMBAYARAN
INSERT INTO storage.buckets (id, name, public)
VALUES ('payment-proofs', 'payment-proofs', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "payment_proofs_auth_upload" ON storage.objects;
CREATE POLICY "payment_proofs_auth_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

DROP POLICY IF EXISTS "payment_proofs_read_by_path" ON storage.objects;
CREATE POLICY "payment_proofs_read_by_path" ON storage.objects
  FOR SELECT USING (bucket_id = 'payment-proofs');

-- 16. SEED KATALOG LAYANAN AWAL (6 LAYANAN RUPIAH)
INSERT INTO public.services (id, name, slug, description, price, duration_minutes, category, image_url, is_active)
VALUES
  ('c1e48342-990a-40a2-9fa9-6f10d65b7901', 'Pembersihan Rumah Standar', 'general-home-cleaning', 'Pembersihan menyeluruh seluruh ruangan: menyapu, mengepel lantai, pembersihan debu perabot, sanitasi permukaan sering disentuh, dan pembuangan sampah. Tarif standar Rp 75.000 per jam.', 150000, 120, 'residential', '/assets/aistudio/Pembersihan_Rumah_Standar_b062651e.jpg', TRUE),
  ('c1e48342-990a-40a2-9fa9-6f10d65b7902', 'Pembersihan Dapur Intensif', 'deep-kitchen-cleaning', 'Pembersihan kerak minyak kompor, saringan exhaust hood, dinding keramik backsplash, sterilisasi bak cuci piring, dan lap kabinet luar. Tarif Rp 85.000 per jam.', 170000, 120, 'specialized', '/assets/aistudio/Pembersihan_Dapur_Intensif_e446e6a3.jpg', TRUE),
  ('c1e48342-990a-40a2-9fa9-6f10d65b7903', 'Sanitasi & Kerak Kamar Mandi', 'bathroom-sanitization', 'Pembersihan nat lantai dan dinding keramik, pengikisan kerak air dan sabun pada kaca shower, disinfeksi kloset standar higienis, serta pemolesan cermin dan keran. Tarif Rp 90.000 per jam.', 180000, 120, 'specialized', '/assets/aistudio/Sanitasi___Kerak_Kamar_Mand_eab80223.jpg', TRUE),
  ('c1e48342-990a-40a2-9fa9-6f10d65b7904', 'Kamar Tidur & Pergantian Sprei', 'bedroom-linen-refresh', 'Vakum kasur untuk pengurangan tungau debu, perapian dan pergantian sprei bersih, pembersihan kolong ranjang, lap lemari pakaian, dan penyegaran udara kamar. Tarif Rp 65.000 per jam.', 130000, 120, 'residential', '/assets/aistudio/Kamar_Tidur___Pergantian_Sprei_7f1894f7.jpg', TRUE),
  ('c1e48342-990a-40a2-9fa9-6f10d65b7905', 'Ruang Keluarga & Perawatan Sofa', 'living-room-carpet-care', 'Pembersihan serat sofa kain dan karpet menggunakan vakum berkekuatan tinggi, pengelapan kabinet TV dan rak buku, pembersihan sudut plin lantai, dan aromaterapi alami. Tarif Rp 80.000 per jam.', 160000, 120, 'residential', '/assets/aistudio/Ruang_Keluarga___Perawatan_Sofa_599341be.jpg', TRUE),
  ('c1e48342-990a-40a2-9fa9-6f10d65b7906', 'Deep Cleaning Menyeluruh (Paket Borongan)', 'full-move-in-deep-cleaning', 'Pembersihan total pasca renovasi atau persiapan pindah hunian. Mencakup detail rel jendela, ventilasi, bagian dalam lemari kosong, noda cat atau semen halus, dan disinfeksi total. Mulai Rp 25.000 per m2 atau paket borongan hunian.', 1250000, 240, 'deep-cleaning', '/assets/aistudio/Deep_Cleaning_Menyeluruh_6f358856.jpg', TRUE)
ON CONFLICT (slug) DO NOTHING;

-- 17. REALTIME PUBLICATION & RELOAD POSTGREST SCHEMA CACHE
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'bookings') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'payments') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'services') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.services;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'business_settings') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.business_settings;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
