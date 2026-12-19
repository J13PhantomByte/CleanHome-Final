-- ============================================================================
-- Migration: 20261120000001_cleanhome_complete_platform.sql
-- Description: Complete CleanHome Platform Schema (Customer + Admin + Manual
--              Payments + Location/Schedule Conflict + Realtime + Strict RLS
--              + Google Auth Registration Permit Table + Private Storage)
-- Idempotent: Safe to re-run without breaking existing data.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLE: profiles (Upgrade existing table with role & username)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2 AND char_length(full_name) <= 100),
    username TEXT,
    phone TEXT CHECK (phone IS NULL OR char_length(phone) <= 30),
    address TEXT CHECK (address IS NULL OR char_length(address) <= 255),
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'username'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN username TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN role TEXT NOT NULL DEFAULT 'customer';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'avatar_url'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN avatar_url TEXT;
    END IF;
END $$;

-- Enforce role check constraint
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('customer', 'admin'));

-- Unique case-insensitive username when provided
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_unique
    ON public.profiles (lower(username))
    WHERE username IS NOT NULL;

-- Enforce SINGLE primary admin constraint at database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_single_admin
    ON public.profiles ((role))
    WHERE role = 'admin';

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- Trusted server-side helper: Check if current authenticated user is Admin
-- Reads strictly from public.profiles (never trusts client-editable user_metadata)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- Trigger: Strictly block role escalation from non-service_role callers
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.role IS DISTINCT FROM 'customer' AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
            RAISE EXCEPTION 'Role assignment is restricted to server administration.';
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.role IS DISTINCT FROM OLD.role AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
            RAISE EXCEPTION 'Unauthorized role modification attempt blocked.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
    BEFORE INSERT OR UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_role_escalation();

-- ----------------------------------------------------------------------------
-- 2. TABLE: services
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(trim(name)) >= 3 AND char_length(name) <= 120),
    slug TEXT NOT NULL UNIQUE CHECK (char_length(slug) <= 140),
    description TEXT NOT NULL CHECK (char_length(description) <= 1500),
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    duration_minutes INTEGER NOT NULL DEFAULT 120 CHECK (duration_minutes > 0 AND duration_minutes <= 1440),
    image_url TEXT,
    category TEXT NOT NULL DEFAULT 'residential' CHECK (char_length(category) <= 50),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_services_is_active ON public.services(is_active);
CREATE INDEX IF NOT EXISTS idx_services_category ON public.services(category);

