import { expect, fillAddress, Shop, signIn, signUpAsCustomer, test } from '../fixtures';

test('a visitor fills a cart, signs up and orders; staff deliver it', async ({
  page,
  shop,
  browser,
}) => {
  const shirt = await shop.addProduct({
    name: 'Cotton Shirt',
    sku: 'SHIRT',
    price: '450',
    stock: 5,
  });
  await page.goto(shop.url);
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await page.getByRole('link', { name: /Cotton Shirt/ }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('button', { name: /Added to cart/ })).toBeVisible();

  // The cart of the visitor moves into the new account.
  await signUpAsCustomer(page, shop, '/checkout');
  await fillAddress(page);
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByText('Thank you! The store has received your order')).toBeVisible();
  await expect(page.getByText('510.00 BDT')).toBeVisible();
  const heading = page.getByRole('heading', { name: /^Order / });
  await expect(heading).toContainText('Waiting for confirmation');
  expect(await shop.stock(shirt)).toEqual({ onHand: 5, reserved: 1 });

  const staff = await (await browser.newContext()).newPage();
  await signIn(staff, shop.owner);
  await staff.getByRole('link', { name: 'Orders', exact: true }).click();
  await staff
    .getByRole('row', { name: /Rahim Uddin/ })
    .getByRole('link')
    .click();
  for (const step of ['Confirm order', 'Start packing']) {
    await staff.getByRole('button', { name: step }).click();
  }
  await staff.getByRole('button', { name: 'Ready to ship' }).click();
  for (const step of ['Mark as shipped', 'Mark as delivered', 'Record payment']) {
    await staff.getByRole('button', { name: step }).click();
    // The same button again, now under the question whether to go on.
    await expect(staff.getByRole('button', { name: 'Go back' })).toBeVisible();
    await staff.getByRole('button', { name: step }).click();
    await expect(staff.getByRole('button', { name: step })).toBeHidden();
  }
  await staff.context().close();

  await page.reload();
  await expect(heading).toContainText('Delivered');
  await expect(page.getByText('Cash on delivery · Paid')).toBeVisible();
  expect(await shop.stock(shirt)).toEqual({ onHand: 4, reserved: 0 });
});

test('one store does not know the customers of another', async ({ page, shop, request }) => {
  await signUpAsCustomer(page, shop);
  const other = await new Shop(request).open();
  await page.goto(`${other.url}/account`);
  await page.waitForURL(`${other.url}/login**`);
});
