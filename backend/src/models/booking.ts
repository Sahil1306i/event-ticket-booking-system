export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface Booking {
  id: number;
  userId: number;
  eventId: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
}

export interface CreateBookingInput {
  userId: number;
  eventId: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
}

export interface BookingEventSummary {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDatetime: string;
}

export interface BookingWithEvent extends Booking {
  event: BookingEventSummary;
}

export interface BookingHistoryItem extends BookingWithEvent {
  canCancel: boolean;
}
