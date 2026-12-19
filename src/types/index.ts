export type UserRole = 'customer' | 'admin';

export type BookingStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type PaymentStatus =
  | 'UNPAID'
  | 'WAITING_VERIFICATION'
  | 'PAID'
  | 'REJECTED'
  | 'REFUNDED';

export type PaymentMethod = 'BANK_TRANSFER' | 'CASH';

export type PaymentPolicy = 'FLEXIBLE' | 'BEFORE_APPROVAL' | 'AFTER_APPROVAL';

export interface Profile {
  id: string;
  email?: string | null;
  full_name: string;
  username: string | null;
  phone: string | null;
  address: string | null;
  avatar_url?: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  image_url: string | null;
  category: string;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BookingItem {
  id: string;
  booking_id: string;
  service_id: string;
  service_name_snapshot: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  created_at: string;
}

export interface Payment {
  id: string;
  booking_id: string;
  amount: number;
  payment_method: PaymentMethod;
  proof_url: string | null;
  payment_status: PaymentStatus;
  rejection_reason: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingStatusHistory {
  id: string;
  booking_id: string;
  old_status: BookingStatus | null;
  new_status: BookingStatus;
  changed_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface Booking {
  id: string;
  booking_code: string;
  customer_id: string;
  customer_name_snapshot: string;
  customer_phone_snapshot: string;
  address: string;
  province: string;
  city: string;
  district: string;
  postal_code: string;
  latitude: number | null;
  longitude: number | null;
  booking_date: string; // YYYY-MM-DD
  booking_time: string; // HH:MM
  duration_total_minutes: number;
  notes: string | null;
  admin_notes: string | null;
  rejection_reason: string | null;
  total_price: number;
  booking_status: BookingStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  items: BookingItem[];
  payment: Payment | null;
  history: BookingStatusHistory[];
}

export interface AdminLog {
  id: string;
  admin_id: string | null;
  action: string;
  description: string;
  created_at: string;
}

export interface BusinessSettings {
  id: number;
  payment_policy: PaymentPolicy;
  allow_bank_transfer: boolean;
  allow_cash: boolean;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder: string;
  payment_instructions: string;
  updated_at: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface CreateBookingInput {
  customerId: string;
  items: Array<{ serviceId: string; quantity: number }>;
  customerName: string;
  customerPhone: string;
  address: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  bookingDate: string;
  bookingTime: string;
  notes?: string;
  latitude?: number | null;
  longitude?: number | null;
  paymentMethod: PaymentMethod;
}
