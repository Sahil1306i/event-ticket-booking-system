import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { apiRequest } from '../services/apiClient';

describe('Authentication UI and API client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderWithRouter(initialPath: string) {
    return render(
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/events" element={<div>Events Destination</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
  }

  it('validates login fields client-side before making network requests', async () => {
    const user = userEvent.setup();
    renderWithRouter('/login');

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('toggles password visibility on the login form', async () => {
    const user = userEvent.setup();
    renderWithRouter('/login');

    const passwordInput = screen.getByLabelText(/^password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('submits valid login credentials, stores session in sessionStorage, and navigates to /events', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            token: 'jwt-token-123',
            user: {
              id: 1,
              name: 'Alice',
              email: 'alice@example.com',
              role: 'USER',
              createdAt: '2026-12-13T00:00:00.000Z',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithRouter('/login');

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Events Destination')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('evently_auth_token')).toBe('jwt-token-123');
    expect(window.sessionStorage.getItem('evently_auth_user')).toContain('alice@example.com');
  });

  it('displays backend error message when login fails with 401', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          message: 'Invalid email or password',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithRouter('/login');

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(window.sessionStorage.getItem('evently_auth_token')).toBeNull();
  });

  it('validates registration fields including password byte limit and confirm password match', async () => {
    const user = userEvent.setup();
    renderWithRouter('/register');

    await user.type(screen.getByLabelText(/full name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123');
    await user.type(screen.getByLabelText(/confirm password/i), 'Mismatch123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/^password$/i));
    await user.clear(screen.getByLabelText(/confirm password/i));
    await user.type(screen.getByLabelText(/^password$/i), 'short');
    await user.type(screen.getByLabelText(/confirm password/i), 'short');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('registers a user and redirects to /login with feedback', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            user: {
              id: 2,
              name: 'Alice',
              email: 'alice@example.com',
              role: 'USER',
              createdAt: '2026-12-13T00:00:00.000Z',
            },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithRouter('/register');

    await user.type(screen.getByLabelText(/full name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123');
    await user.type(screen.getByLabelText(/confirm password/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByText(/account created/i)).toBeInTheDocument();
  });

  it('clears sessionStorage and invokes unauthorized handler on authenticated 401 responses', async () => {
    window.sessionStorage.setItem('evently_auth_token', 'expired-token');
    window.sessionStorage.setItem(
      'evently_auth_user',
      JSON.stringify({
        id: 1,
        name: 'Alice',
        email: 'alice@example.com',
        role: 'USER',
        createdAt: '2026-12-13T00:00:00.000Z',
      })
    );

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, message: 'Invalid or expired authentication token' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithRouter('/events');

    await act(async () => {
      await expect(apiRequest('/events', { token: 'expired-token' })).rejects.toThrow(
        'Invalid or expired authentication token'
      );
    });

    await waitFor(() => {
      expect(window.sessionStorage.getItem('evently_auth_token')).toBeNull();
    });
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });
});
