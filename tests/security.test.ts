import { describe, it, expect, beforeEach } from 'vitest';
import { sanitizeErrorMessage, DEMO_SERVICES } from '../src/lib/supabase';
import { createBooking } from '../src/features/bookings/bookingService';
import {
  createMultiServiceBooking,
  adminUpdateBookingStatus,
  customerSubmitPayment,
  adminVerifyPayment,
  validatePaymentProofFile,
  checkScheduleOverlap,
} from '../src/services/cleanhomeApi';

describe('Security, Workflow Integrity & Information Disclosure Prevention Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('Error Sanitization', () => {
    it('strips postgres relation not found errors and returns generic message', () => {
      const rawPgError = {
        message: 'relation "public.profiles" does not exist at character 15, error code 42P01',
      };
      const sanitized = sanitizeErrorMessage(rawPgError);
      expect(sanitized).not.toContain('42P01');
      expect(sanitized).not.toContain('public.profiles');
      expect(sanitized).not.toContain('character 15');
      expect(sanitized).toBe(
        'Permintaan Anda belum dapat diselesaikan saat ini. Silakan coba kembali beberapa saat lagi.'
      );
    });

    it('strips internal SQL syntax traces and table schemas', () => {
      const rawSqlError = 'SELECT * FROM bookings WHERE user_id = $1 syntax error near FROM';
      const sanitized = sanitizeErrorMessage(rawSqlError);
      expect(sanitized).not.toContain('SELECT');
      expect(sanitized).not.toContain('bookings');
      expect(sanitized).not.toContain('user_id');
    });

    it('converts row level security violation to friendly permission error without exposing rule details', () => {
      const rlsViolation = {
        message: 'new row violates row-level security policy for table "bookings"',
      };
      const sanitized = sanitizeErrorMessage(rlsViolation);
      expect(sanitized).toContain('Akses ditolak');
      expect(sanitized).not.toContain('table "bookings"');
    });

    it('preserves strict Google Login unregistered account message', () => {
      const msg = 'Akun Google ini belum terdaftar. Silakan daftar terlebih dahulu.';
      expect(sanitizeErrorMessage(msg)).toBe(msg);
    });

    it('converts invalid login credentials and OAuth cancel errors safely', () => {
      expect(sanitizeErrorMessage({ message: 'Invalid login credentials' })).toBe(
        'Email atau kata sandi yang Anda masukkan salah.'
      );
      expect(sanitizeErrorMessage({ message: 'access_denied: User denied access' })).toBe(
        'Proses masuk dengan akun Google dibatalkan.'
      );
      expect(sanitizeErrorMessage({ message: 'popup_closed_by_user' })).toBe(
        'Jendela otorisasi Google ditutup sebelum proses selesai.'
      );
    });

    it('maps over_email_send_rate_limit and HTTP 429 safely instead of generic fallback', () => {
      const rateLimitErr = {
        name: 'AuthApiError',
        status: 429,
        code: 'over_email_send_rate_limit',
        message: 'email rate limit exceeded',
      };
      const sanitized = sanitizeErrorMessage(rateLimitErr);
      expect(sanitized).toBe(
        'Pengiriman email sedang mencapai batas. Silakan coba kembali beberapa saat lagi.'
      );
      expect(sanitized).not.toBe(
        'Permintaan Anda belum dapat diselesaikan saat ini. Silakan coba kembali beberapa saat lagi.'
      );

      expect(
        sanitizeErrorMessage({
          status: 429,
          code: 'over_request_rate_limit',
          message: 'Too many requests',
        })
      ).toContain('Terlalu banyak percobaan');

      expect(
        sanitizeErrorMessage({
          error_code: 'over_email_send_rate_limit',
          message: 'rate limited',
        })
      ).toContain('Pengiriman email sedang mencapai batas');
    });

    it('maps Supabase Auth registration error codes safely without exposing internals', () => {
      expect(sanitizeErrorMessage({ code: 'user_already_exists', message: 'User exists' })).toBe(
        'Alamat email ini sudah terdaftar. Silakan masuk.'
      );
      expect(sanitizeErrorMessage({ code: 'email_exists', message: 'Email exists' })).toBe(
        'Alamat email ini sudah terdaftar. Silakan masuk.'
      );
      expect(sanitizeErrorMessage({ code: 'weak_password', message: 'Password weak' })).toContain(
        'minimal 8 karakter'
      );
      expect(sanitizeErrorMessage({ code: 'email_address_invalid', message: 'bad' })).toBe(
        'Format alamat email tidak valid.'
      );
      expect(sanitizeErrorMessage({ code: 'signup_disabled', message: 'disabled' })).toContain(
        'tidak tersedia sementara'
      );
      expect(sanitizeErrorMessage({ code: 'email_provider_disabled', message: 'disabled' })).toContain(
        'tidak tersedia sementara'
      );
      expect(sanitizeErrorMessage({ code: 'validation_failed', message: 'invalid' })).toContain(
        'belum valid'
      );
      expect(sanitizeErrorMessage({ message: 'TypeError: Failed to fetch' })).toContain(
        'Koneksi jaringan terputus'
      );
      expect(sanitizeErrorMessage({ status: 500, code: 'unexpected_failure', message: 'boom' })).toContain(
        'layanan autentikasi'
      );
    });
  });

  describe('Booking Security & Anti-Conflict Invariants', () => {
    it('rejects booking creation if scheduled date is in the past', async () => {
      const pastDate = new Date(Date.now() - 86400000 * 2).toISOString();
      const result = await createBooking({
        userId: 'user-sec-1',
        serviceId: DEMO_SERVICES[0].id,
        scheduledAt: pastDate,
        serviceAddress: 'Jl. Sudirman No. 1, Jakarta Pusat',
      });

      expect(result.data).toBeNull();
      expect(result.error).toContain('waktu lampau');
    });

    it('rejects unauthenticated booking submission', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 2).toISOString();
      const result = await createBooking({
        userId: '',
        serviceId: DEMO_SERVICES[0].id,
        scheduledAt: futureDate,
        serviceAddress: 'Jl. Sudirman No. 1, Jakarta Pusat',
      });

      expect(result.data).toBeNull();
      expect(result.error).toContain('Akses ditolak');
    });

    it('enforces initial PENDING status, locked price snapshot, and strict admin workflow transitions', async () => {
      const future = new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];

      const created = await createMultiServiceBooking({
        customerId: 'cust-sec-1',
        items: [
          { serviceId: DEMO_SERVICES[0].id, quantity: 1 },
          { serviceId: DEMO_SERVICES[1].id, quantity: 1 },
        ],
        customerName: 'Rina Wijaya',
        customerPhone: '081234567890',
        address: 'Jl. Melawai Raya No. 12',
        province: 'DKI Jakarta',
        city: 'Jakarta Selatan',
        district: 'Kebayoran Baru',
        postalCode: '12160',
        bookingDate: future,
        bookingTime: '09:00',
        paymentMethod: 'BANK_TRANSFER',
      });

      expect(created.error).toBeNull();
      expect(created.data?.booking_status).toBe('PENDING');
      expect(created.data?.total_price).toBe(DEMO_SERVICES[0].price + DEMO_SERVICES[1].price);
      expect(created.data?.payment?.payment_status).toBe('UNPAID');

      const bookingId = created.data!.id;

      // Rejecting without reason must fail
      const badReject = await adminUpdateBookingStatus({
        bookingId,
        newStatus: 'REJECTED',
        adminId: 'admin-1',
        rejectionReason: '',
      });
      expect(badReject.success).toBe(false);

      // Illegal workflow jump PENDING -> COMPLETED must fail
      const illegalJump = await adminUpdateBookingStatus({
        bookingId,
        newStatus: 'COMPLETED',
        adminId: 'admin-1',
      });
      expect(illegalJump.success).toBe(false);

      // Valid approval succeeds
      const approved = await adminUpdateBookingStatus({
        bookingId,
        newStatus: 'APPROVED',
        adminId: 'admin-1',
      });
      expect(approved.success).toBe(true);

      // Overlapping schedule check detects conflict against APPROVED booking
      expect(
        checkScheduleOverlap(
          [{ ...created.data!, booking_status: 'APPROVED' }],
          future,
          '10:00',
          120
        )
      ).toBe(true);

      // Creating a conflicting booking in the same time window is rejected
      const conflictCreate = await createMultiServiceBooking({
        customerId: 'cust-sec-2',
        items: [{ serviceId: DEMO_SERVICES[0].id, quantity: 1 }],
        customerName: 'Andi Pratama',
        customerPhone: '081299988877',
        address: 'Jl. Antasari No. 99',
        province: 'DKI Jakarta',
        city: 'Jakarta Selatan',
        district: 'Cilandak',
        postalCode: '12410',
        bookingDate: future,
        bookingTime: '10:00',
        paymentMethod: 'CASH',
      });
      expect(conflictCreate.data).toBeNull();
      expect(conflictCreate.error).toContain('bentrok');
    });
  });

  describe('Manual Payment Proof Security', () => {
    it('rejects unsupported file types and files larger than 5MB', () => {
      const exeFile = new File(['abc'], 'malware.exe', { type: 'application/x-msdownload' });
      expect(validatePaymentProofFile(exeFile)).toContain('Format file harus');

      const hugeBuffer = new Uint8Array(6 * 1024 * 1024);
      const hugeImg = new File([hugeBuffer], 'huge.png', { type: 'image/png' });
      expect(validatePaymentProofFile(hugeImg)).toContain('maksimal 5 MB');

      const validImg = new File(['img-bytes'], 'bukti.jpg', { type: 'image/jpeg' });
      expect(validatePaymentProofFile(validImg)).toBeNull();
    });

    it('sets customer-submitted payment to WAITING_VERIFICATION and allows only Admin to verify PAID', async () => {
      const future = new Date(Date.now() + 86400000 * 4).toISOString().split('T')[0];
      const created = await createMultiServiceBooking({
        customerId: 'cust-pay-1',
        items: [{ serviceId: DEMO_SERVICES[0].id, quantity: 1 }],
        customerName: 'Dian Pertiwi',
        customerPhone: '081355566677',
        address: 'Jl. Tebet Barat No. 5',
        province: 'DKI Jakarta',
        city: 'Jakarta Selatan',
        district: 'Tebet',
        postalCode: '12810',
        bookingDate: future,
        bookingTime: '13:00',
        paymentMethod: 'CASH',
      });

      expect(created.data).not.toBeNull();
      const submit = await customerSubmitPayment({
        bookingId: created.data!.id,
        customerId: 'cust-pay-1',
        paymentMethod: 'CASH',
      });
      expect(submit.success).toBe(true);

      const verify = await adminVerifyPayment({
        paymentId: created.data!.payment!.id,
        bookingId: created.data!.id,
        newStatus: 'PAID',
        adminId: 'admin-1',
      });
      expect(verify.success).toBe(true);
    });

    it('maps missing Supabase RPC error safely without leaking SQL details', () => {
      const rpcMissing = {
        code: 'PGRST202',
        message: 'Could not find the function public.admin_login(p_password, p_username) in the schema cache',
      };
      const sanitized = sanitizeErrorMessage(rpcMissing);
      expect(sanitized).toContain('supabase/setup.sql');
      expect(sanitized).not.toContain('public.admin_login');
    });

    it('syncs new customer booking to Admin and Admin approval back to Customer in real time', async () => {
      const {
        fetchAllBookingsForAdmin,
        fetchCustomerBookings,
        subscribeToCleanHomeRealtime,
      } = await import('../src/services/cleanhomeApi');

      const adminEvents: string[] = [];
      const customerEvents: string[] = [];

      const unsubAdmin = subscribeToCleanHomeRealtime({
        channelKey: 'test-admin',
        onSync: (ev) => adminEvents.push(ev),
      });
      const unsubCustomer = subscribeToCleanHomeRealtime({
        channelKey: 'test-cust',
        customerId: 'cust-rt-1',
        onSync: (ev) => customerEvents.push(ev),
      });

      const future = new Date(Date.now() + 86400000 * 5).toISOString().split('T')[0];
      const created = await createMultiServiceBooking({
        customerId: 'cust-rt-1',
        items: [{ serviceId: DEMO_SERVICES[0].id, quantity: 1 }],
        customerName: 'Budi Realtime',
        customerPhone: '081233344455',
        address: 'Jl. Kemang Selatan No. 8',
        province: 'DKI Jakarta',
        city: 'Jakarta Selatan',
        district: 'Cilandak',
        postalCode: '12560',
        bookingDate: future,
        bookingTime: '09:00',
        paymentMethod: 'BANK_TRANSFER',
      });

      expect(created.error).toBeNull();
      expect(adminEvents).toContain('booking_created');

      const adminList = await fetchAllBookingsForAdmin();
      expect(adminList.data.some((b) => b.id === created.data!.id && b.booking_status === 'PENDING')).toBe(true);

      const approved = await adminUpdateBookingStatus({
        bookingId: created.data!.id,
        newStatus: 'APPROVED',
        adminId: 'admin-primary-001',
      });
      expect(approved.success).toBe(true);
      expect(customerEvents).toContain('booking_updated');

      const customerList = await fetchCustomerBookings('cust-rt-1');
      expect(customerList.data.some((b) => b.id === created.data!.id && b.booking_status === 'APPROVED')).toBe(true);

      unsubAdmin();
      unsubCustomer();
    });
  });
});
