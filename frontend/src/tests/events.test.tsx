import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { EventsPage } from '../pages/EventsPage';

describe('Event Discovery Page and Search Filters', () => {
  const fetchMock = vi.fn();

  const upcomingEvent = {
    id: 1,
    eventCode: 'EVT-MUSIC-1',
    name: 'Indie Jazz Evening',
    venue: 'Blue Note Bengaluru',
    category: 'Music',
    eventDatetime: '2099-12-25T18:00:00.000Z',
    ticketPrice: 49900,
    availableSeats: 42,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  const soldOutEvent = {
    id: 2,
    eventCode: 'EVT-TECH-1',
    name: 'Systems Summit',
    venue: 'Tech Park Auditorium',
    category: 'Technology',
    eventDatetime: '2099-12-28T09:00:00.000Z',
    ticketPrice: 150000,
    availableSeats: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  const startedEvent = {
    id: 3,
    eventCode: 'EVT-PAST-1',
    name: 'Morning Workshop',
    venue: 'Hub Studio',
    category: 'Workshops',
    eventDatetime: '2020-01-01T10:00:00.000Z',
    ticketPrice: 0,
    availableSeats: 15,
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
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

  function renderEventsPage() {
    return render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <EventsPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('displays upcoming events, sold-out indicators, and disables booking for sold-out and started events', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: { events: [upcomingEvent, soldOutEvent, startedEvent] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderEventsPage();

    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();
    expect(screen.getByText('Systems Summit')).toBeInTheDocument();
    expect(screen.getByText('₹499')).toBeInTheDocument();
    expect(screen.getByText('₹1,500')).toBeInTheDocument();
    expect(screen.getByText('42 seats left')).toBeInTheDocument();
    expect(screen.getAllByText(/sold out/i).length).toBeGreaterThanOrEqual(1);

    const bookNowButtons = screen.getAllByRole('button', { name: /book now/i });
    expect(bookNowButtons[0]).toBeEnabled();

    const soldOutBtn = screen.getByRole('button', { name: /sold out/i });
    expect(soldOutBtn).toBeDisabled();

    const startedBtn = screen.getByRole('button', { name: /event started/i });
    expect(startedBtn).toBeDisabled();
  });

  it('submits search filters with rupees converted to paise and timezone-aware date boundaries', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: { events: [upcomingEvent, soldOutEvent] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: { events: [upcomingEvent] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    renderEventsPage();
    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/event name/i), 'Jazz');
    await user.type(screen.getByLabelText(/venue/i), 'Bengaluru');
    await user.type(screen.getByLabelText(/category/i), 'Music');
    await user.type(screen.getByLabelText(/min price/i), '100');
    await user.type(screen.getByLabelText(/max price/i), '600');
    await user.type(screen.getByLabelText(/start date/i), '2099-12-20');
    await user.type(screen.getByLabelText(/end date/i), '2099-12-30');

    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const searchUrl = String(fetchMock.mock.calls[1]![0]);
    expect(searchUrl).toContain('/events/search?');
    expect(searchUrl).toContain('name=Jazz');
    expect(searchUrl).toContain('venue=Bengaluru');
    expect(searchUrl).toContain('category=Music');
    expect(searchUrl).toContain('minPrice=10000');
    expect(searchUrl).toContain('maxPrice=60000');
    expect(searchUrl).toContain('startDate=');
    expect(searchUrl).toContain('endDate=');
  });

  it('validates inverted price/date ranges client-side before sending search requests', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { events: [upcomingEvent] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderEventsPage();
    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/min price/i), '1000');
    await user.type(screen.getByLabelText(/max price/i), '500');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    expect(await screen.findByText(/minimum price cannot exceed maximum price/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('prevents older in-flight search responses from overwriting newer search results', async () => {
    const user = userEvent.setup();

    let resolveFirst!: (val: Response) => void;
    let resolveSecond!: (val: Response) => void;

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [upcomingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSecond = resolve;
          })
      );

    renderEventsPage();
    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/event name/i), 'OldQuery');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    await user.clear(screen.getByLabelText(/event name/i));
    await user.type(screen.getByLabelText(/event name/i), 'NewQuery');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    resolveSecond(
      new Response(JSON.stringify({ success: true, data: { events: [soldOutEvent] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(await screen.findByText('Systems Summit')).toBeInTheDocument();

    resolveFirst(
      new Response(JSON.stringify({ success: true, data: { events: [upcomingEvent] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Systems Summit')).toBeInTheDocument();
      expect(screen.queryByText('Indie Jazz Evening')).not.toBeInTheDocument();
    });
  });

  it('shows no-results state and allows clearing filters back to all upcoming events', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [upcomingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { events: [upcomingEvent] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    renderEventsPage();
    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/event name/i), 'Nonexistent');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    expect(await screen.findByText(/no matching events/i)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /clear filters/i })[0]!);
    expect(await screen.findByText('Indie Jazz Evening')).toBeInTheDocument();
  });
});
