import {
  supabase,
  isSupabaseConfigured,
  DEMO_SERVICES,
  DEFAULT_BUSINESS_SETTINGS,
  sanitizeErrorMessage,
} from '../lib/supabase';
import {
  Service,
  Booking,
  BookingStatus,
  PaymentStatus,
  PaymentMethod,
  Profile,
  AdminLog,
  BusinessSettings,
  CreateBookingInput,
} from '../types';

// Local storage keys for synchronized preview fallback when Supabase env vars are not yet configured
const LS_SERVICES = 'cleanhome_v2_services';
const LS_BOOKINGS = 'cleanhome_v2_bookings';
const LS_PROFILES = 'cleanhome_v2_profiles';
const LS_SETTINGS = 'cleanhome_v2_settings';
const LS_ADMIN_LOGS = 'cleanhome_v2_admin_logs';
const LS_PAYMENT_PROOFS = 'cleanhome_v2_payment_proofs';

export const ADMIN_TOKEN_STORAGE_KEY = 'cleanhome_v2_admin_token';

const REALTIME_CHANNEL_NAME = 'cleanhome_v2_realtime_bus';
const SUPABASE_BROADCAST_TOPIC = 'cleanhome-live-sync';

function getAdminToken(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '';
}

// Singleton Supabase Realtime Broadcast channel for instant Customer <-> Admin sync (zero PII)
let sharedBroadcastChannel: ReturnType<typeof supabase.channel> | null = null;
let sharedBroadcastReady = false;
const pendingSyncPings: Array<Record<string, unknown>> = [];
const remoteBroadcastListeners = new Set<(event: string) => void>();

function ensureSharedBroadcastChannel() {
  if (!isSupabaseConfigured || typeof window === 'undefined') return null;
  if (sharedBroadcastChannel) return sharedBroadcastChannel;

  sharedBroadcastChannel = supabase
    .channel(SUPABASE_BROADCAST_TOPIC, {
      config: { broadcast: { self: false } },
    })
    .on('broadcast', { event: 'cleanhome_sync' }, (msg) => {
      const evName = (msg?.payload as { event?: string })?.event || 'realtime_update';
      remoteBroadcastListeners.forEach((cb) => cb(evName));
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        sharedBroadcastReady = true;
        while (pendingSyncPings.length > 0) {
          const item = pendingSyncPings.shift();
          if (item) {
            sharedBroadcastChannel?.send({
              type: 'broadcast',
              event: 'cleanhome_sync',
              payload: item,
            });
          }
        }
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        sharedBroadcastReady = false;
      }
    });

  return sharedBroadcastChannel;
}

function sendSupabaseSyncPing(event: string, payload?: Record<string, unknown>) {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;
  try {
    const safePayload = {
      event,
      bookingCode: typeof payload?.bookingCode === 'string' ? payload.bookingCode : undefined,
      status: typeof payload?.status === 'string' ? payload.status : undefined,
      timestamp: Date.now(),
    };

    const ch = ensureSharedBroadcastChannel();
    if (!ch) return;

    if (sharedBroadcastReady) {
      ch.send({
        type: 'broadcast',
        event: 'cleanhome_sync',
        payload: safePayload,
      });
    } else {
      pendingSyncPings.push(safePayload);
      if (pendingSyncPings.length > 10) pendingSyncPings.shift();
    }
  } catch {
    // ignore realtime ping failure; polling & visibility refetch act as safety net
  }
}

export function broadcastRealtimeEvent(event: string, payload?: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(REALTIME_CHANNEL_NAME);
      ch.postMessage({ event, payload, timestamp: Date.now() });
      ch.close();
    }
    window.dispatchEvent(new CustomEvent('cleanhome:realtime', { detail: { event, payload } }));
  } catch {
    // ignore
  }
  sendSupabaseSyncPing(event, payload);
}

function broadcastLocalChange(event: string, payload?: Record<string, unknown>) {
  broadcastRealtimeEvent(event, payload);
}

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function getLocalProfiles(): Profile[] {
  return readLocal<Profile[]>(LS_PROFILES, []);
}

export function upsertLocalProfile(profile: Profile) {
  const list = getLocalProfiles();
  const idx = list.findIndex((p) => p.id === profile.id);
  if (idx >= 0) {
    list[idx] = profile;
  } else {
    list.unshift(profile);
  }
  writeLocal(LS_PROFILES, list);
  broadcastLocalChange('profiles_changed');
}

function appendLocalAdminLog(adminId: string | null, action: string, description: string) {
  const logs = readLocal<AdminLog[]>(LS_ADMIN_LOGS, []);
  const entry: AdminLog = {
    id: 'log-' + Math.random().toString(36).substring(2, 10),
    admin_id: adminId,
    action,
    description,
    created_at: new Date().toISOString(),
  };
  writeLocal(LS_ADMIN_LOGS, [entry, ...logs].slice(0, 200));
}

function parseMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