-- ----------------------------------------------------------------------------
-- 3. TABLE: bookings (Upgraded with multi-service, full address, GPS, approval)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_code TEXT UNIQUE,
    customer_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    service_id UUID REFERENCES public.services(id) ON DELETE RESTRICT,
    customer_name_snapshot TEXT,
    customer_phone_snapshot TEXT,
    address TEXT,
    province TEXT,
    city TEXT,
    district TEXT,
    postal_code TEXT,
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    booking_date DATE,
    booking_time TIME,
    duration_total_minutes INTEGER NOT NULL DEFAULT 120 CHECK (duration_total_minutes > 0),
    scheduled_at TIMESTAMPTZ,
    service_address TEXT,
    notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 1000),
    admin_notes TEXT CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 1000),
    rejection_reason TEXT CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500),
    total_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_price >= 0),
    price_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price_snapshot >= 0),
    booking_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
        booking_status IN ('PENDING', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED')
    ),
    approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Upgrade legacy bookings table columns idempotently if created by Migration 1
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='booking_code') THEN
        ALTER TABLE public.bookings ADD COLUMN booking_code TEXT UNIQUE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='customer_id') THEN
        ALTER TABLE public.bookings ADD COLUMN customer_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
        UPDATE public.bookings SET customer_id = user_id WHERE customer_id IS NULL AND user_id IS NOT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='customer_name_snapshot') THEN
        ALTER TABLE public.bookings ADD COLUMN customer_name_snapshot TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='customer_phone_snapshot') THEN
        ALTER TABLE public.bookings ADD COLUMN customer_phone_snapshot TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='address') THEN
        ALTER TABLE public.bookings ADD COLUMN address TEXT;
        UPDATE public.bookings SET address = service_address WHERE address IS NULL AND service_address IS NOT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='province') THEN
        ALTER TABLE public.bookings ADD COLUMN province TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='city') THEN
        ALTER TABLE public.bookings ADD COLUMN city TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='district') THEN
        ALTER TABLE public.bookings ADD COLUMN district TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='postal_code') THEN
        ALTER TABLE public.bookings ADD COLUMN postal_code TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='latitude') THEN
        ALTER TABLE public.bookings ADD COLUMN latitude NUMERIC(10, 7);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='longitude') THEN
        ALTER TABLE public.bookings ADD COLUMN longitude NUMERIC(10, 7);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='booking_date') THEN
        ALTER TABLE public.bookings ADD COLUMN booking_date DATE;
        UPDATE public.bookings SET booking_date = (scheduled_at AT TIME ZONE 'Asia/Jakarta')::date WHERE booking_date IS NULL AND scheduled_at IS NOT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='booking_time') THEN
        ALTER TABLE public.bookings ADD COLUMN booking_time TIME;
        UPDATE public.bookings SET booking_time = (scheduled_at AT TIME ZONE 'Asia/Jakarta')::time WHERE booking_time IS NULL AND scheduled_at IS NOT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='duration_total_minutes') THEN
        ALTER TABLE public.bookings ADD COLUMN duration_total_minutes INTEGER NOT NULL DEFAULT 120;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='total_price') THEN
        ALTER TABLE public.bookings ADD COLUMN total_price NUMERIC(12, 2) NOT NULL DEFAULT 0;
        UPDATE public.bookings SET total_price = price_snapshot WHERE total_price = 0 AND price_snapshot > 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='booking_status') THEN
        ALTER TABLE public.bookings ADD COLUMN booking_status TEXT NOT NULL DEFAULT 'PENDING';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='admin_notes') THEN
        ALTER TABLE public.bookings ADD COLUMN admin_notes TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='rejection_reason') THEN
        ALTER TABLE public.bookings ADD COLUMN rejection_reason TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='approved_by') THEN
        ALTER TABLE public.bookings ADD COLUMN approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='approved_at') THEN
        ALTER TABLE public.bookings ADD COLUMN approved_at TIMESTAMPTZ;
    END IF;
