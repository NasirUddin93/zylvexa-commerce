import { expect, signIn, test } from '../fixtures';

test('a new product is bought from a supplier and can then be sold online', async ({
  page,
  shop,
}) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Products', exact: true }).click();
  await page.getByRole('button', { name: 'New product' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Rice Cooker');
  await page.getByLabel('SKU').fill('RICE-1');
  await page.getByLabel('Selling price').fill('3200');
  await page.getByLabel('Cost price').fill('2500');
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByRole('heading', { name: 'Rice Cooker' })).toBeVisible();

  await page.getByRole('link', { name: 'Suppliers' }).click();
  await page.getByRole('button', { name: 'New supplier' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Dhaka Appliances');
  await page.getByRole('button', { name: 'Create supplier' }).click();
  await expect(page.getByRole('row', { name: /Dhaka Appliances/ })).toBeVisible();

  await page.getByRole('link', { name: 'Purchases' }).click();
  await page.getByRole('link', { name: 'New purchase order' }).click();
  await page.getByLabel('Supplier').selectOption({ label: 'Dhaka Appliances' });
  await page.getByLabel('Deliver to warehouse').selectOption({ index: 1 });
  await page.getByLabel('Add product').fill('RICE');
  await page.getByRole('button', { name: /Rice Cooker/ }).click();
  await page.getByLabel(/^Quantity of Rice Cooker/).fill('4');
  await expect(page.getByText('Total including tax: 10,000.00 BDT')).toBeVisible();
  await page.getByRole('button', { name: 'Save as draft' }).click();

  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByRole('button', { name: 'Approve' }).click();
  // Only three of the four have arrived.
  await page.getByRole('button', { name: 'Receive goods' }).click();
  await page.getByLabel(/^Quantity of Rice Cooker/).fill('3');
  await page.getByRole('button', { name: 'Receive into stock' }).click();
  await expect(page.getByRole('button', { name: 'Close order' })).toBeVisible();
  const [product] = await shop.call<{ variants: { id: string }[] }[]>(
    'GET',
    '/products?search=RICE-1',
  );
  expect(await shop.stock(product.variants[0].id)).toEqual({ onHand: 3, reserved: 0 });

  await page.goto(`${shop.url}/products/rice-cooker`);
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
});
