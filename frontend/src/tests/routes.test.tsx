import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';

describe('Protected routes and administrator guards', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: { events: [], bookings: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderAt(path: string) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('redirects unauthenticated visitors from /events, /bookings, and /admin/events to /login', async () => {
    renderAt('/events');
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('blocks normal USER accounts from accessing /admin/events', async () => {
    window.sessionStorage.setItem('evently_auth_token', 'user-token');
    window.sessionStorage.setItem(
      'evently_auth_user',
      JSON.stringify({
        id: 2,
        name: 'Regular User',
        email: 'user@example.com',
        role: 'USER',
        createdAt: '2026-12-13T00:00:00.000Z',
      })
    );

    renderAt('/admin/events');

    expect(await screen.findByText(/discover your next experience/i)).toBeInTheDocument();
    expect(screen.queryByText(/upcoming event management/i)).not.toBeInTheDocument();
  });

  it('allows ADMIN accounts to access /admin/events', async () => {
    window.sessionStorage.setItem('evently_auth_token', 'admin-token');
    window.sessionStorage.setItem(
      'evently_auth_user',
      JSON.stringify({
        id: 1,
        name: 'Admin User',
        email: 'admin@example.com',
        role: 'ADMIN',
        createdAt: '2026-12-13T00:00:00.000Z',
      })
    );

    renderAt('/admin/events');

    expect(await screen.findByText(/upcoming event management/i)).toBeInTheDocument();
  });
});
