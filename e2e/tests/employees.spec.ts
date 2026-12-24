import { expect, linkFromEmail, newEmail, PASSWORD, signIn, test } from '../fixtures';

test('an invited cashier joins and sees only the work of a cashier', async ({
  page,
  shop,
  browser,
  request,
}) => {
  const email = newEmail('cashier');
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Employees' }).click();
  await page.getByRole('button', { name: 'Invite employee' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('checkbox', { name: 'Cashier' }).check();
  await page.getByRole('group', { name: 'Branch access' }).getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: email })).toBeVisible();

  const cashier = await (await browser.newContext()).newPage();
  await cashier.goto('/register');
  await cashier.getByLabel('Full name').fill('Karim Cashier');
  await cashier.getByLabel('Email').fill(email);
  await cashier.getByLabel('Password').fill(PASSWORD);
  await cashier.getByRole('button', { name: 'Create account' }).click();
  await expect(cashier.getByText('You are not a member of any business yet.')).toBeVisible();
  await cashier.goto(await linkFromEmail(request, email, /http\S+accept-invitation\?token=[\w-]+/));
  await cashier.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(cashier.getByRole('heading', { name: 'Welcome, Karim Cashier' })).toBeVisible();
  const menu = cashier.getByRole('navigation', { name: 'Main' });
  await expect(menu.getByRole('link', { name: 'POS' })).toBeVisible();
  for (const name of ['Employees', 'Purchases', 'Subscription']) {
    await expect(menu.getByRole('link', { name })).toBeHidden();
  }
  await cashier.context().close();

  await page.reload();
  await expect(page.getByRole('row', { name: /Karim Cashier/ })).toContainText('Cashier');
});
