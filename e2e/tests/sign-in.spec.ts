import { ADMIN_URL } from '../env.mjs';
import { expect, newEmail, PASSWORD, signIn, test, uniqueName } from '../fixtures';

test('a new owner signs up, opens a business and stays signed in', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Nadia Rahman');
  await page.getByLabel('Email').fill(newEmail('new-owner'));
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.getByLabel('Business name').fill(uniqueName('Nadia Fashion'));
  await page.getByRole('button', { name: 'Create business' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Nadia Rahman' })).toBeVisible();

  // The token is only in memory, so a reload has to get a new one with the cookie.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome, Nadia Rahman' })).toBeVisible();
});

test('refuses a wrong password and signs out', async ({ page, shop }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(shop.owner);
  await page.getByLabel('Password').fill('not-the-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();

  await signIn(page, shop.owner);
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.waitForURL('**/login**');
  await page.goto('/products');
  await page.waitForURL('**/login?next=%2Fproducts');
});

test('returns to the page that was asked for, but never to another site', async ({
  page,
  shop,
}) => {
  const signInAt = async (path: string) => {
    await page.goto(path);
    await page.getByLabel('Email').fill(shop.owner);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
  };
  await signInAt('/login?next=/products');
  await page.waitForURL(`${ADMIN_URL}/products`);
  await signInAt('/login?next=/%5Cevil.example');
  await page.waitForURL(`${ADMIN_URL}/dashboard`);
});
