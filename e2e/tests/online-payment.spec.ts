import { PAYMENTS_URL } from '../env.mjs';
import { expect, goToCheckout, signIn, test } from '../fixtures';

test('pays online after a first attempt that fails', async ({ page, shop }) => {
  const lamp = await shop.addProduct({ name: 'Desk Lamp', sku: 'LAMP', price: '900', stock: 3 });
  await shop.acceptOnlinePayments();
  await goToCheckout(page, shop, 'Desk Lamp');
  await page.getByRole('button', { name: 'Place order and pay' }).click();

  await page.waitForURL(`${PAYMENTS_URL}/pay**`);
  await expect(page.getByText('Pay 960.00 BDT')).toBeVisible();
  await page.getByRole('button', { name: 'Let it fail' }).click();
  await expect(page.getByText('The last payment did not go through.')).toBeVisible();

  await page.getByRole('button', { name: 'Pay now' }).click();
  await page.waitForURL(`${PAYMENTS_URL}/pay**`);
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByText('Thank you! Your payment has arrived.')).toBeVisible();
  // The money is here, so nobody has to confirm the order.
  await expect(page.getByRole('heading', { name: /^Order / })).toContainText('Confirmed');
  await expect(page.getByText('Online payment · Paid')).toBeVisible();
  expect(await shop.stock(lamp)).toEqual({ onHand: 3, reserved: 1 });

  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('row', { name: /Rahim Uddin/ })).toContainText('Paid');
});
