import type { EventItem } from '../../types/event';

export interface BookTicketsModalProps {
  event: EventItem | null;
  onClose: () => void;
  onBookingSuccess: () => void;
  onInventoryChanged: () => void;
}

export function BookTicketsModal(_props: BookTicketsModalProps) {
  return null;
}