END $$;

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_booking_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_booking_status_check
    CHECK (booking_status IN ('PENDING', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED'));

CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON public.bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_booking_code ON public.bookings(booking_code);
CREATE INDEX IF NOT EXISTS idx_bookings_booking_date ON public.bookings(booking_date);
CREATE INDEX IF NOT EXISTS idx_bookings_booking_status ON public.bookings(booking_status);
CREATE INDEX IF NOT EXISTS idx_bookings_date_status ON public.bookings(booking_date, booking_status);

-- ----------------------------------------------------------------------------
-- 4. TABLE: booking_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
    service_name_snapshot TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 20),
    unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
    subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_booking_items_booking_id ON public.booking_items(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_items_service_id ON public.booking_items(service_id);

-- ----------------------------------------------------------------------------
-- 5. TABLE: payments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    payment_method TEXT NOT NULL DEFAULT 'BANK_TRANSFER' CHECK (payment_method IN ('BANK_TRANSFER', 'CASH')),
    proof_url TEXT,
    payment_status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (
        payment_status IN ('UNPAID', 'WAITING_VERIFICATION', 'PAID', 'REJECTED', 'REFUNDED')
    ),
    rejection_reason TEXT CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500),
    verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON public.payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(payment_status);

-- ----------------------------------------------------------------------------
-- 6. TABLE: booking_status_history
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_booking_history_booking_id ON public.booking_status_history(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_history_created_at ON public.booking_status_history(created_at DESC);

-- ----------------------------------------------------------------------------
-- 7. TABLE: admin_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (char_length(action) <= 100),
    description TEXT NOT NULL CHECK (char_length(description) <= 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_admin_id ON public.admin_logs(admin_id);
CREATE INDEX IF NOT EXISTS idx_admin_logs_created_at ON public.admin_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. TABLE: business_settings (Configurable payment policy & official account)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    payment_policy TEXT NOT NULL DEFAULT 'FLEXIBLE' CHECK (
        payment_policy IN ('FLEXIBLE', 'BEFORE_APPROVAL', 'AFTER_APPROVAL')
    ),
    allow_bank_transfer BOOLEAN NOT NULL DEFAULT true,
    allow_cash BOOLEAN NOT NULL DEFAULT true,
    bank_name TEXT NOT NULL DEFAULT '[NAMA BANK RESMI BELUM DIATUR]',
    bank_account_number TEXT NOT NULL DEFAULT '[NOMOR REKENING RESMI BELUM DIATUR]',
    bank_account_holder TEXT NOT NULL DEFAULT '[ATAS NAMA REKENING BELUM DIATUR]',
    payment_instructions TEXT NOT NULL DEFAULT 'Silakan lakukan pembayaran sesuai nominal yang tertera pada rincian pesanan, lalu unggah bukti transfer melalui halaman Pesanan Saya untuk diverifikasi Admin.',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.business_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 9. TABLE: google_registration_permits (Server-only, short-lived, single-use)
-- Used by google-auth-gate Edge Function + before-user-created-hook
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.google_registration_permits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    google_sub TEXT NOT NULL,
    nonce TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_google_permits_email ON public.google_registration_permits(lower(email));
CREATE INDEX IF NOT EXISTS idx_google_permits_expires ON public.google_registration_permits(expires_at);

-- Attach updated_at triggers
DROP TRIGGER IF EXISTS set_payments_updated_at ON public.payments;
CREATE TRIGGER set_payments_updated_at
    BEFORE UPDATE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_business_settings_updated_at ON public.business_settings;
CREATE TRIGGER set_business_settings_updated_at
    BEFORE UPDATE ON public.business_settings
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 10. TRANSACTIONAL DATABASE FUNCTIONS (Atomic & Server-Authoritative)
-- ----------------------------------------------------------------------------

-- 10A. Schedule Conflict Detection Helper (Single Admin operational model)
CREATE OR REPLACE FUNCTION public.has_schedule_conflict(
    p_booking_date DATE,
    p_booking_time TIME,
    p_duration_minutes INTEGER,
    p_exclude_booking_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_new_start TIME := p_booking_time;
    v_new_end TIME := p_booking_time + make_interval(mins => p_duration_minutes);
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.booking_date = p_booking_date
          AND b.booking_status IN ('APPROVED', 'IN_PROGRESS')
          AND (p_exclude_booking_id IS NULL OR b.id <> p_exclude_booking_id)
          AND (
              b.booking_time < v_new_end
              AND (b.booking_time + make_interval(mins => b.duration_total_minutes)) > v_new_start
          )
    );
END;
$$;

-- 10B. Atomic Multi-Service Booking Creation (Calculates trusted prices in DB)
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
    p_booking_time TIME,
    p_notes TEXT DEFAULT NULL,
    p_latitude NUMERIC DEFAULT NULL,
    p_longitude NUMERIC DEFAULT NULL,
    p_payment_method TEXT DEFAULT 'BANK_TRANSFER'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_item JSONB;
    v_service RECORD;
    v_qty INTEGER;
    v_total_price NUMERIC(12, 2) := 0;
    v_total_duration INTEGER := 0;
    v_first_service_id UUID;
    v_booking_id UUID;
    v_booking_code TEXT;
    v_scheduled_ts TIMESTAMPTZ;
    v_full_address TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan untuk membuat pesanan.';
    END IF;

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Pilih minimal satu layanan kebersihan.';
    END IF;

    IF p_booking_date < CURRENT_DATE THEN
        RAISE EXCEPTION 'Tanggal pemesanan tidak boleh di masa lampau.';
    END IF;

    -- Recalculate total price and duration strictly from active services in DB
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := COALESCE((v_item->>'quantity')::INTEGER, 1);
        IF v_qty < 1 OR v_qty > 20 THEN
            RAISE EXCEPTION 'Jumlah layanan tidak valid.';
        END IF;

        SELECT id, name, price, duration_minutes, is_active
        INTO v_service
        FROM public.services
        WHERE id = (v_item->>'service_id')::UUID AND is_active = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Salah satu layanan yang dipilih tidak ditemukan atau sedang nonaktif.';
        END IF;

        IF v_first_service_id IS NULL THEN
            v_first_service_id := v_service.id;
        END IF;

        v_total_price := v_total_price + (v_service.price * v_qty);
        v_total_duration := v_total_duration + (v_service.duration_minutes * v_qty);
    END LOOP;

    -- Prevent conflicting schedules with approved/in-progress Admin visits
    IF public.has_schedule_conflict(p_booking_date, p_booking_time, v_total_duration, NULL) THEN
        RAISE EXCEPTION 'Jadwal yang dipilih bentrok dengan kunjungan operasional lain. Silakan pilih waktu lain.';
    END IF;

    v_booking_code := 'CH-' || to_char(p_booking_date, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
    v_scheduled_ts := (p_booking_date::text || ' ' || p_booking_time::text || '+07')::timestamptz;
    v_full_address := trim(p_address) || ', ' || trim(p_district) || ', ' || trim(p_city) || ', ' || trim(p_province) || ' ' || trim(p_postal_code);

    INSERT INTO public.bookings (
        booking_code,
        customer_id,
        user_id,
        service_id,
        customer_name_snapshot,
        customer_phone_snapshot,
        address,
        service_address,
        province,
        city,
        district,
        postal_code,
        latitude,
        longitude,
        booking_date,
        booking_time,
        scheduled_at,
        duration_total_minutes,
        notes,
        total_price,
        price_snapshot,
        booking_status
    ) VALUES (
        v_booking_code,
        v_uid,
        v_uid,
        v_first_service_id,
        trim(p_customer_name),
        trim(p_customer_phone),
        trim(p_address),
        v_full_address,
        trim(p_province),
        trim(p_city),
        trim(p_district),
        trim(p_postal_code),
        p_latitude,
        p_longitude,
        p_booking_date,
        p_booking_time,
        v_scheduled_ts,
        v_total_duration,
        NULLIF(trim(COALESCE(p_notes, '')), ''),
        v_total_price,
        v_total_price,
        'PENDING'
    )
    RETURNING id INTO v_booking_id;

    -- Insert item snapshots
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := COALESCE((v_item->>'quantity')::INTEGER, 1);
        SELECT id, name, price INTO v_service FROM public.services WHERE id = (v_item->>'service_id')::UUID;

        INSERT INTO public.booking_items (
            booking_id,
            service_id,
            service_name_snapshot,
            quantity,
            unit_price,
            subtotal
        ) VALUES (
            v_booking_id,
            v_service.id,
            v_service.name,
            v_qty,
            v_service.price,
            v_service.price * v_qty
        );
    END LOOP;

    -- Initialize manual payment record
    INSERT INTO public.payments (booking_id, amount, payment_method, payment_status)
    VALUES (
        v_booking_id,
        v_total_price,
        CASE WHEN p_payment_method IN ('BANK_TRANSFER', 'CASH') THEN p_payment_method ELSE 'BANK_TRANSFER' END,
        'UNPAID'
    );

    -- Record initial status history
    INSERT INTO public.booking_status_history (booking_id, old_status, new_status, changed_by, notes)
    VALUES (v_booking_id, NULL, 'PENDING', v_uid, 'Pesanan dibuat oleh pelanggan.');

    RETURN jsonb_build_object(
        'id', v_booking_id,
        'booking_code', v_booking_code,
        'total_price', v_total_price,
        'booking_status', 'PENDING'
    );
END;
$$;

-- 10C. Admin Workflow Transition RPC (Strict state machine + Conflict check + Audit log)
CREATE OR REPLACE FUNCTION public.admin_update_booking_status(
    p_booking_id UUID,
    p_new_status TEXT,
    p_notes TEXT DEFAULT NULL,
    p_rejection_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_booking RECORD;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: hanya Admin yang dapat mengubah status pesanan.';
    END IF;

    SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pesanan tidak ditemukan.';
    END IF;

    -- Validate state transitions
    IF v_booking.booking_status = 'PENDING' AND p_new_status NOT IN ('APPROVED', 'REJECTED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Transisi status tidak valid dari PENDING.';
    ELSIF v_booking.booking_status = 'APPROVED' AND p_new_status NOT IN ('IN_PROGRESS', 'CANCELLED') THEN
        RAISE EXCEPTION 'Transisi status tidak valid dari APPROVED.';
    ELSIF v_booking.booking_status = 'IN_PROGRESS' AND p_new_status NOT IN ('COMPLETED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Transisi status tidak valid dari IN_PROGRESS.';
    ELSIF v_booking.booking_status IN ('COMPLETED', 'REJECTED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Pesanan dengan status akhir tidak dapat diubah lagi.';
    END IF;

    IF p_new_status = 'REJECTED' AND (p_rejection_reason IS NULL OR char_length(trim(p_rejection_reason)) < 3) THEN
        RAISE EXCEPTION 'Alasan penolakan wajib diisi minimal 3 karakter.';
    END IF;

    IF p_new_status = 'APPROVED' THEN
        IF public.has_schedule_conflict(v_booking.booking_date, v_booking.booking_time, v_booking.duration_total_minutes, v_booking.id) THEN
            RAISE EXCEPTION 'Tidak dapat menyetujui: jadwal bentrok dengan pesanan lain yang sudah disetujui.';
        END IF;
    END IF;

    UPDATE public.bookings
    SET booking_status = p_new_status,
        admin_notes = COALESCE(NULLIF(trim(p_notes), ''), admin_notes),
        rejection_reason = CASE WHEN p_new_status = 'REJECTED' THEN trim(p_rejection_reason) ELSE rejection_reason END,
        approved_by = CASE WHEN p_new_status = 'APPROVED' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_new_status = 'APPROVED' THEN timezone('utc'::text, now()) ELSE approved_at END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_booking_id;

    INSERT INTO public.booking_status_history (booking_id, old_status, new_status, changed_by, notes)
    VALUES (
        p_booking_id,
        v_booking.booking_status,
        p_new_status,
        v_uid,
        COALESCE(NULLIF(trim(p_rejection_reason), ''), NULLIF(trim(p_notes), ''), 'Status diperbarui oleh Admin.')
    );

    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (
        v_uid,
        'BOOKING_STATUS_' || p_new_status,
        'Mengubah status pesanan ' || COALESCE(v_booking.booking_code, v_booking.id::text) || ' dari ' || v_booking.booking_status || ' ke ' || p_new_status
    );

    RETURN jsonb_build_object('success', true, 'booking_status', p_new_status);
END;
$$;

-- 10D. Customer Manual Payment Proof Submission RPC (Never marks PAID)
CREATE OR REPLACE FUNCTION public.customer_submit_payment_proof(
    p_booking_id UUID,
    p_payment_method TEXT,
    p_proof_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_booking RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan.';
    END IF;

    SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id AND customer_id = v_uid;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pesanan tidak ditemukan atau bukan milik Anda.';
    END IF;

    IF p_payment_method NOT IN ('BANK_TRANSFER', 'CASH') THEN
        RAISE EXCEPTION 'Metode pembayaran tidak valid.';
    END IF;

    IF p_payment_method = 'BANK_TRANSFER' AND (p_proof_url IS NULL OR char_length(trim(p_proof_url)) < 5) THEN
        RAISE EXCEPTION 'Bukti transfer wajib diunggah untuk metode transfer bank.';
    END IF;

    UPDATE public.payments
    SET payment_method = p_payment_method,
        proof_url = COALESCE(NULLIF(trim(p_proof_url), ''), proof_url),
        payment_status = 'WAITING_VERIFICATION',
        rejection_reason = NULL,
        updated_at = timezone('utc'::text, now())
    WHERE booking_id = p_booking_id
      AND payment_status IN ('UNPAID', 'REJECTED');

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pembayaran tidak dapat diperbarui pada status saat ini.';
    END IF;

    RETURN jsonb_build_object('success', true, 'payment_status', 'WAITING_VERIFICATION');
END;
$$;

-- 10E. Admin Payment Verification RPC
CREATE OR REPLACE FUNCTION public.admin_verify_payment(
    p_payment_id UUID,
    p_new_status TEXT,
    p_rejection_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_payment RECORD;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: hanya Admin yang dapat memverifikasi pembayaran.';
    END IF;

    IF p_new_status NOT IN ('PAID', 'REJECTED', 'REFUNDED') THEN
        RAISE EXCEPTION 'Status verifikasi pembayaran tidak valid.';
    END IF;

    IF p_new_status = 'REJECTED' AND (p_rejection_reason IS NULL OR char_length(trim(p_rejection_reason)) < 3) THEN
        RAISE EXCEPTION 'Alasan penolakan pembayaran wajib diisi.';
    END IF;

    SELECT p.*, b.booking_code INTO v_payment
    FROM public.payments p
    JOIN public.bookings b ON b.id = p.booking_id
    WHERE p.id = p_payment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data pembayaran tidak ditemukan.';
    END IF;

    UPDATE public.payments
    SET payment_status = p_new_status,
        rejection_reason = CASE WHEN p_new_status = 'REJECTED' THEN trim(p_rejection_reason) ELSE NULL END,
        verified_by = v_uid,
        verified_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_payment_id;

    INSERT INTO public.admin_logs (admin_id, action, description)
    VALUES (
        v_uid,
        'PAYMENT_' || p_new_status,
        'Memperbarui status pembayaran pesanan ' || COALESCE(v_payment.booking_code, v_payment.booking_id::text) || ' menjadi ' || p_new_status
    );

    RETURN jsonb_build_object('success', true, 'payment_status', p_new_status);
END;
$$;

-- Revoke & grant explicit RPC permissions
REVOKE ALL ON FUNCTION public.has_schedule_conflict(DATE, TIME, INTEGER, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_customer_booking(JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TIME, TEXT, NUMERIC, NUMERIC, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_booking_status(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customer_submit_payment_proof(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_verify_payment(UUID, TEXT, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.has_schedule_conflict(DATE, TIME, INTEGER, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TIME, TEXT, NUMERIC, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_status(UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.customer_submit_payment_proof(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_payment(UUID, TEXT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. ROW LEVEL SECURITY (RLS) POLICIES - LEAST PRIVILEGE
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_registration_permits ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admin can view all profiles" ON public.profiles;

CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT TO authenticated
    USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()));

-- Services
DROP POLICY IF EXISTS "Anyone can view active services" ON public.services;
DROP POLICY IF EXISTS "Admin can view all services" ON public.services;
DROP POLICY IF EXISTS "Admin can manage services" ON public.services;

CREATE POLICY "Anyone can view active services"
    ON public.services FOR SELECT TO anon, authenticated
    USING (is_active = true OR public.is_admin());

CREATE POLICY "Admin can manage services"
    ON public.services FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Bookings
DROP POLICY IF EXISTS "Users can view own bookings" ON public.bookings;
DROP POLICY IF EXISTS "Users can create own bookings as pending" ON public.bookings;
DROP POLICY IF EXISTS "Users can cancel own pending or confirmed bookings" ON public.bookings;
DROP POLICY IF EXISTS "Admin can manage all bookings" ON public.bookings;

CREATE POLICY "Users and Admin can view authorized bookings"
    ON public.bookings FOR SELECT TO authenticated
    USING (auth.uid() = customer_id OR public.is_admin());

CREATE POLICY "Customer can cancel own pending bookings"
    ON public.bookings FOR UPDATE TO authenticated
    USING (auth.uid() = customer_id AND booking_status = 'PENDING')
    WITH CHECK (auth.uid() = customer_id AND booking_status = 'CANCELLED');

CREATE POLICY "Admin can manage all bookings"
    ON public.bookings FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Booking Items
DROP POLICY IF EXISTS "View own or admin booking items" ON public.booking_items;
DROP POLICY IF EXISTS "Admin manage booking items" ON public.booking_items;

CREATE POLICY "View own or admin booking items"
    ON public.booking_items FOR SELECT TO authenticated
    USING (
        public.is_admin() OR EXISTS (
            SELECT 1 FROM public.bookings b
            WHERE b.id = booking_items.booking_id AND b.customer_id = auth.uid()
        )
    );

CREATE POLICY "Admin manage booking items"
    ON public.booking_items FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Payments
DROP POLICY IF EXISTS "View own or admin payments" ON public.payments;
DROP POLICY IF EXISTS "Admin manage payments" ON public.payments;

CREATE POLICY "View own or admin payments"
    ON public.payments FOR SELECT TO authenticated
    USING (
        public.is_admin() OR EXISTS (
            SELECT 1 FROM public.bookings b
            WHERE b.id = payments.booking_id AND b.customer_id = auth.uid()
        )
    );

CREATE POLICY "Admin manage payments"
    ON public.payments FOR ALL TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Booking Status History
DROP POLICY IF EXISTS "View own or admin booking history" ON public.booking_status_history;
CREATE POLICY "View own or admin booking history"
    ON public.booking_status_history FOR SELECT TO authenticated
    USING (
        public.is_admin() OR EXISTS (
            SELECT 1 FROM public.bookings b
            WHERE b.id = booking_status_history.booking_id AND b.customer_id = auth.uid()
        )
    );

-- Admin Logs (Admin read-only; inserts performed by trusted server functions)
DROP POLICY IF EXISTS "Admin read logs" ON public.admin_logs;
CREATE POLICY "Admin read logs"
    ON public.admin_logs FOR SELECT TO authenticated
    USING (public.is_admin());

-- Business Settings (Customers can read payment instructions; only Admin edits)
DROP POLICY IF EXISTS "Authenticated read business settings" ON public.business_settings;
DROP POLICY IF EXISTS "Admin update business settings" ON public.business_settings;

CREATE POLICY "Authenticated read business settings"
    ON public.business_settings FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Admin update business settings"
    ON public.business_settings FOR UPDATE TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- google_registration_permits: ZERO client policies (service_role only!)

-- ----------------------------------------------------------------------------
-- 12. PRIVATE STORAGE BUCKET FOR PAYMENT PROOFS
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'payment-proofs',
    'payment-proofs',
    false,
    5242880, -- 5 MB max
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DROP POLICY IF EXISTS "Customer upload own payment proof" ON storage.objects;
DROP POLICY IF EXISTS "Customer or Admin read payment proof" ON storage.objects;

CREATE POLICY "Customer upload own payment proof"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'payment-proofs'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

CREATE POLICY "Customer or Admin read payment proof"
    ON storage.objects FOR SELECT TO authenticated
    USING (
        bucket_id = 'payment-proofs'
        AND (
            (storage.foldername(name))[1] = auth.uid()::text
            OR public.is_admin()
        )
    );

-- ----------------------------------------------------------------------------
-- 13. SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings; EXCEPTION WHEN duplicate_object THEN NULL; END;
        BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.payments; EXCEPTION WHEN duplicate_object THEN NULL; END;
        BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.booking_status_history; EXCEPTION WHEN duplicate_object THEN NULL; END;
        BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.services; EXCEPTION WHEN duplicate_object THEN NULL; END;
    END IF;
END $$;
