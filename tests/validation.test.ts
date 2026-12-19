import { describe, it, expect } from 'vitest';
import {
  registerSchema,
  loginSchema,
  adminLoginSchema,
  adminUsernameSchema,
  adminPasswordSchema,
  multiBookingSchema,
  bookingSchema,
  serviceSchema,
  profileSchema,
  forgotPasswordSchema,
  rejectReasonSchema,
} from '../src/schemas';

describe('CleanHome Form Validation Schemas', () => {
  describe('registerSchema', () => {
    it('validates valid customer registration data including Indonesian phone', () => {
      const valid = {
        fullName: 'Budi Santoso',
        email: 'budi@example.com',
        phone: '081234567890',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      };
      const result = registerSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('rejects invalid phone number', () => {
      const invalid = {
        fullName: 'Budi Santoso',
        email: 'budi@example.com',
        phone: '12345',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      };
      expect(registerSchema.safeParse(invalid).success).toBe(false);
    });

    it('rejects mismatched passwords', () => {
      const invalid = {
        fullName: 'Budi Santoso',
        email: 'budi@example.com',
        phone: '081234567890',
        password: 'Password123',
        confirmPassword: 'DifferentPassword456',
        termsAccepted: true,
      };
      const result = registerSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Konfirmasi kata sandi');
      }
    });

    it('rejects passwords under 8 characters or missing numbers', () => {
      expect(
        registerSchema.safeParse({
          fullName: 'Budi Santoso',
          email: 'budi@example.com',
          phone: '081234567890',
          password: 'Pass1',
          confirmPassword: 'Pass1',
          termsAccepted: true,
        }).success
      ).toBe(false);

      expect(
        registerSchema.safeParse({
          fullName: 'Budi Santoso',
          email: 'budi@example.com',
          phone: '081234567890',
          password: 'PasswordOnly',
          confirmPassword: 'PasswordOnly',
          termsAccepted: true,
        }).success
      ).toBe(false);
    });

    it('rejects when terms are not accepted', () => {
      const invalid = {
        fullName: 'Budi Santoso',
        email: 'budi@example.com',
        phone: '081234567890',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: false,
      };
      expect(registerSchema.safeParse(invalid).success).toBe(false);
    });
  });

  describe('loginSchema & admin schemas', () => {
    it('validates login credentials with optional rememberMe', () => {
      expect(
        loginSchema.safeParse({ email: 'pelanggan@cleanhome.id', password: 'Password123', rememberMe: true })
          .success
      ).toBe(true);
    });

    it('validates admin login and username/password update schemas', () => {
      expect(adminLoginSchema.safeParse({ username: 'admin.utama', password: 'Secret123' }).success).toBe(
        true
      );
      expect(
        adminUsernameSchema.safeParse({
          newUsername: 'pengelola.cleanhome',
          currentPassword: 'Secret123',
        }).success
      ).toBe(true);
      expect(
        adminUsernameSchema.safeParse({
          newUsername: 'adm',
          currentPassword: 'Secret123',
        }).success
      ).toBe(true);
      expect(
        adminUsernameSchema.safeParse({
          newUsername: 'ab',
          currentPassword: 'Secret123',
        }).success
      ).toBe(false);
      expect(
        adminPasswordSchema.safeParse({
          currentPassword: 'OldPassword1',
          newPassword: 'NewPassword2',
          confirmNewPassword: 'NewPassword2',
        }).success
      ).toBe(true);
    });
  });

  describe('multiBookingSchema', () => {
    it('accepts valid multi-service booking with full Indonesian address', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 2);
      const result = multiBookingSchema.safeParse({
        items: [
          { serviceId: 'srv-1', quantity: 1 },
          { serviceId: 'srv-2', quantity: 2 },
        ],
        customerName: 'Siti Rahmawati',
        customerPhone: '081234567890',
        address: 'Jl. Kemang Raya No. 10, RT 02 RW 05',
        province: 'DKI Jakarta',
        city: 'Jakarta Selatan',
        district: 'Mampang Prapatan',
        postalCode: '12730',
        bookingDate: tomorrow.toISOString().split('T')[0],
        bookingTime: '09:00',
        notes: 'Mohon bawa cairan ramah hewan peliharaan',
        paymentMethod: 'BANK_TRANSFER',
        agreementConfirmed: true,
      });
      expect(result.success).toBe(true);
    });

    it('rejects empty service selection and invalid postal code', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 2);
      expect(
        multiBookingSchema.safeParse({
          items: [],
          customerName: 'Siti',
          customerPhone: '081234567890',
          address: 'Jl. Kemang Raya No. 10',
          province: 'DKI Jakarta',
          city: 'Jakarta Selatan',
          district: 'Mampang Prapatan',
          postalCode: '123',
          bookingDate: tomorrow.toISOString().split('T')[0],
          bookingTime: '09:00',
          paymentMethod: 'CASH',
          agreementConfirmed: true,
        }).success
      ).toBe(false);
    });
  });

  describe('bookingSchema (legacy compatibility)', () => {
    it('accepts valid future booking date and rejects past date', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 2);
      expect(
        bookingSchema.safeParse({
          serviceId: 'service-123',
          scheduledDate: tomorrow.toISOString().split('T')[0],
          scheduledTime: '09:00',
          serviceAddress: 'Jl. Kemang Raya No. 10, Jakarta Selatan',
          notes: 'Pintu gerbang hitam',
        }).success
      ).toBe(true);

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 3);
      const pastResult = bookingSchema.safeParse({
        serviceId: 'service-123',
        scheduledDate: yesterday.toISOString().split('T')[0],
        scheduledTime: '09:00',
        serviceAddress: 'Jl. Kemang Raya No. 10, Jakarta Selatan',
        notes: '',
      });
      expect(pastResult.success).toBe(false);
    });
  });

  describe('serviceSchema, profileSchema, rejectReasonSchema & forgotPasswordSchema', () => {
    it('validates service CRUD payload', () => {
      expect(
        serviceSchema.safeParse({
          name: 'Pembersihan Rumah Standar',
          description: 'Pembersihan lantai, permukaan perabot, dan pembuangan sampah menyeluruh.',
          price: 150000,
          duration_minutes: 120,
          category: 'residential',
          image_url: '/assets/aistudio/Pembersihan_Rumah_Standar_b062651e.jpg',
          is_active: true,
        }).success
      ).toBe(true);

      expect(
        serviceSchema.safeParse({
          name: 'AB',
          description: 'pendek',
          price: 1000,
          duration_minutes: 10,
          category: '',
          is_active: true,
        }).success
      ).toBe(false);
    });

    it('validates profile, reject reason, and forgot password schemas', () => {
      expect(
        profileSchema.safeParse({
          fullName: 'Ahmad Dahlan',
          phone: '+62 811-2233-4455',
          address: 'Jl. Senopati No. 8, Kebayoran Baru, Jakarta Selatan',
        }).success
      ).toBe(true);
      expect(rejectReasonSchema.safeParse({ reason: 'Jadwal sudah penuh' }).success).toBe(true);
      expect(rejectReasonSchema.safeParse({ reason: 'No' }).success).toBe(false);
      expect(forgotPasswordSchema.safeParse({ email: 'valid@cleanhome.id' }).success).toBe(true);
      expect(forgotPasswordSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
    });
  });
});
