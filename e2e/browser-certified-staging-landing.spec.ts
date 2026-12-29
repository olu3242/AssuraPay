import { expect, test } from '@playwright/test';

const viewports = [
  [1440, 960],
  [1280, 800],
  [1024, 768],
  [820, 1000],
  [768, 1024],
  [430, 932],
  [390, 844],
  [320, 720],
  [844, 390],
] as const;

const roles = [
  ['Buyers', 'Get what you paid for.'],
  ['Sellers', 'Deliver with payment confidence.'],
  ['Enterprises', 'Make every commitment count.'],
  ['Finance teams', 'Know what you’re paying for.'],
  ['Institutions', 'Verify the release record.'],
] as const;

for (const [width, height] of viewports) {
  test(`harmonized landing at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    const solutions = page.locator('#solutions');
    await expect(solutions.locator('.ap-outcome-carousel')).toHaveAttribute(
      'data-ready',
      'true',
    );
    for (const [role, heading] of roles) {
      const tab = solutions.getByRole('tab', { name: role, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const panel = solutions.getByRole('tabpanel');
      await expect(panel).toHaveCount(1);
      await expect(panel.getByRole('heading')).toHaveText(heading);
      const photo = panel.locator('img');
      await photo.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          photo.evaluate((image: HTMLImageElement) => image.naturalWidth),
        )
        .toBeGreaterThan(0);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
    }
    const trust = page.locator('.ap-trust-info');
    await expect(trust).toHaveCount(3);
    const geometry = await trust.evaluateAll((cards) =>
      cards.map((card) => ({
        y: card.getBoundingClientRect().y,
        title: card.querySelector('h3')!.getBoundingClientRect().y,
        body: card.querySelector('p')!.getBoundingClientRect().y,
      })),
    );
    if (geometry.every((card) => Math.abs(card.y - geometry[0].y) <= 1)) {
      expect(
        Math.max(...geometry.map((card) => card.title)) -
          Math.min(...geometry.map((card) => card.title)),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.max(...geometry.map((card) => card.body)) -
          Math.min(...geometry.map((card) => card.body)),
      ).toBeLessThanOrEqual(1);
    } else {
      expect(geometry[0].y).toBeLessThan(geometry[1].y);
      expect(geometry[1].y).toBeLessThan(geometry[2].y);
    }
    for (const id of [
      'how-it-works',
      'industries',
      'trust',
      'faq',
      'pilot-enquiry',
      'book-demo',
      'product-demo',
      'ai-native',
      'commitment-sandbox',
      'buyer',
      'seller',
      'enterprise',
      'finance',
      'institution',
    ]) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await expect(page.getByTestId('product-demo-video')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('mobile role deep-links, CTA handoff and existing sample review share one lifecycle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const solutions = page.locator('#solutions');
  await expect(solutions.locator('.ap-outcome-carousel')).toHaveAttribute(
    'data-ready',
    'true',
  );
  await solutions.getByRole('tab', { name: 'Buyers', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(solutions.getByRole('tab', { name: 'Sellers' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('End');
  await expect(
    solutions.getByRole('tab', { name: 'Institutions' }),
  ).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(solutions.getByRole('tab', { name: 'Buyers' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('link', { name: 'For sellers', exact: true }).click();
  await expect(solutions.getByRole('tab', { name: 'Sellers' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    solutions.getByRole('link', { name: 'Start as seller' }),
  ).toHaveAttribute('href', '/start?role=seller');
  await page.locator('#pilot-role').selectOption('seller');
  await expect(
    page.getByRole('link', { name: 'Continue to pilot enquiry' }),
  ).toHaveAttribute('href', '/contact?intent=pilot&segment=seller');
  await page.locator('#demo-role').selectOption('finance');
  await expect(
    page.getByRole('link', { name: 'Continue to demo enquiry' }),
  ).toHaveAttribute('href', '/contact?intent=demo&segment=finance');
  await page.locator('#demo-role').selectOption('institution');
  await expect(
    page.getByRole('link', { name: 'Request an institutional briefing' }),
  ).toHaveAttribute('href', '/contact?intent=briefing&segment=institution');
  const sandbox = page.getByTestId('commitment-sandbox');
  await sandbox.locator('#commitment-role').selectOption('Sellers');
  await sandbox.locator('.ap-delivery-preview summary').click();
  await sandbox.getByRole('button', { name: 'Clear sample evidence' }).click();
  await sandbox
    .getByTestId('sample-proof-scenario')
    .selectOption('short-delivery');
  await sandbox
    .getByRole('button', { name: 'Capture sample evidence' })
    .click();
  await page.locator('#purchase-stage-trigger-2').click();
  await page
    .getByRole('button', { name: 'Open sample delivery review' })
    .click();
  await expect(sandbox.locator('#commitment-role')).toHaveValue('Buyers');
  await expect(sandbox.getByTestId('sample-order-review')).toContainText(
    '24 / 20',
  );
  await expect(
    sandbox.getByRole('button', { name: 'Approve sample delivery evidence' }),
  ).toBeDisabled();
  await sandbox.locator('#commitment-role').selectOption('Sellers');
  await sandbox.getByRole('button', { name: 'Clear sample evidence' }).click();
  await sandbox.getByTestId('sample-proof-scenario').selectOption('matching');
  await sandbox
    .getByRole('button', { name: 'Capture sample evidence' })
    .click();
  await sandbox.locator('#commitment-role').selectOption('Buyers');
  await expect(sandbox.getByTestId('sample-order-review')).toContainText(
    '24 / 24',
  );
  for (const check of await sandbox
    .locator('.ap-commitment-check input[type=checkbox]')
    .all())
    await check.check();
  await sandbox
    .getByRole('button', { name: 'Approve sample delivery evidence' })
    .click();
  await sandbox.locator('#commitment-role').selectOption('Finance Teams');
  await sandbox
    .getByRole('button', { name: 'Simulate release authorization' })
    .click();
  await sandbox.locator('#commitment-role').selectOption('Institutions');
  await sandbox
    .getByRole('button', { name: 'Simulate external settlement' })
    .click();
  await expect(sandbox.getByTestId('sample-audit-trail')).toContainText(
    'Simulated external settlement completed',
  );
  await sandbox.getByRole('button', { name: 'Reset sandbox' }).click();
  await expect(
    sandbox.getByRole('button', { name: 'Approve sample delivery evidence' }),
  ).toBeDisabled();
});
