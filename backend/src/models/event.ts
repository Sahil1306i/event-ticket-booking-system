export interface Event {
  id: number;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDatetime: string;
  ticketPrice: number;
  availableSeats: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDatetime: string;
  ticketPrice: number;
  availableSeats: number;
}
