import { expect, signIn, test } from '../fixtures';

test('online payment starts when the owner saves a working account', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Settings' }).click();
  const payments = page.locator('form').filter({ hasText: 'Customers can pay online' });
  await expect(payments.getByRole('checkbox')).toBeChecked();
  await payments.getByLabel('Store ID').fill('teststore');
  await payments.getByLabel('Store password').fill('a-typo');
  await payments.getByRole('button', { name: 'Save changes' }).click();
  await expect(payments.getByText('SSLCommerz does not accept this store ID')).toBeVisible();

  await payments.getByLabel('Store password').fill('testpass');
  await payments.getByRole('button', { name: 'Save changes' }).click();
  await expect(payments.getByRole('status')).toContainText('customers can pay online now');
  await page.reload();
  await expect(payments.getByLabel('Store ID')).toHaveValue('teststore');
  await expect(payments.getByLabel('Store password')).toHaveValue('');

  // No courier answers in these tests, so the keys cannot be checked.
  const courier = page.locator('form').filter({ hasText: 'Book parcels at Steadfast' });
  await courier.getByLabel('API key').fill('some-key');
  await courier.getByLabel('Secret key').fill('some-secret');
  await courier.getByRole('button', { name: 'Save changes' }).click();
  await expect(courier.getByText('Steadfast did not answer. Nothing was saved')).toBeVisible();
});
