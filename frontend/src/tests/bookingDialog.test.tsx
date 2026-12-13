import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { EventsPage } from '../pages/EventsPage';

describe('Ticket Booking Dialog', () => {
  const fetchMock = vi.fn();

  const sampleEvent = {
    id: 10,
    eventCode: 'EVT-SHOW-10',
    name: 'Symphony Under Stars',
    venue: 'Chowdiah Hall',
    category: 'Music',
    eventDatetime: '2099-12-25T18:00:00.000Z',
    ticketPrice: 75000,
    availableSeats: 4,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.sessionStorage.setItem('evently_auth_token', 'test-token');
    window.sessionStorage.setItem(
      'evently_auth_user',
      JSON.stringify({
        id: 2,
        name: 'Alice',
        email: 'alice@example.com',
        role: 'USER',
        createdAt: '2026-12-01T00:00:00.000Z',
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/events']}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/events" element={<EventsPage />} />
              <Route path="/bookings" element={<div>My Bookings Destination</div>} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('opens booking dialog, enforces quantity bounds, and updates total price in INR', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { events: [sampleEvent] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderPage();
    await user.click(await screen.findByRole('button', { name: /book now/i }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Symphony Under Stars')).toBeInTheDocument();
    expect(within(dialog).getByTestId('booking-total-price')).toHaveTextContent('₹750');

    const decreaseBtn = screen.getByRole('button', { name: /decrease ticket quantity/i });
    const increaseBtn = screen.getByRole('button', { name: /increase ticket quantity/i });
    const qtyInput = screen.getByRole('spinbutton', { name: /ticket quantity/i }) as HTMLInputElement;

    expect(qtyInput.value).toBe('1');
    expect(decreaseBtn).toBeDisabled();

    await user.click(increaseBtn);
    await user.click(increaseBtn);
    expect(qtyInput.value).toBe('3');
    expect(screen.getByTestId('booking-total-price')).toHaveTextContent('₹2,250');

    await user.click(increaseBtn);
    expect(qtyInput.value).toBe('4');
    expect(increaseBtn).toBeDisabled();
    expect(screen.getByTestId('booking-total-price')).toHaveTextContent('₹3,000');
  });

  it('submits booking, prevents duplicate submissions while pending, refreshes inventory, and navigates to My Bookings', async () => {
    const user = userEvent.setup();
    let resolveBooking!: (value: Response) => void;

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [sampleEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveBooking = resolve;
          })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { events: [{ ...sampleEvent, availableSeats: 2 }] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderPage();
    await user.click(await screen.findByRole('button', { name: /book now/i }));
    await user.click(await screen.findByRole('button', { name: /increase ticket quantity/i }));

    const confirmBtn = screen.getByRole('button', { name: /confirm booking/i });
    await user.click(confirmBtn);
    await user.click(confirmBtn);

    // Only one POST /book request sent while pending
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]![0])).toContain('/events/10/book');

    resolveBooking(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            booking: {
              id: 55,
              userId: 2,
              eventId: 10,
              tickets: 2,
              totalPrice: 150000,
              bookedAt: '2026-12-15T12:00:00.000Z',
              status: 'CONFIRMED',
            },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    expect(await screen.findByText(/booking confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/#55/)).toBeInTheDocument();
    expect(await screen.findByText('2 seats left')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /view my bookings/i }));
    expect(await screen.findByText('My Bookings Destination')).toBeInTheDocument();
  });

  it('shows backend conflict error and refreshes event inventory when booking fails', async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [sampleEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, message: 'Insufficient available seats' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { events: [{ ...sampleEvent, availableSeats: 1 }] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderPage();
    await user.click(await screen.findByRole('button', { name: /book now/i }));
    await user.click(await screen.findByRole('button', { name: /confirm booking/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Insufficient available seats');
    await waitFor(() => {
      expect(screen.getAllByText('1 seats left').length).toBeGreaterThanOrEqual(1);
    });
  });
});
