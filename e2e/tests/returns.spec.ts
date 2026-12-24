import { expect, goToCheckout, signIn, test } from '../fixtures';

test('a customer sends a product back and gets the money back', async ({ page, shop, browser }) => {
  const kettle = await shop.addProduct({ name: 'Kettle', sku: 'KETTLE', price: '800', stock: 2 });
  await goToCheckout(page, shop, 'Kettle');
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByText('Thank you! The store has received your order')).toBeVisible();
  const orderId = new URL(page.url()).pathname.split('/').at(-1)!;
  await shop.deliver(orderId);

  await page.reload();
  await page.getByRole('button', { name: 'Return something' }).click();
  await page.getByLabel(/^Kettle/).fill('1');
  await page.getByLabel('Reason').selectOption('DAMAGED');
  await page.getByRole('button', { name: 'Ask for a return' }).click();
  await expect(page.getByText('The store will answer your request.')).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await signIn(staff, shop.owner);
  await staff.goto(`/orders/${orderId}`);
  await staff.getByRole('button', { name: 'Accept return' }).click();
  await staff.getByRole('button', { name: 'The goods are here' }).click();
  await staff.getByLabel('Not sellable').fill('1');
  await staff.getByRole('button', { name: 'Save inspection' }).click();
  // The delivery fee is not part of the value of the goods.
  await expect(staff.getByText('The customer paid 800.00 BDT for these goods.')).toBeVisible();
  await staff.getByRole('button', { name: 'Refund', exact: true }).click();
  await staff.getByRole('button', { name: 'Refund 800.00 BDT' }).click();
  await expect(staff.getByRole('button', { name: 'Refund 800.00 BDT' })).toBeHidden();
  await expect(staff.getByRole('row', { name: /By hand/ })).toContainText('800.00 BDT');
  await staff.context().close();
  // The broken one does not go back into stock.
  expect(await shop.stock(kettle)).toEqual({ onHand: 1, reserved: 0 });

  await page.reload();
  await expect(page.getByRole('heading', { name: /^Order / })).toContainText('Returned');
  await expect(page.getByText('The store has received the products.')).toBeVisible();
});
