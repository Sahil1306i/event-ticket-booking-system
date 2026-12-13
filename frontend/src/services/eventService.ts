import type { EventItem, EventSearchFilters } from '../types/event';

export const eventService = {
  async listUpcoming(_token: string, _signal?: AbortSignal): Promise<EventItem[]> {
    return [];
  },

  async search(
    _token: string,
    _filters: EventSearchFilters,
    _signal?: AbortSignal
  ): Promise<EventItem[]> {
    return [];
  },
};
