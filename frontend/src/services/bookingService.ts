import type { BookingRecord } from '../types/booking';

export const bookingService = {
  async bookEvent(_token: string, _eventId: number, _tickets: number): Promise<BookingRecord> {
    throw new Error('Not implemented');
  },
};
