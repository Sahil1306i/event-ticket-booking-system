export interface EventItem {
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

export interface EventMutationPayload {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDatetime: string;
  ticketPrice: number;
  availableSeats: number;
}

export interface EventSearchFilters {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: number;
  maxPrice?: number;
}
