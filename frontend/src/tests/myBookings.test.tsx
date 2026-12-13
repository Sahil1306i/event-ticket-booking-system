import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { MyBookingsPage } from '../pages/MyBookingsPage';

describe('My Bookings Page and Cancellation Flow', () => {
  const fetchMock = vi.fn();

  const confirmedUpcoming = {
    id: 101,
    userId: 2,
    eventId: 10,
    tickets: 2,
    totalPrice: 99800,
    bookedAt: '2026-12-10T10:00:00.000Z',
    status: 'CONFIRMED',
    canCancel: true,
    event: {
      eventCode: 'EVT-UP-1',
      name: 'Indie Jazz Evening',
      venue: 'Blue Note Hall',
      category: 'Music',
      eventDatetime: '2099-12-25T18:00:00.000Z',
    },
  };

  const confirmedStarted = {
    id: 102,
    userId: 2,
    eventId: 11,
    tickets: 1,
    totalPrice: 50000,
    bookedAt: '2026-12-09T10:00:00.000Z',
    status: 'CONFIRMED',
    canCancel: true, // even if stale true, eventDatetime is in the past!
    event: {
      eventCode: 'EVT-STARTED',
      name: 'Started Workshop',
      venue: 'Studio B',
      category: 'Workshops',
      eventDatetime: '2020-01-01T10:00:00.000Z',
    },
  };

  const cancelledBooking = {
    id: 103,
    userId: 2,
    eventId: 12,
    tickets: 3,
    totalPrice: 150000,
    bookedAt: '2026-12-08T10:00:00.000Z',
    status: 'CANCELLED',
    canCancel: false,
    event: {
      eventCode: 'EVT-CANC',
      name: 'Cancelled Comedy Night',
      venue: 'Laugh Club',
      category: 'Theatre',
      eventDatetime: '2099-12-29T20:00:00.000Z',
    },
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
      <MemoryRouter initialEntries={['/bookings']}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/bookings" element={<MyBookingsPage />} />
              <Route path="/events" element={<div>Explore Events Destination</div>} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('displays booking history with status, event details, INR price, and client-side status filters', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: { bookings: [confirmedUpcoming, confirmedStarted, cancelledBooking] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderPage();

    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();
    expect(screen.getByText('Started Workshop')).toBeInTheDocument();
    expect(screen.getByText('Cancelled Comedy Night')).toBeInTheDocument();
    expect(screen.getByText('#101')).toBeInTheDocument();
    expect(screen.getByText('₹998')).toBeInTheDocument();

    // Only confirmedUpcoming should have an active Cancel Booking button
    const cancelButtons = screen.getAllByRole('button', { name: /cancel booking/i });
    expect(cancelButtons).toHaveLength(1);

    // Client-side filter to Cancelled
    await user.click(screen.getByRole('button', { name: /^cancelled/i }));
    expect(screen.queryByText('Indie Jazz Evening')).not.toBeInTheDocument();
    expect(screen.getByText('Cancelled Comedy Night')).toBeInTheDocument();

    // Back to All without making extra API calls
    await user.click(screen.getByRole('button', { name: /^all/i }));
    expect(screen.getByText('Indie Jazz Evening')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('confirms cancellation in a dialog, calls POST /bookings/:id/cancel, and refreshes bookings', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: { bookings: [confirmedUpcoming] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              booking: {
                id: 101,
                userId: 2,
                eventId: 10,
                tickets: 2,
                totalPrice: 99800,
                bookedAt: '2026-12-10T10:00:00.000Z',
                status: 'CANCELLED',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              bookings: [{ ...confirmedUpcoming, status: 'CANCELLED', canCancel: false }],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderPage();
    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/seats will be returned/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(String(fetchMock.mock.calls[1]![0])).toContain('/bookings/101/cancel');
    expect(await screen.findByText('CANCELLED')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
  });

  it('handles failed cancellation requests gracefully with an error message', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: { bookings: [confirmedUpcoming] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Cannot cancel booking after the event has started',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderPage();
    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));
    await user.click(await screen.findByRole('button', { name: /confirm cancellation/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot cancel booking after the event has started'
    );
  });

  it('renders a helpful empty state with navigation to /events when user has no bookings', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { bookings: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderPage();

    expect(await screen.findByText(/no bookings yet/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /explore events/i }));
    expect(await screen.findByText('Explore Events Destination')).toBeInTheDocument();
  });
});
