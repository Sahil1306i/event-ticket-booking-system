import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AdminEventsPage } from '../pages/AdminEventsPage';

describe('Administrator Event Management Dashboard', () => {
  const fetchMock = vi.fn();

  const existingEvent = {
    id: 1,
    eventCode: 'EVT-CONF-1',
    name: 'Cloud Engineering Summit',
    venue: 'Bengaluru Expo',
    category: 'Technology',
    eventDatetime: '2099-12-25T18:00:00.000Z',
    ticketPrice: 125000,
    availableSeats: 80,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.sessionStorage.setItem('evently_auth_token', 'admin-token');
    window.sessionStorage.setItem(
      'evently_auth_user',
      JSON.stringify({
        id: 1,
        name: 'Admin User',
        email: 'admin@example.com',
        role: 'ADMIN',
        createdAt: '2026-12-01T00:00:00.000Z',
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderAdminPage() {
    return render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <AdminEventsPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('displays upcoming event management table and validates create event form client-side', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { events: [existingEvent] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderAdminPage();

    expect(await screen.findByText('EVT-CONF-1')).toBeInTheDocument();
    expect(screen.getByText('Cloud Engineering Summit')).toBeInTheDocument();
    expect(screen.getByText('₹1,250')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /create event/i }));
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: /save event/i }));

    expect(await within(dialog).findByText(/event code is required/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('creates a new event converting rupees to integer paise and refreshes table', async () => {
    const user = userEvent.setup();
    const createdEvent = {
      ...existingEvent,
      id: 2,
      eventCode: 'EVT-JAZZ-2',
      name: 'Acoustic Night',
      venue: 'Music Academy',
      category: 'Music',
      ticketPrice: 49950,
      availableSeats: 60,
    };

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [existingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { event: createdEvent } }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: { events: [existingEvent, createdEvent] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderAdminPage();
    await screen.findByText('EVT-CONF-1');

    await user.click(screen.getByRole('button', { name: /create event/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/event code/i), 'evt-jazz-2');
    await user.type(within(dialog).getByLabelText(/event name/i), 'Acoustic Night');
    await user.type(within(dialog).getByLabelText(/venue/i), 'Music Academy');
    await user.type(within(dialog).getByLabelText(/category/i), 'Music');
    await user.type(within(dialog).getByLabelText(/date and time/i), '2099-12-26T19:00');
    await user.type(within(dialog).getByLabelText(/ticket price/i), '499.50');
    await user.type(within(dialog).getByLabelText(/available seats/i), '60');

    await user.click(within(dialog).getByRole('button', { name: /save event/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    const postBody = JSON.parse(String(fetchMock.mock.calls[1]![1]!.body)) as {
      eventCode: string;
      ticketPrice: number;
      availableSeats: number;
      eventDatetime: string;
    };
    expect(postBody.eventCode).toBe('EVT-JAZZ-2');
    expect(postBody.ticketPrice).toBe(49950);
    expect(postBody.availableSeats).toBe(60);
    expect(postBody.eventDatetime).toMatch(/Z$/);
    expect(await screen.findByText('Acoustic Night')).toBeInTheDocument();
  });

  it('edits an event and surfaces backend booking-restriction conflict errors', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [existingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Cannot directly replace available seats when bookings exist',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderAdminPage();
    await screen.findByText('EVT-CONF-1');

    await user.click(screen.getByRole('button', { name: /edit/i }));
    const dialog = await screen.findByRole('dialog');

    const seatsInput = within(dialog).getByLabelText(/available seats/i);
    await user.clear(seatsInput);
    await user.type(seatsInput, '200');
    await user.click(within(dialog).getByRole('button', { name: /save event/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Cannot directly replace available seats when bookings exist'
    );
  });

  it('adds seats through the dedicated Add Seats dialog and refreshes inventory', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [existingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { event: { ...existingEvent, availableSeats: 110 } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { events: [{ ...existingEvent, availableSeats: 110 }] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderAdminPage();
    await screen.findByText('EVT-CONF-1');

    await user.click(screen.getByRole('button', { name: /add seats/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/seats to add/i), '30');
    await user.click(within(dialog).getByRole('button', { name: /confirm add seats/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(String(fetchMock.mock.calls[1]![0])).toContain('/events/1/add-seats');
    expect(await screen.findByText('110')).toBeInTheDocument();
  });

  it('confirms deletion and displays backend 409 error when event has bookings', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [existingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Cannot delete event with existing bookings',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderAdminPage();
    await screen.findByText('EVT-CONF-1');

    await user.click(screen.getByRole('button', { name: /delete/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /delete event/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Cannot delete event with existing bookings'
    );
  });
});
