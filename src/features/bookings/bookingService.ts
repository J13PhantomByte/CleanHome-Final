import {
  fetchServices,
  fetchCustomerBookings,
  createMultiServiceBooking,
  customerCancelOwnBooking,
} from '../../services/cleanhomeApi';
import { Service, Booking } from '../../types';

/**
 * Fetch all active services available for booking
 */
export async function getActiveServices(): Promise<{ data: Service[]; error: string | null }> {
  return fetchServices(false);
}

/**
 * Fetch bookings belonging strictly to the authenticated customer
 */
export async function getUserBookings(userId: string): Promise<{ data: Booking[]; error: string | null }> {
  return fetchCustomerBookings(userId);
}

/**
 * Backwards-compatible single-service booking creation wrapper
 */
export async function createBooking(params: {
  userId: string;
  serviceId: string;
  scheduledAt: string;
  serviceAddress: string;
  notes?: string;
}): Promise<{ data: Booking | null; error: string | null }> {
  const dt = new Date(params.scheduledAt);
  if (isNaN(dt.getTime())) {
    return { data: null, error: 'Jadwal reservasi tidak valid.' };
  }
  const bookingDate = dt.toISOString().split('T')[0];
  const bookingTime = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

  return createMultiServiceBooking({
    customerId: params.userId,
    items: [{ serviceId: params.serviceId, quantity: 1 }],
    customerName: 'Pelanggan CleanHome',
    customerPhone: '081200000000',
    address: params.serviceAddress,
    province: 'DKI Jakarta',
    city: 'Jakarta Selatan',
    district: 'Kebayoran Baru',
    postalCode: '12160',
    bookingDate,
    bookingTime,
    notes: params.notes,
    paymentMethod: 'BANK_TRANSFER',
  });
}

/**
 * Cancel an active pending booking owned by the customer
 */
export async function cancelBooking(
  bookingId: string,
  userId: string
): Promise<{ success: boolean; error: string | null }> {
  return customerCancelOwnBooking(bookingId, userId);
}