export function checkScheduleOverlap(
  existingBookings: Booking[],
  bookingDate: string,
  bookingTime: string,
  durationMinutes: number,
  excludeBookingId?: string
): boolean {
  const newStart = parseMinutes(bookingTime);
  const newEnd = newStart + durationMinutes;

  return existingBookings.some((b) => {
    if (excludeBookingId && b.id === excludeBookingId) return false;
    if (b.booking_date !== bookingDate) return false;
    if (b.booking_status !== 'APPROVED' && b.booking_status !== 'IN_PROGRESS') return false;
    const existStart = parseMinutes(b.booking_time);
    const existEnd = existStart + (b.duration_total_minutes || 120);
    return existStart < newEnd && existEnd > newStart;
  });
}

// ============================================================================
// 1. SERVICES CRUD
// ============================================================================
export async function fetchServices(includeInactive = false): Promise<{ data: Service[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    let stored = readLocal<Service[]>(LS_SERVICES, []);
    if (stored.length === 0) {
      stored = [...DEMO_SERVICES];
      writeLocal(LS_SERVICES, stored);
    }
    const filtered = includeInactive ? stored : stored.filter((s) => s.is_active);
    return { data: filtered.sort((a, b) => a.price - b.price), error: null };
  }

  try {
    const adminToken = getAdminToken();
    if (includeInactive && adminToken) {
      const { data, error } = await supabase.rpc('admin_fetch_services', { p_token: adminToken });
      if (error) return { data: [], error: sanitizeErrorMessage(error) };
      return { data: (Array.isArray(data) ? data : []) as Service[], error: null };
    }

    let query = supabase
      .from('services')
      .select('id, name, slug, description, price, duration_minutes, image_url, category, is_active, created_at, updated_at')
      .order('price', { ascending: true });

    if (!includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error) {
      return { data: [], error: sanitizeErrorMessage(error) };
    }
    return { data: (data || []) as Service[], error: null };
  } catch (err) {
    return { data: [], error: sanitizeErrorMessage(err) };
  }
}

