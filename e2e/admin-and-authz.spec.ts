import { expect, test } from '@playwright/test';

const API_BASE_URL = 'http://localhost:3100/api';

test.describe('Administrator workflows and authorization controls', () => {
  test('Scenario 2: administrator creates, edits, adds seats to, and deletes an unbooked event', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill('admin@evently.test');
    await page.getByLabel('Password', { exact: true }).fill('AdminPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/events$/);

    await page.getByRole('link', { name: 'Admin Dashboard' }).click();
    await expect(page).toHaveURL(/\/admin\/events$/);
    await expect(page.getByRole('heading', { name: 'Upcoming Event Management' })).toBeVisible();

    // Create event
    await page.getByRole('button', { name: 'Create Event' }).click();
    const createDialog = page.getByRole('dialog');
    await createDialog.getByLabel('Event code').fill('E2E-ADM-01');
    await createDialog.getByLabel('Category').fill('Theatre');
    await createDialog.getByLabel('Event name').fill('E2E Admin Showcase');
    await createDialog.getByLabel('Venue').fill('Ranga Shankara Stage');
    await createDialog.getByLabel('Ticket price (₹)').fill('850');
    await createDialog.getByLabel('Available seats').fill('20');
    await createDialog.getByLabel('Date and time').fill('2028-06-15T18:30');
    await createDialog.getByRole('button', { name: 'Save event' }).click();

    const eventRow = page.getByRole('row', { name: /E2E-ADM-01/ });
    await expect(eventRow).toBeVisible();
    await expect(eventRow).toContainText('E2E Admin Showcase');
    await expect(eventRow).toContainText('₹850');
    await expect(eventRow).toContainText('20');

    // Edit event
    await eventRow.getByRole('button', { name: 'Edit' }).click();
    const editDialog = page.getByRole('dialog');
    await editDialog.getByLabel('Event name').fill('E2E Admin Showcase Updated');
    await editDialog.getByLabel('Venue').fill('Palace Grounds Arena');
    await editDialog.getByRole('button', { name: 'Save event' }).click();

    await expect(eventRow).toContainText('E2E Admin Showcase Updated');
    await expect(eventRow).toContainText('Palace Grounds Arena');

    // Add seats
    await eventRow.getByRole('button', { name: 'Add Seats' }).click();
    const addSeatsDialog = page.getByRole('dialog');
    await addSeatsDialog.getByLabel('Seats to add').fill('15');
    await addSeatsDialog.getByRole('button', { name: 'Confirm add seats' }).click();

    await expect(eventRow).toContainText('35');

    // Delete unbooked event
    await eventRow.getByRole('button', { name: 'Delete' }).click();
    const deleteDialog = page.getByRole('dialog');
    await deleteDialog.getByRole('button', { name: 'Delete event' }).click();

    await expect(page.getByRole('row', { name: /E2E-ADM-01/ })).toHaveCount(0);
  });

  test('Scenario 3: hides admin navigation, blocks direct admin route access, and rejects admin API calls for normal users', async ({
    page,
    request,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill('alice@evently.test');
    await page.getByLabel('Password', { exact: true }).fill('AlicePass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/events$/);

    await expect(page.getByRole('link', { name: 'Admin Dashboard' })).toHaveCount(0);

    await page.goto('/admin/events');
    await expect(page).toHaveURL(/\/events$/);

    const token = await page.evaluate(() => window.sessionStorage.getItem('evently_auth_token'));
    expect(token).toBeTruthy();

    const eventsRes = await request.get(`${API_BASE_URL}/events`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const eventsJson = (await eventsRes.json()) as {
      data: { events: Array<{ id: number }> };
    };
    const existingEventId = eventsJson.data.events[0]!.id;

    const createRes = await request.post(`${API_BASE_URL}/events`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        eventCode: 'UNAUTH-EVT',
        name: 'Unauthorized Event',
        venue: 'Forbidden Hall',
        category: 'Music',
        eventDatetime: '2028-06-20T18:00:00.000Z',
        ticketPrice: 50000,
        availableSeats: 10,
      },
    });
    expect(createRes.status()).toBe(403);

    const addSeatsRes = await request.post(`${API_BASE_URL}/events/${existingEventId}/add-seats`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { seats: 5 },
    });
    expect(addSeatsRes.status()).toBe(403);

    const deleteRes = await request.delete(`${API_BASE_URL}/events/${existingEventId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleteRes.status()).toBe(403);
  });
});
