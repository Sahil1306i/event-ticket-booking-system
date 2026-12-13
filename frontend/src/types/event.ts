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

export interface EventFilterFormValues {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPriceRupees: string;
  maxPriceRupees: string;
}

export const EMPTY_EVENT_FILTERS: EventFilterFormValues = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPriceRupees: '',
  maxPriceRupees: '',
};