export async function adminCreateService(
  input: Omit<Service, 'id' | 'slug' | 'created_at' | 'updated_at'>,
  adminId: string
): Promise<{ data: Service | null; error: string | null }> {
  const slug =
    input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    Math.random().toString(36).substring(2, 6);

  if (!isSupabaseConfigured) {
    const services = readLocal<Service[]>(LS_SERVICES, [...DEMO_SERVICES]);
    const now = new Date().toISOString();
    const created: Service = {
      id: 'srv-' + Math.random().toString(36).substring(2, 10),
      slug,
      name: input.name.trim(),
      description: input.description.trim(),
      price: Number(input.price),
      duration_minutes: Number(input.duration_minutes),
      category: input.category,
      image_url: input.image_url?.trim() || null,
      is_active: input.is_active,
      created_at: now,
      updated_at: now,
    };
    writeLocal(LS_SERVICES, [created, ...services]);
    appendLocalAdminLog(adminId, 'SERVICE_CREATED', `Menambahkan layanan baru "${created.name}".`);
    broadcastLocalChange('services_changed');
    return { data: created, error: null };
  }

  try {
    const { data, error } = await supabase.rpc('admin_save_service', {
      p_token: getAdminToken(),
      p_id: null,
      p_name: input.name.trim(),
      p_slug: slug,
      p_description: input.description.trim(),
      p_price: Number(input.price),
      p_duration_minutes: Number(input.duration_minutes),
      p_category: input.category,
      p_image_url: input.image_url?.trim() || null,
      p_is_active: input.is_active,
    });

    if (error) return { data: null, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('services_changed');
    return { data: data as Service, error: null };
  } catch (err) {
    return { data: null, error: sanitizeErrorMessage(err) };
  }
}

export async function adminUpdateService(
  id: string,
  input: Partial<Omit<Service, 'id' | 'slug' | 'created_at' | 'updated_at'>>,
  adminId: string
): Promise<{ data: Service | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    const services = readLocal<Service[]>(LS_SERVICES, [...DEMO_SERVICES]);
    const idx = services.findIndex((s) => s.id === id);
    if (idx < 0) return { data: null, error: 'Layanan tidak ditemukan.' };
    const updated: Service = {
      ...services[idx],
      ...input,
      name: input.name ? input.name.trim() : services[idx].name,
      description: input.description ? input.description.trim() : services[idx].description,
      updated_at: new Date().toISOString(),
    };
    services[idx] = updated;
    writeLocal(LS_SERVICES, services);
    appendLocalAdminLog(adminId, 'SERVICE_UPDATED', `Memperbarui layanan "${updated.name}".`);
    broadcastLocalChange('services_changed');
    return { data: updated, error: null };
  }

  try {
    const { data, error } = await supabase.rpc('admin_save_service', {
      p_token: getAdminToken(),
      p_id: id,
      p_name: input.name?.trim() || null,
      p_slug: null,
      p_description: input.description?.trim() || null,
      p_price: input.price !== undefined ? Number(input.price) : null,
      p_duration_minutes: input.duration_minutes !== undefined ? Number(input.duration_minutes) : null,
      p_category: input.category || null,
      p_image_url: input.image_url !== undefined ? (input.image_url ?? '') : null,
      p_is_active: input.is_active !== undefined ? input.is_active : null,
    });

    if (error) return { data: null, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('services_changed');
    return { data: data as Service, error: null };
  } catch (err) {
    return { data: null, error: sanitizeErrorMessage(err) };
  }
}

export async function adminDeleteOrDeactivateService(
  id: string,
  adminId: string
): Promise<{ mode: 'deleted' | 'deactivated'; error: string | null }> {
  if (!isSupabaseConfigured) {
    const services = readLocal<Service[]>(LS_SERVICES, [...DEMO_SERVICES]);
    const bookings = readLocal<Booking[]>(LS_BOOKINGS, []);
    const target = services.find((s) => s.id === id);
    if (!target) return { mode: 'deactivated', error: 'Layanan tidak ditemukan.' };

    const isReferenced = bookings.some((b) => b.items.some((i) => i.service_id === id));
    if (isReferenced) {
      const updated = services.map((s) =>
        s.id === id ? { ...s, is_active: false, updated_at: new Date().toISOString() } : s
      );
      writeLocal(LS_SERVICES, updated);
      appendLocalAdminLog(
        adminId,
        'SERVICE_DEACTIVATED',
        `Menonaktifkan layanan "${target.name}" karena sudah tercatat pada transaksi lama.`
      );
      broadcastLocalChange('services_changed');
      return { mode: 'deactivated', error: null };
    }

    writeLocal(LS_SERVICES, services.filter((s) => s.id !== id));
    appendLocalAdminLog(adminId, 'SERVICE_DELETED', `Menghapus layanan "${target.name}".`);
    broadcastLocalChange('services_changed');
    return { mode: 'deleted', error: null };
  }

  try {
    const { data, error } = await supabase.rpc('admin_delete_or_deactivate_service', {
      p_token: getAdminToken(),
      p_id: id,
    });
    if (error) return { mode: 'deactivated', error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('services_changed');
    return { mode: data === 'deleted' ? 'deleted' : 'deactivated', error: null };
  } catch (err) {
    return { mode: 'deactivated', error: sanitizeErrorMessage(err) };
  }
}

// ============================================================================
// 2. BOOKINGS (MULTI-SERVICE, PRICE SNAPSHOT, CONFLICT CHECK)
// ============================================================================
function normalizeSupabaseBooking(row: Record<string, unknown>): Booking {
  const rawPayment = Array.isArray(row.payments) ? row.payments[0] : row.payments;
  const rawItems = Array.isArray(row.booking_items) ? row.booking_items : [];
  const rawHistory = Array.isArray(row.booking_status_history) ? row.booking_status_history : [];

  return {
    id: String(row.id),
    booking_code: String(row.booking_code || String(row.id).slice(0, 8).toUpperCase()),
    customer_id: String(row.customer_id || row.user_id || ''),
    customer_name_snapshot: String(row.customer_name_snapshot || 'Pelanggan'),
    customer_phone_snapshot: String(row.customer_phone_snapshot || '-'),
    address: String(row.address || row.service_address || ''),
    province: String(row.province || ''),
    city: String(row.city || ''),
    district: String(row.district || ''),
    postal_code: String(row.postal_code || ''),
    latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
    booking_date: String(row.booking_date || ''),
    booking_time: String(row.booking_time || '09:00').slice(0, 5),
    duration_total_minutes: Number(row.duration_total_minutes || 120),
    notes: row.notes ? String(row.notes) : null,
    admin_notes: row.admin_notes ? String(row.admin_notes) : null,
    rejection_reason: row.rejection_reason ? String(row.rejection_reason) : null,
    total_price: Number(row.total_price ?? row.price_snapshot ?? 0),
    booking_status: (String(row.booking_status || 'PENDING').toUpperCase() as BookingStatus),
    approved_by: row.approved_by ? String(row.approved_by) : null,
    approved_at: row.approved_at ? String(row.approved_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    items: rawItems as Booking['items'],
    payment: (rawPayment || null) as Booking['payment'],
    history: rawHistory as Booking['history'],
  };
}

export async function fetchCustomerBookings(customerId: string): Promise<{ data: Booking[]; error: string | null }> {
  if (!customerId) {
    return { data: [], error: 'Identitas akun tidak ditemukan.' };
  }

  if (!isSupabaseConfigured) {
    const all = readLocal<Booking[]>(LS_BOOKINGS, []);
    const own = all
      .filter((b) => b.customer_id === customerId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { data: own, error: null };
  }

  try {
    const { data, error } = await supabase
      .from('bookings')
      .select(
        `
        *,
        booking_items(*),
        payments(*),
        booking_status_history(*)
      `
      )
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (error) return { data: [], error: sanitizeErrorMessage(error) };
    return {
      data: (data || []).map((row) => normalizeSupabaseBooking(row as Record<string, unknown>)),
      error: null,
    };
  } catch (err) {
    return { data: [], error: sanitizeErrorMessage(err) };
  }
}

export async function fetchAllBookingsForAdmin(): Promise<{ data: Booking[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    const all = readLocal<Booking[]>(LS_BOOKINGS, []);
    return {
      data: [...all].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      error: null,
    };
  }

  try {
    const { data, error } = await supabase.rpc('admin_fetch_all_bookings', {
      p_token: getAdminToken(),
    });

    if (error) return { data: [], error: sanitizeErrorMessage(error) };
    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows.map((row) => normalizeSupabaseBooking(row as Record<string, unknown>)),
      error: null,
    };
  } catch (err) {
    return { data: [], error: sanitizeErrorMessage(err) };
  }
}

export async function createMultiServiceBooking(
  input: CreateBookingInput
): Promise<{ data: Booking | null; error: string | null }> {
  if (!input.customerId) {
    return { data: null, error: 'Akses ditolak: sesi tidak valid.' };
  }
  if (!input.items || input.items.length === 0) {
    return { data: null, error: 'Pilih minimal satu layanan kebersihan.' };
  }

  // Date boundary validation (reject past dates)
  const selectedDay = new Date(`${input.bookingDate}T${input.bookingTime}:00`);
  if (isNaN(selectedDay.getTime()) || selectedDay.getTime() < Date.now() - 60_000) {
    return { data: null, error: 'Jadwal reservasi tidak boleh berada di waktu lampau.' };
  }

  if (!isSupabaseConfigured) {
    const services = readLocal<Service[]>(LS_SERVICES, [...DEMO_SERVICES]);
    const existingBookings = readLocal<Booking[]>(LS_BOOKINGS, []);

    let totalPrice = 0;
    let totalDuration = 0;
    const now = new Date().toISOString();
    const bookingId = 'bk-' + Math.random().toString(36).substring(2, 10);
    const items: Booking['items'] = [];

    for (const reqItem of input.items) {
      const srv = services.find((s) => s.id === reqItem.serviceId && s.is_active);
      if (!srv) {
        return { data: null, error: 'Salah satu layanan yang dipilih tidak ditemukan atau sedang nonaktif.' };
      }
      const qty = Math.max(1, Math.min(20, Math.floor(reqItem.quantity)));
      const subtotal = srv.price * qty;
      totalPrice += subtotal;
      totalDuration += srv.duration_minutes * qty;
      items.push({
        id: 'bi-' + Math.random().toString(36).substring(2, 9),
        booking_id: bookingId,
        service_id: srv.id,
        service_name_snapshot: srv.name,
        quantity: qty,
        unit_price: srv.price,
        subtotal,
        created_at: now,
      });
    }

    // Check single-admin schedule conflict
    if (checkScheduleOverlap(existingBookings, input.bookingDate, input.bookingTime, totalDuration)) {
      return {
        data: null,
        error: 'Jadwal yang dipilih bentrok dengan kunjungan operasional lain. Silakan pilih jam atau tanggal lain.',
      };
    }

    const codeSuffix = Math.random().toString(36).substring(2, 7).toUpperCase();
    const bookingCode = `CH-${input.bookingDate.replace(/-/g, '')}-${codeSuffix}`;

    const newBooking: Booking = {
      id: bookingId,
      booking_code: bookingCode,
      customer_id: input.customerId,
      customer_name_snapshot: input.customerName.trim(),
      customer_phone_snapshot: input.customerPhone.trim(),
      address: input.address.trim(),
      province: input.province.trim(),
      city: input.city.trim(),
      district: input.district.trim(),
      postal_code: input.postalCode.trim(),
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      booking_date: input.bookingDate,
      booking_time: input.bookingTime,
      duration_total_minutes: totalDuration,
      notes: input.notes?.trim() || null,
      admin_notes: null,
      rejection_reason: null,
      total_price: totalPrice,
      booking_status: 'PENDING',
      approved_by: null,
      approved_at: null,
      created_at: now,
      updated_at: now,
      items,
      payment: {
        id: 'pay-' + Math.random().toString(36).substring(2, 9),
        booking_id: bookingId,
        amount: totalPrice,
        payment_method: input.paymentMethod,
        proof_url: null,
        payment_status: 'UNPAID',
        rejection_reason: null,
        verified_by: null,
        verified_at: null,
        created_at: now,
        updated_at: now,
      },
      history: [
        {
          id: 'hist-' + Math.random().toString(36).substring(2, 9),
          booking_id: bookingId,
          old_status: null,
          new_status: 'PENDING',
          changed_by: input.customerId,
          notes: 'Pesanan berhasil dibuat oleh pelanggan.',
          created_at: now,
        },
      ],
    };

    writeLocal(LS_BOOKINGS, [newBooking, ...existingBookings]);
    broadcastLocalChange('booking_created', { bookingCode, bookingId });
    return { data: newBooking, error: null };
  }

  try {
    const rpcPayload = {
      p_items: input.items.map((i) => ({ service_id: i.serviceId, quantity: i.quantity })),
      p_customer_name: input.customerName.trim(),
      p_customer_phone: input.customerPhone.trim(),
      p_address: input.address.trim(),
      p_province: input.province.trim(),
      p_city: input.city.trim(),
      p_district: input.district.trim(),
      p_postal_code: input.postalCode.trim(),
      p_booking_date: input.bookingDate,
      p_booking_time: input.bookingTime,
      p_notes: input.notes?.trim() || null,
      p_latitude: input.latitude ?? null,
      p_longitude: input.longitude ?? null,
      p_payment_method: input.paymentMethod,
    };

    const { data: rpcRes, error } = await supabase.rpc('create_customer_booking', rpcPayload);
    if (error) {
      return { data: null, error: sanitizeErrorMessage(error) };
    }

    const rpcObj = rpcRes as Record<string, unknown> | null;
    const createdId = rpcObj?.id ? String(rpcObj.id) : null;
    if (!createdId) {
      return { data: null, error: 'Gagal memuat rincian pesanan baru.' };
    }

    // If RPC returned the full atomic booking payload, normalize directly (no extra SELECT needed)
    let createdBooking: Booking | null = null;
    if (rpcObj && 'booking_status' in rpcObj) {
      createdBooking = normalizeSupabaseBooking(rpcObj);
    } else {
      const { data: fullRow } = await supabase
        .from('bookings')
        .select('*, booking_items(*), payments(*), booking_status_history(*)')
        .eq('id', createdId)
        .single();
      createdBooking = fullRow ? normalizeSupabaseBooking(fullRow as Record<string, unknown>) : null;
    }

    // Notify Admin Dashboard & Customer tabs in real time immediately
    broadcastRealtimeEvent('booking_created', {
      bookingId: createdId,
      bookingCode: createdBooking?.booking_code || String(rpcObj?.booking_code || ''),
    });

    return {
      data: createdBooking,
      error: null,
    };
  } catch (err) {
    return { data: null, error: sanitizeErrorMessage(err) };
  }
}

export async function customerCancelOwnBooking(
  bookingId: string,
  customerId: string
): Promise<{ success: boolean; error: string | null }> {
  if (!bookingId || !customerId) {
    return { success: false, error: 'Parameter pembatalan tidak lengkap.' };
  }

  if (!isSupabaseConfigured) {
    const bookings = readLocal<Booking[]>(LS_BOOKINGS, []);
    const idx = bookings.findIndex((b) => b.id === bookingId && b.customer_id === customerId);
    if (idx < 0) return { success: false, error: 'Pesanan tidak ditemukan atau bukan milik Anda.' };
    if (bookings[idx].booking_status !== 'PENDING') {
      return { success: false, error: 'Hanya pesanan berstatus Menunggu yang dapat dibatalkan mandiri.' };
    }

    const now = new Date().toISOString();
    const prevStatus = bookings[idx].booking_status;
    bookings[idx] = {
      ...bookings[idx],
      booking_status: 'CANCELLED',
      updated_at: now,
      history: [
        ...bookings[idx].history,
        {
          id: 'hist-' + Math.random().toString(36).substring(2, 9),
          booking_id: bookingId,
          old_status: prevStatus,
          new_status: 'CANCELLED',
          changed_by: customerId,
          notes: 'Pesanan dibatalkan oleh pelanggan.',
          created_at: now,
        },
      ],
    };
    writeLocal(LS_BOOKINGS, bookings);
    broadcastLocalChange('booking_updated', { bookingId, status: 'CANCELLED' });
    return { success: true, error: null };
  }

  try {
    const { error } = await supabase
      .from('bookings')
      .update({ booking_status: 'CANCELLED' })
      .eq('id', bookingId)
      .eq('customer_id', customerId)
      .eq('booking_status', 'PENDING');

    if (error) return { success: false, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('booking_updated', { bookingId, status: 'CANCELLED' });
    return { success: true, error: null };
  } catch (err) {
    return { success: false, error: sanitizeErrorMessage(err) };
  }
}

export async function adminUpdateBookingStatus(params: {
  bookingId: string;
  newStatus: BookingStatus;
  adminId: string;
  notes?: string;
  rejectionReason?: string;
}): Promise<{ success: boolean; error: string | null }> {
  const { bookingId, newStatus, adminId, notes, rejectionReason } = params;

  if (newStatus === 'REJECTED' && (!rejectionReason || rejectionReason.trim().length < 5)) {
    return { success: false, error: 'Alasan penolakan wajib diisi minimal 5 karakter.' };
  }

  if (!isSupabaseConfigured) {
    const bookings = readLocal<Booking[]>(LS_BOOKINGS, []);
    const idx = bookings.findIndex((b) => b.id === bookingId);
    if (idx < 0) return { success: false, error: 'Pesanan tidak ditemukan.' };

    const target = bookings[idx];
    const current = target.booking_status;

    // Enforce strict state machine
    const allowed: Record<BookingStatus, BookingStatus[]> = {
      PENDING: ['APPROVED', 'REJECTED', 'CANCELLED'],
      APPROVED: ['IN_PROGRESS', 'CANCELLED'],
      IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
      COMPLETED: [],
      REJECTED: [],
      CANCELLED: [],
    };

    if (!allowed[current].includes(newStatus)) {
      return { success: false, error: `Perubahan status dari ${current} ke ${newStatus} tidak diperbolehkan.` };
    }

    // Schedule conflict check when approving
    if (newStatus === 'APPROVED') {
      if (
        checkScheduleOverlap(
          bookings,
          target.booking_date,
          target.booking_time,
          target.duration_total_minutes,
          target.id
        )
      ) {
        return {
          success: false,
          error: 'Tidak dapat menyetujui: jadwal bentrok dengan pesanan lain yang sudah disetujui.',
        };
      }
    }

    const now = new Date().toISOString();
    bookings[idx] = {
      ...target,
      booking_status: newStatus,
      admin_notes: notes?.trim() || target.admin_notes,
      rejection_reason: newStatus === 'REJECTED' ? rejectionReason!.trim() : target.rejection_reason,
      approved_by: newStatus === 'APPROVED' ? adminId : target.approved_by,
      approved_at: newStatus === 'APPROVED' ? now : target.approved_at,
      updated_at: now,
      history: [
        ...target.history,
        {
          id: 'hist-' + Math.random().toString(36).substring(2, 9),
          booking_id: bookingId,
          old_status: current,
          new_status: newStatus,
          changed_by: adminId,
          notes: rejectionReason?.trim() || notes?.trim() || `Status diubah menjadi ${newStatus}.`,
          created_at: now,
        },
      ],
    };

    writeLocal(LS_BOOKINGS, bookings);
    appendLocalAdminLog(
      adminId,
      `BOOKING_${newStatus}`,
      `Mengubah status pesanan ${target.booking_code} dari ${current} ke ${newStatus}.`
    );
    broadcastLocalChange('booking_updated', { bookingId, bookingCode: target.booking_code, status: newStatus });
    return { success: true, error: null };
  }

  try {
    const { error } = await supabase.rpc('admin_update_booking_status_rpc', {
      p_token: getAdminToken(),
      p_booking_id: bookingId,
      p_new_status: newStatus,
      p_notes: notes?.trim() || null,
      p_rejection_reason: rejectionReason?.trim() || null,
    });

    if (error) return { success: false, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('booking_updated', { bookingId, status: newStatus });
    return { success: true, error: null };
  } catch (err) {
    return { success: false, error: sanitizeErrorMessage(err) };
  }
}

// ============================================================================
// 3. MANUAL PAYMENTS & PRIVATE PROOF STORAGE (SIGNED URL)
// ============================================================================
const ALLOWED_PROOF_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_PROOF_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validatePaymentProofFile(file: File): string | null {
  if (!ALLOWED_PROOF_MIMES.includes(file.type)) {
    return 'Format file harus JPG, PNG, WebP, atau PDF.';
  }
  if (file.size > MAX_PROOF_SIZE_BYTES) {
    return 'Ukuran file maksimal 5 MB.';
  }
  return null;
}

export async function customerSubmitPayment(params: {
  bookingId: string;
  customerId: string;
  paymentMethod: PaymentMethod;
  proofFile?: File | null;
}): Promise<{ success: boolean; error: string | null }> {
  const { bookingId, customerId, paymentMethod, proofFile } = params;

  if (paymentMethod === 'BANK_TRANSFER') {
    if (!proofFile) {
      return { success: false, error: 'Silakan unggah bukti transfer terlebih dahulu.' };
    }
    const fileErr = validatePaymentProofFile(proofFile);
    if (fileErr) return { success: false, error: fileErr };
  }

  if (!isSupabaseConfigured) {
    const bookings = readLocal<Booking[]>(LS_BOOKINGS, []);
    const idx = bookings.findIndex((b) => b.id === bookingId && b.customer_id === customerId);
    if (idx < 0) return { success: false, error: 'Pesanan tidak ditemukan.' };

    let proofStorageKey: string | null = bookings[idx].payment?.proof_url || null;

    if (proofFile) {
      proofStorageKey = `${customerId}/${bookingId}/${Date.now()}_${proofFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Gagal membaca file bukti pembayaran.'));
        reader.readAsDataURL(proofFile);
      });
      const proofStore = readLocal<Record<string, string>>(LS_PAYMENT_PROOFS, {});
      proofStore[proofStorageKey] = dataUrl;
      writeLocal(LS_PAYMENT_PROOFS, proofStore);
    }

    const now = new Date().toISOString();
    const existingPay = bookings[idx].payment;
    bookings[idx] = {
      ...bookings[idx],
      updated_at: now,
      payment: {
        id: existingPay?.id || 'pay-' + Math.random().toString(36).substring(2, 9),
        booking_id: bookingId,
        amount: bookings[idx].total_price,
        payment_method: paymentMethod,
        proof_url: proofStorageKey,
        payment_status: 'WAITING_VERIFICATION', // Customer can NEVER set PAID
        rejection_reason: null,
        verified_by: null,
        verified_at: null,
        created_at: existingPay?.created_at || now,
        updated_at: now,
      },
    };
    writeLocal(LS_BOOKINGS, bookings);
    broadcastLocalChange('payment_submitted', { bookingId, bookingCode: bookings[idx].booking_code });
    return { success: true, error: null };
  }

  try {
    let storagePath: string | null = null;
    if (proofFile) {
      const safeName = proofFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      storagePath = `${customerId}/${bookingId}/${Date.now()}_${safeName}`;
      const { error: uploadErr } = await supabase.storage
        .from('payment-proofs')
        .upload(storagePath, proofFile, { upsert: false, contentType: proofFile.type });

      if (uploadErr) {
        return { success: false, error: sanitizeErrorMessage(uploadErr) };
      }
    }

    const { error } = await supabase.rpc('customer_submit_payment_proof', {
      p_booking_id: bookingId,
      p_payment_method: paymentMethod,
      p_proof_url: storagePath,
    });

    if (error) return { success: false, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('payment_submitted', { bookingId });
    return { success: true, error: null };
  } catch (err) {
    return { success: false, error: sanitizeErrorMessage(err) };
  }
}

export async function getPaymentProofSignedUrl(
  proofPath: string
): Promise<{ url: string | null; error: string | null }> {
  if (!proofPath) return { url: null, error: 'Bukti pembayaran tidak tersedia.' };

  if (!isSupabaseConfigured) {
    const proofStore = readLocal<Record<string, string>>(LS_PAYMENT_PROOFS, {});
    const found = proofStore[proofPath];
    if (!found) return { url: null, error: 'Berkas bukti pembayaran tidak ditemukan.' };
    return { url: found, error: null };
  }

  try {
    // Prefer short-lived signed URL (5 minutes); fallback to storage URL for RPC-authenticated Admin
    const { data, error } = await supabase.storage
      .from('payment-proofs')
      .createSignedUrl(proofPath, 300);

    if (!error && data?.signedUrl) {
      return { url: data.signedUrl, error: null };
    }

    const { data: pubData } = supabase.storage.from('payment-proofs').getPublicUrl(proofPath);
    if (pubData?.publicUrl) {
      return { url: pubData.publicUrl, error: null };
    }

    return { url: null, error: sanitizeErrorMessage(error) };
  } catch (err) {
    return { url: null, error: sanitizeErrorMessage(err) };
  }
}

export async function adminVerifyPayment(params: {
  paymentId: string;
  bookingId: string;
  newStatus: Extract<PaymentStatus, 'PAID' | 'REJECTED' | 'REFUNDED'>;
  adminId: string;
  rejectionReason?: string;
}): Promise<{ success: boolean; error: string | null }> {
  const { paymentId, bookingId, newStatus, adminId, rejectionReason } = params;

  if (newStatus === 'REJECTED' && (!rejectionReason || rejectionReason.trim().length < 5)) {
    return { success: false, error: 'Alasan penolakan pembayaran wajib diisi minimal 5 karakter.' };
  }

  if (!isSupabaseConfigured) {
    const bookings = readLocal<Booking[]>(LS_BOOKINGS, []);
    const idx = bookings.findIndex((b) => b.id === bookingId || b.payment?.id === paymentId);
    if (idx < 0 || !bookings[idx].payment) {
      return { success: false, error: 'Data pembayaran tidak ditemukan.' };
    }
    const now = new Date().toISOString();
    bookings[idx] = {
      ...bookings[idx],
      updated_at: now,
      payment: {
        ...bookings[idx].payment!,
        payment_status: newStatus,
        rejection_reason: newStatus === 'REJECTED' ? rejectionReason!.trim() : null,
        verified_by: adminId,
        verified_at: now,
        updated_at: now,
      },
    };
    writeLocal(LS_BOOKINGS, bookings);
    appendLocalAdminLog(
      adminId,
      `PAYMENT_${newStatus}`,
      `Memverifikasi pembayaran pesanan ${bookings[idx].booking_code} menjadi ${newStatus}.`
    );
    broadcastLocalChange('payment_updated', {
      bookingId: bookings[idx].id,
      bookingCode: bookings[idx].booking_code,
      paymentStatus: newStatus,
    });
    return { success: true, error: null };
  }

  try {
    const { error } = await supabase.rpc('admin_verify_payment_rpc', {
      p_token: getAdminToken(),
      p_payment_id: paymentId,
      p_new_status: newStatus,
      p_rejection_reason: rejectionReason?.trim() || null,
    });
    if (error) return { success: false, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('payment_updated', { bookingId, status: newStatus });
    return { success: true, error: null };
  } catch (err) {
    return { success: false, error: sanitizeErrorMessage(err) };
  }
}

// ============================================================================
// 4. CUSTOMERS, BUSINESS SETTINGS & ADMIN AUDIT LOGS
// ============================================================================
export async function fetchCustomersForAdmin(): Promise<{ data: Profile[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    const profiles = getLocalProfiles().filter((p) => p.role === 'customer');
    return { data: profiles, error: null };
  }

  try {
    const { data, error } = await supabase.rpc('admin_fetch_customers', {
      p_token: getAdminToken(),
    });

    if (error) return { data: [], error: sanitizeErrorMessage(error) };
    return { data: (Array.isArray(data) ? data : []) as Profile[], error: null };
  } catch (err) {
    return { data: [], error: sanitizeErrorMessage(err) };
  }
}

export async function fetchBusinessSettings(): Promise<{ data: BusinessSettings; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { data: readLocal<BusinessSettings>(LS_SETTINGS, DEFAULT_BUSINESS_SETTINGS), error: null };
  }

  try {
    const { data, error } = await supabase.from('business_settings').select('*').eq('id', 1).single();
    if (error || !data) {
      return { data: DEFAULT_BUSINESS_SETTINGS, error: null };
    }
    return { data: data as BusinessSettings, error: null };
  } catch {
    return { data: DEFAULT_BUSINESS_SETTINGS, error: null };
  }
}

export async function adminUpdateBusinessSettings(
  settings: Partial<Omit<BusinessSettings, 'id' | 'updated_at'>>,
  adminId: string
): Promise<{ data: BusinessSettings | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    const current = readLocal<BusinessSettings>(LS_SETTINGS, DEFAULT_BUSINESS_SETTINGS);
    const updated: BusinessSettings = {
      ...current,
      ...settings,
      updated_at: new Date().toISOString(),
    };
    writeLocal(LS_SETTINGS, updated);
    appendLocalAdminLog(adminId, 'SETTINGS_UPDATED', 'Memperbarui kebijakan dan instruksi pembayaran.');
    broadcastLocalChange('settings_changed');
    return { data: updated, error: null };
  }

  try {
    const currentRes = await fetchBusinessSettings();
    const merged = { ...currentRes.data, ...settings };
    const { data, error } = await supabase.rpc('admin_update_settings_rpc', {
      p_token: getAdminToken(),
      p_payment_policy: merged.payment_policy,
      p_allow_bank_transfer: merged.allow_bank_transfer,
      p_allow_cash: merged.allow_cash,
      p_bank_name: merged.bank_name,
      p_bank_account_number: merged.bank_account_number,
      p_bank_account_holder: merged.bank_account_holder,
      p_payment_instructions: merged.payment_instructions,
    });

    if (error) return { data: null, error: sanitizeErrorMessage(error) };
    broadcastRealtimeEvent('settings_changed');
    return { data: data as BusinessSettings, error: null };
  } catch (err) {
    return { data: null, error: sanitizeErrorMessage(err) };
  }
}

export async function fetchAdminLogs(): Promise<{ data: AdminLog[]; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { data: readLocal<AdminLog[]>(LS_ADMIN_LOGS, []), error: null };
  }

  try {
    const { data, error } = await supabase.rpc('admin_fetch_logs', {
      p_token: getAdminToken(),
    });

    if (error) return { data: [], error: sanitizeErrorMessage(error) };
    return { data: (Array.isArray(data) ? data : []) as AdminLog[], error: null };
  } catch (err) {
    return { data: [], error: sanitizeErrorMessage(err) };
  }
}

// ============================================================================
// 5. REALTIME SYNCHRONIZATION (Supabase Realtime + Reconnect + Fallback)
// ============================================================================
export function subscribeToCleanHomeRealtime(options: {
  channelKey: string;
  customerId?: string;
  onSync: (reason: string) => void;
}): () => void {
  const { channelKey, customerId, onSync } = options;

  if (!isSupabaseConfigured) {
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel(REALTIME_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        onSync(ev.data?.event || 'realtime_update');
      };
    }
    const handleLocalEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      onSync(detail?.event || 'realtime_update');
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key && e.key.startsWith('cleanhome_v2_')) {
        onSync('storage_sync');
      }
    };
    window.addEventListener('cleanhome:realtime', handleLocalEvent);
    window.addEventListener('storage', handleStorage);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('cleanhome:realtime', handleLocalEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }

  // Local same-browser cross-tab bus (instant sync when testing Customer & Admin in 2 tabs)
  let bc: BroadcastChannel | null = null;
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    bc = new BroadcastChannel(REALTIME_CHANNEL_NAME);
    bc.onmessage = (ev) => {
      onSync(ev.data?.event || 'realtime_update');
    };
  }
  const handleLocalEvent = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    onSync(detail?.event || 'realtime_update');
  };
  window.addEventListener('cleanhome:realtime', handleLocalEvent);

  // Register listener on the singleton Supabase Realtime Broadcast channel (instant cross-device sync)
  ensureSharedBroadcastChannel();
  remoteBroadcastListeners.add(onSync);

  const filterClause = customerId ? `customer_id=eq.${customerId}` : undefined;
  const channel = supabase
    .channel(`cleanhome-${channelKey}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'bookings',
        ...(filterClause ? { filter: filterClause } : {}),
      },
      (payload) => onSync(payload.eventType === 'INSERT' ? 'booking_created' : 'booking_updated')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'payments' },
      () => onSync('payment_updated')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'services' },
      () => onSync('services_changed')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'business_settings' },
      () => onSync('settings_changed')
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onSync('reconnect_refetch');
      }
    });

  // Visibility-aware background safety-net sync (8s interval only when tab is active)
  const pollInterval = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      onSync('periodic_sync');
    }
  }, 8000);

  // Refetch immediately when connection or browser tab returns to focus
  const handleOnlineOrVisible = () => {
    if (document.visibilityState === 'visible') {
      onSync('visibility_refetch');
    }
  };
  window.addEventListener('online', handleOnlineOrVisible);
  document.addEventListener('visibilitychange', handleOnlineOrVisible);

  return () => {
    if (bc) bc.close();
    window.removeEventListener('cleanhome:realtime', handleLocalEvent);
    remoteBroadcastListeners.delete(onSync);
    window.clearInterval(pollInterval);
    supabase.removeChannel(channel);
    window.removeEventListener('online', handleOnlineOrVisible);
    document.removeEventListener('visibilitychange', handleOnlineOrVisible);
  };
}
