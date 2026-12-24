import { type Page } from '@playwright/test';
import { ADMIN_URL, PAYMENTS_URL } from '../env.mjs';
import { expect, signIn, test } from '../fixtures';

async function pay(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pay online' }).click();
  await page.waitForURL(`${PAYMENTS_URL}/pay**`);
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await page.waitForURL(`${ADMIN_URL}/subscription`);
  await expect(page.getByText('Thank you. Your payment has arrived.')).toBeVisible();
}

test('an owner pays for a plan and moves to a larger one', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Subscription' }).click();
  await expect(page.getByText('Free trial', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Name').fill('Olivia Owner');
  await page.getByLabel('Address').fill('House 5, Road 3');
  await page.getByLabel('City').fill('Dhaka');
  await page.getByLabel('Phone').fill('01712345678');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();

  const plans = page.getByRole('region', { name: 'Plans' });
  await plans.getByRole('button', { name: 'Choose' }).first().click();
  await expect(page.getByRole('heading', { name: 'To pay: 990.00 BDT' })).toBeVisible();
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Starter, per month' })).toBeVisible();

  await plans.getByRole('button', { name: 'Upgrade now' }).first().click();
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Growth, per month' })).toBeVisible();
  const invoices = page.getByRole('region', { name: 'Invoices' });
  await expect(invoices.getByText('Paid', { exact: true })).toHaveCount(2);
});
