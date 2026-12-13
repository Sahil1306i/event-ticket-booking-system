import { expect, test, type Page } from '@playwright/test';

const API_BASE_URL = 'http://localhost:3100/api';

function eventCardByName(page: Page, eventName: string) {
  return page
    .locator('div.flex.flex-col')
    .filter({ has: page.getByRole('heading', { level: 2, name: eventName, exact: true }) })
    .filter({ hasText: 'Ticket price' })
    .first();
}

async function loginThroughUi(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/events$/);
}

test.describe('Customer end-to-end journeys', () => {
  test('Scenario 1: registers, logs in, searches events, books tickets, cancels booking, and verifies restored inventory', async ({
    page,
  }) => {
    const uniqueEmail = `e2e.user.${Date.now()}@evently.test`;
    const password = 'Password123!';

    await page.goto('/register');
    await page.getByLabel('Full name').fill('Charlie Customer');
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm password').fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('status')).toContainText(/account created|sign in/i);

    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/events$/);

    await expect(page.getByRole('heading', { name: 'Discover your next experience.' })).toBeVisible();

    // Filter upcoming events
    await page.getByLabel('Event name').fill('E2E Tech Workshop');
    await page.getByLabel('Category').fill('Workshops');
    await page.getByRole('button', { name: 'Apply filters' }).click();

    const workshopCard = eventCardByName(page, 'E2E Tech Workshop');
    await expect(workshopCard).toBeVisible();
    await expect(workshopCard).toContainText('25 seats left');

    // Open booking modal and book 2 tickets
    await workshopCard.getByRole('button', { name: 'Book Now' }).click();
    const bookingDialog = page.getByRole('dialog');
    await expect(bookingDialog).toBeVisible();

    await bookingDialog.getByRole('button', { name: 'Increase ticket quantity' }).click();
    await expect(bookingDialog.getByTestId('booking-total-price')).toContainText('₹1,998');
    await bookingDialog.getByRole('button', { name: 'Confirm booking' }).click();

    await expect(bookingDialog.getByRole('heading', { name: 'Booking Confirmed' })).toBeVisible();
    await expect(bookingDialog).toContainText('2 tickets');

    await bookingDialog.getByRole('button', { name: 'View My Bookings' }).click();
    await expect(page).toHaveURL(/\/bookings$/);

    const bookingTicket = page.locator('article').filter({ hasText: 'E2E Tech Workshop' }).first();
    await expect(bookingTicket).toBeVisible();
    await expect(bookingTicket).toContainText('CONFIRMED');
    await expect(bookingTicket).toContainText('2 Tickets');

    // Cancel booking through confirmation dialog
    await bookingTicket.getByRole('button', { name: 'Cancel Booking' }).click();
    const cancelDialog = page.getByRole('dialog');
    await expect(cancelDialog).toContainText('E2E Tech Workshop');
    await cancelDialog.getByRole('button', { name: 'Confirm cancellation' }).click();

    await expect(bookingTicket).toContainText('CANCELLED');
    await expect(bookingTicket.getByRole('button', { name: 'Cancel Booking' })).toHaveCount(0);

    // Return to Explore Events and confirm seats were restored to 25
    await page.getByRole('link', { name: 'Explore Events' }).click();
    await expect(page).toHaveURL(/\/events$/);
    await expect(eventCardByName(page, 'E2E Tech Workshop')).toContainText('25 seats left');
  });

  test('Scenario 4: enforces sold-out restrictions and updates state when remaining seats sell out', async ({
    page,
    request,
  }) => {
    await loginThroughUi(page, 'alice@evently.test', 'AlicePass123!');

    const soldOutCard = eventCardByName(page, 'E2E Sold Out Show');
    await expect(soldOutCard).toBeVisible();
    const soldOutButton = soldOutCard.getByRole('button', { name: 'Sold Out' });
    await expect(soldOutButton).toBeDisabled();

    // Book all 3 seats on E2E Limited Seats Concert
    const limitedCard = eventCardByName(page, 'E2E Limited Seats Concert');
    await expect(limitedCard).toContainText('3 seats left');
    await limitedCard.getByRole('button', { name: 'Book Now' }).click();

    const bookingDialog = page.getByRole('dialog');
    await bookingDialog.getByRole('button', { name: 'Increase ticket quantity' }).click();
    await bookingDialog.getByRole('button', { name: 'Increase ticket quantity' }).click();
    await expect(bookingDialog.getByRole('spinbutton', { name: 'Ticket quantity' })).toHaveValue('3');
    await bookingDialog.getByRole('button', { name: 'Confirm booking' }).click();

    await expect(bookingDialog.getByRole('heading', { name: 'Booking Confirmed' })).toBeVisible();
    await bookingDialog.getByRole('button', { name: 'Done' }).click();

    await expect(limitedCard).toContainText('0 seats left');
    await expect(limitedCard.getByRole('button', { name: 'Sold Out' })).toBeDisabled();

    // Verify backend API also rejects further bookings with HTTP 409 and preserves 0 inventory
    const token = await page.evaluate(() => window.sessionStorage.getItem('evently_auth_token'));
    expect(token).toBeTruthy();

    const eventsRes = await request.get(`${API_BASE_URL}/events`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(eventsRes.status()).toBe(200);
    const eventsJson = (await eventsRes.json()) as {
      data: { events: Array<{ id: number; eventCode: string; availableSeats: number }> };
    };
    const limitedEvent = eventsJson.data.events.find((e) => e.eventCode === 'E2E-LIMITED');
    expect(limitedEvent?.availableSeats).toBe(0);

    const extraBookRes = await request.post(`${API_BASE_URL}/events/${limitedEvent!.id}/book`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { tickets: 1 },
    });
    expect(extraBookRes.status()).toBe(409);
  });

  test('Scenario 5: rejects duplicate cancellations and attempts to cancel another user booking', async ({
    page,
    request,
  }) => {
    await loginThroughUi(page, 'alice@evently.test', 'AlicePass123!');

    const aliceToken = await page.evaluate(() =>
      window.sessionStorage.getItem('evently_auth_token')
    );
    expect(aliceToken).toBeTruthy();

    const eventsRes = await request.get(`${API_BASE_URL}/events`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    const eventsJson = (await eventsRes.json()) as {
      data: { events: Array<{ id: number; eventCode: string; availableSeats: number }> };
    };
    const workshop = eventsJson.data.events.find((e) => e.eventCode === 'E2E-BOOKABLE');
    expect(workshop).toBeDefined();
    const seatsBefore = workshop!.availableSeats;

    // Book and cancel 1 ticket as Alice
    const bookRes = await request.post(`${API_BASE_URL}/events/${workshop!.id}/book`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
      data: { tickets: 1 },
    });
    expect(bookRes.status()).toBe(201);
    const bookJson = (await bookRes.json()) as { data: { booking: { id: number } } };
    const aliceBookingId = bookJson.data.booking.id;

    await page.getByRole('link', { name: 'My Bookings' }).click();
    await expect(page).toHaveURL(/\/bookings$/);
    const aliceTicket = page.locator('article').filter({ hasText: `#${aliceBookingId}` });
    await aliceTicket.getByRole('button', { name: 'Cancel Booking' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(aliceTicket).toContainText('CANCELLED');

    // Re-cancelling an already-cancelled booking must return HTTP 409
    const duplicateCancelRes = await request.post(
      `${API_BASE_URL}/bookings/${aliceBookingId}/cancel`,
      { headers: { Authorization: `Bearer ${aliceToken}` } }
    );
    expect(duplicateCancelRes.status()).toBe(409);

    // Log in as Bob via API to retrieve Bob's confirmed booking ID
    const bobLoginRes = await request.post(`${API_BASE_URL}/auth/login`, {
      data: { email: 'bob@evently.test', password: 'BobPass123!' },
    });
    expect(bobLoginRes.status()).toBe(200);
    const bobLoginJson = (await bobLoginRes.json()) as { data: { token: string } };

    const bobBookingsRes = await request.get(`${API_BASE_URL}/bookings/me`, {
      headers: { Authorization: `Bearer ${bobLoginJson.data.token}` },
    });
    const bobBookingsJson = (await bobBookingsRes.json()) as {
      data: { bookings: Array<{ id: number; status: string }> };
    };
    const bobBooking = bobBookingsJson.data.bookings[0];
    expect(bobBooking?.status).toBe('CONFIRMED');

    // Alice cannot cancel Bob's booking (HTTP 403)
    const crossUserCancelRes = await request.post(
      `${API_BASE_URL}/bookings/${bobBooking!.id}/cancel`,
      { headers: { Authorization: `Bearer ${aliceToken}` } }
    );
    expect(crossUserCancelRes.status()).toBe(403);

    // Confirm Bob's booking remains CONFIRMED and event inventory stays accurate
    const bobVerifyRes = await request.get(`${API_BASE_URL}/bookings/me`, {
      headers: { Authorization: `Bearer ${bobLoginJson.data.token}` },
    });
    const bobVerifyJson = (await bobVerifyRes.json()) as {
      data: { bookings: Array<{ id: number; status: string }> };
    };
    expect(bobVerifyJson.data.bookings[0]?.status).toBe('CONFIRMED');

    const eventsAfterRes = await request.get(`${API_BASE_URL}/events`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    const eventsAfterJson = (await eventsAfterRes.json()) as {
      data: { events: Array<{ id: number; availableSeats: number }> };
    };
    const workshopAfter = eventsAfterJson.data.events.find((e) => e.id === workshop!.id);
    expect(workshopAfter?.availableSeats).toBe(seatsBefore);
  });

  test('Scenario 6: verifies desktop and mobile responsive layouts without horizontal overflow', async ({
    page,
  }) => {
    const viewports = [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'mobile', width: 390, height: 844 },
    ];

    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
      const loginOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(loginOverflow).toBe(false);

      await loginThroughUi(page, 'admin@evently.test', 'AdminPass123!');
      await expect(page.getByRole('heading', { name: 'Discover your next experience.' })).toBeVisible();

      const eventsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(eventsOverflow).toBe(false);

      // Open and verify booking dialog remains usable on both desktop and mobile
      const workshopCard = eventCardByName(page, 'E2E Tech Workshop');
      await workshopCard.getByRole('button', { name: 'Book Now' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('button', { name: 'Confirm booking' })).toBeVisible();
      await dialog.getByRole('button', { name: 'Close dialog' }).click();

      if (viewport.name === 'mobile') {
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        await page.getByRole('link', { name: 'My Bookings' }).click();
      } else {
        await page.getByRole('link', { name: 'My Bookings' }).click();
      }
      await expect(page).toHaveURL(/\/bookings$/);
      const bookingsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(bookingsOverflow).toBe(false);

      if (viewport.name === 'mobile') {
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        await page.getByRole('link', { name: 'Admin Dashboard' }).click();
      } else {
        await page.getByRole('link', { name: 'Admin Dashboard' }).click();
      }
      await expect(page).toHaveURL(/\/admin\/events$/);
      await expect(page.getByRole('button', { name: 'Create Event' })).toBeVisible();
      const adminOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(adminOverflow).toBe(false);

      // Logout cleanly before next viewport pass
      if (viewport.name === 'mobile') {
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        await page.getByRole('button', { name: 'Logout' }).click();
      } else {
        await page.getByRole('button', { name: /E2E Admin/i }).click();
        await page.getByRole('menuitem', { name: 'Logout' }).click();
      }
      await expect(page).toHaveURL(/\/login$/);
    }
  });
});
