import { expect, signIn, test } from '../fixtures';

test('sells at the counter, takes goods back and closes the drawer', async ({ page, shop }) => {
  const mug = await shop.addProduct({ name: 'Ceramic Mug', sku: 'MUG', price: '150', stock: 10 });
  await shop.addTerminal();
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'POS' }).click();

  await page.getByLabel('Terminal').selectOption({ index: 1 });
  await page.getByLabel(/^Cash in the drawer/).fill('500');
  await page.getByRole('button', { name: 'Open register' }).click();

  // A scanner types the code and presses Enter.
  const search = page.getByLabel('Scan a barcode or search products');
  await search.fill('MUG');
  await search.press('Enter');
  await page.getByRole('button', { name: 'One more Ceramic Mug · Default' }).click();
  await page.getByRole('button', { name: 'Take payment' }).click();
  await page.getByLabel('Cash received').fill('500');
  await page.getByRole('button', { name: 'Complete sale' }).click();

  const change = page.getByText('Change to give').locator('..');
  await expect(change).toContainText('200.00 BDT');
  expect(await shop.stock(mug)).toEqual({ onHand: 8, reserved: 0 });

  await page.getByRole('button', { name: 'New sale' }).click();
  await page.getByRole('tab', { name: 'Sales' }).click();
  await page.getByRole('link', { name: /^T1-/ }).click();
  await page.getByRole('button', { name: 'Take goods back' }).click();
  await page.getByLabel('Back into stock').fill('1');
  await page.getByLabel('Reason').selectOption('CHANGED_MIND');
  await page.getByRole('button', { name: 'Give back 150.00 BDT' }).click();
  await expect(page.getByText('150.00 BDT given back: Cash')).toBeVisible();
  expect(await shop.stock(mug)).toEqual({ onHand: 9, reserved: 0 });

  // 500 to start with, 300 from the sale, 150 given back
  await page.getByRole('link', { name: 'Back to POS' }).click();
  await page.getByRole('link', { name: 'Cash in/out and close register' }).click();
  await page.getByLabel(/^Counted cash/).fill('650');
  await expect(page.getByText('The cash matches the expected amount.')).toBeVisible();
  await page.getByRole('button', { name: 'Close register' }).click();
  await expect(page.getByLabel(/^Counted cash/)).toBeHidden();
});
