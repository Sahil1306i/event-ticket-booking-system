import { apiRequest } from './apiClient';
import type { EventItem, EventSearchFilters } from '../types/event';

interface EventsResponseData {
  events: EventItem[];
}

export const eventService = {
  async listUpcoming(token: string, signal?: AbortSignal): Promise<EventItem[]> {
    const data = await apiRequest<EventsResponseData>('/events', {
      method: 'GET',
      token,
      ...(signal ? { signal } : {}),
    });
    return data.events;
  },

  async search(
    token: string,
    filters: EventSearchFilters,
    signal?: AbortSignal
  ): Promise<EventItem[]> {
    const params = new URLSearchParams();
    if (filters.name) params.set('name', filters.name);
    if (filters.venue) params.set('venue', filters.venue);
    if (filters.category) params.set('category', filters.category);
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.minPrice !== undefined) params.set('minPrice', String(filters.minPrice));
    if (filters.maxPrice !== undefined) params.set('maxPrice', String(filters.maxPrice));

    const queryString = params.toString();
    const path = queryString ? `/events/search?${queryString}` : '/events/search';
    const data = await apiRequest<EventsResponseData>(path, {
      method: 'GET',
      token,
      ...(signal ? { signal } : {}),
    });
    return data.events;
  },
};
