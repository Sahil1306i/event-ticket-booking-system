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

export interface EventSearchFilters {
  nowIso: string;
  name?: string | undefined;
  venue?: string | undefined;
  category?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
}
