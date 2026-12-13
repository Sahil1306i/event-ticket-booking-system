import { apiRequest } from './apiClient';
import type { BookingRecord } from '../types/booking';

interface BookingResponseData {
  booking: BookingRecord;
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
};
