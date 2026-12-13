import { apiRequest } from './apiClient';
import type { BookingHistoryItem, BookingRecord } from '../types/booking';

interface BookingResponseData {
  booking: BookingRecord;
}

interface BookingsListResponseData {
  bookings: BookingHistoryItem[];
}

export const bookingService = {
  async bookEvent(token: string, eventId: number, tickets: number): Promise<BookingRecord> {
    const data = await apiRequest<BookingResponseData>(`/events/${eventId}/book`, {
      method: 'POST',
      token,
      body: { tickets },
    });
    return data.booking;
  },

  async getMyBookings(token: string): Promise<BookingHistoryItem[]> {
    const data = await apiRequest<BookingsListResponseData>('/bookings/me', {
      method: 'GET',
      token,
    });
    return data.bookings;
  },

  async cancelBooking(token: string, bookingId: number): Promise<BookingRecord> {
    const data = await apiRequest<BookingResponseData>(`/bookings/${bookingId}/cancel`, {
      method: 'POST',
      token,
    });
    return data.booking;
  },
};
