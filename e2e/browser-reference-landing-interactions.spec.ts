import { expect, test } from '@playwright/test';

test('local file intake populates a draft and rejects unsupported documents', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Verify delivery',
  );
  await expect(page.locator('img.brand-symbol')).toBeVisible();
  expect(
    await page
      .locator('img.brand-symbol')
      .evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBeGreaterThan(0);
  await page.getByLabel('Upload an agreement text file').setInputFiles({
    name: 'invoice.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      'Website refresh\nBuyer: Acme\nSeller: Studio Blue\nMilestone 1: Design | $1,200\nMilestone 2: Build | $2,400',
    ),
  });
  const room = page.locator('.ap-room');
  await expect(room).toContainText('Website refresh');
  await expect(room).toContainText('Acme');
  await expect(room).toContainText('$3,600.00');
  await page
    .getByRole('textbox', {
      name: 'Agreement text Preview updates as you type',
    })
    .fill('New plan\nBuyer: Beta\nMilestone 1: Audit | $500');
  await expect(room).toContainText('New plan');
  await expect(room).toContainText('$500.00');
  await page.getByLabel('Upload an agreement text file').setInputFiles({
    name: 'contract.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  });
  await expect(page.locator('#product').getByRole('alert')).toContainText(
    'PDF and DOCX files are not supported',
  );
  await expect(room).toContainText('New plan');
  expect(errors).toEqual([]);
});

test('carousel controls preserve milestone state and load selected templates into intake', async ({
  page,
}) => {
  await page.goto('/');
  const carousel = page.locator('#use-cases');
  await carousel
    .getByRole('button', { name: 'Next template', exact: true })
    .click();
  await expect(carousel.getByRole('heading', { level: 3 })).toHaveText(
    'Construction & Renovations',
  );
  await carousel
    .getByRole('button', { name: /Final walkthrough.*Change to Completed/ })
    .click();
  await expect(carousel.getByRole('progressbar')).toHaveAttribute(
    'aria-valuenow',
    '3',
  );
  await carousel
    .getByRole('button', { name: 'Next template', exact: true })
    .click();
  await expect(carousel.getByRole('heading', { level: 3 })).toHaveText(
    'Digital Deliverables & Software',
  );
  await carousel
    .getByRole('button', { name: 'Previous template', exact: true })
    .click();
  await expect(carousel.getByRole('progressbar')).toHaveAttribute(
    'aria-valuenow',
    '3',
  );
  await carousel
    .getByRole('button', { name: 'Use this template', exact: true })
    .click();
  await expect(page.locator('.ap-room h2')).toHaveText(
    'Construction & Renovations',
  );
  await carousel
    .getByRole('button', { name: 'Next template', exact: true })
    .focus();
  await page.keyboard.press('End');
  await expect(carousel.getByRole('heading', { level: 3 })).toHaveText(
    'Cross-Border Procurement',
  );
  await page.keyboard.press('ArrowRight');
  await expect(carousel.getByRole('heading', { level: 3 })).toHaveText(
    'Professional Services SOW',
  );
});

test('theme persists and governance tabs support keyboard navigation', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('#assurapay-landing')).toHaveAttribute(
    'data-theme',
    'dark',
  );
  await page.reload();
  await expect(page.locator('#assurapay-landing')).toHaveAttribute(
    'data-theme',
    'dark',
  );
  await page.getByRole('tab', { name: 'AI extraction' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('tab', { name: 'Human authorization' }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#governance-panel')).toContainText(
    'The final call is yours.',
  );
  await page.getByRole('tab', { name: 'Human authorization' }).blur();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: 'test-results/landing-dark.png',
    fullPage: true,
  });
});

test('mobile navigation closes with Escape and the page fits its viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(
    page.getByRole('navigation', { name: 'Mobile navigation' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
  await expect(
    page.getByRole('navigation', { name: 'Mobile navigation' }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/landing-mobile.png',
    fullPage: true,
  });
});

test('desktop layout and primary destinations render', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.locator('header.app-navigation')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Start in 2 minutes' }).first(),
  ).toHaveAttribute('href', '/start');
  await expect(
    page
      .locator('.ap-footer')
      .getByRole('link', { name: 'Book a 15-minute demo' }),
  ).toHaveAttribute('href', '#book-demo');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/landing-desktop.png',
    fullPage: true,
  });
});

test('clear photographs, cascading stages and desktop navigation preserve optional detail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const hero = page.locator('.ap-hero-photo');
  const delivery = page.locator('.ap-delivery-preview');
  const heroSize = await hero.boundingBox();
  const disclosureSize = await delivery.boundingBox();
  expect(heroSize!.width / heroSize!.height).toBeCloseTo(1.5, 1);
  expect(disclosureSize!.y).toBeGreaterThanOrEqual(
    heroSize!.y + heroSize!.height,
  );
  await expect(delivery.locator('summary')).toContainText('Sample data');
  await expect(delivery.locator('.ap-delivery-preview-body')).toBeHidden();
  await delivery.locator('summary').click();
  await expect(
    delivery.getByText('Payment awaits authorization'),
  ).toBeVisible();
  await delivery.locator('summary').click();
  const explore = page.getByRole('button', { name: 'Explore', exact: true });
  await explore.click();
  await expect(page.locator('#ap-explore-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(explore).toBeFocused();
  await expect(page.locator('#ap-explore-menu')).toBeHidden();
  await explore.click();
  await page
    .locator('#ap-explore-menu')
    .getByRole('link', { name: 'Industries' })
    .click();
  await expect(page).toHaveURL(/#industries$/);
  await expect(page.locator('#ap-explore-menu')).toBeHidden();
  const process = page.locator('#how-it-works');
  const buttons = process.locator('.ap-cascade h3 button');
  await expect(buttons).toHaveCount(3);
  await buttons.nth(1).click();
  await expect(buttons.nth(0)).toHaveAttribute('aria-expanded', 'false');
  await expect(buttons.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(process.locator('.ap-cascade-panel:visible')).toContainText(
    'acceptance conditions',
  );
  await buttons.nth(1).click();
  await expect(process.locator('.ap-cascade-panel:visible')).toHaveCount(0);
  const template = page.getByLabel('Choose a template', { exact: true });
  await template.selectOption('3');
  await expect(page.locator('#use-cases h3')).toHaveText(
    'Cross-Border Procurement',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const mobileHero = await hero.boundingBox();
  const mobileReview = await delivery.boundingBox();
  expect(mobileReview!.y).toBeGreaterThanOrEqual(
    mobileHero!.y + mobileHero!.height,
  );
  expect(mobileHero!.width / mobileHero!.height).toBeCloseTo(1.5, 1);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
});

test('product demo is responsive and plays on demand, with an accessible transcript', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Watch demo', exact: true }).click();
    await expect(page).toHaveURL(/#product-demo$/);
    const video = page.getByTestId('product-demo-video');
    await expect(video).toBeVisible();
    expect(await video.evaluate((el: HTMLVideoElement) => el.preload)).toBe(
      'none',
    );
    expect(await video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(
      true,
    );
    expect(await video.evaluate((el: HTMLVideoElement) => el.playsInline)).toBe(
      true,
    );
    const box = await video.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    expect(box!.width / box!.height).toBeCloseTo(16 / 9, 1);
    await page.getByText('Read the video transcript', { exact: true }).click();
    await expect(page.locator('.ap-demo-transcript')).toContainText(
      'AssuraPay holds no funds',
    );
    await expect(page.locator('.ap-demo-transcript')).toHaveAttribute(
      'open',
      '',
    );
    await video.evaluate(async (el: HTMLVideoElement) => {
      el.muted = true;
      await el.play();
    });
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
      .toBeGreaterThan(0.1);
    expect(
      await video.evaluate((el: HTMLVideoElement) => el.duration),
    ).toBeCloseTo(69, 0);
    await video.evaluate((el: HTMLVideoElement) => {
      el.pause();
      el.currentTime = 35;
    });
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
      .toBeCloseTo(35, 0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('embedded assistance follows the sample lifecycle, never bypassing a blocker or approval', async ({
  page,
}) => {
  await page.goto('/');
  const sandbox = page.getByTestId('commitment-sandbox');
  const guidance = page.getByTestId('sample-ai-guidance');
  await guidance.locator('summary').click();
  await expect(guidance).toContainText('Review and accept the delivery');
  await sandbox.locator('#commitment-role').selectOption('Sellers');
  await sandbox.locator('.ap-delivery-preview summary').click();
  await sandbox.getByRole('button', { name: 'Clear sample evidence' }).click();
  await expect(guidance).toContainText('Capture delivery evidence');
  await sandbox
    .getByTestId('sample-proof-scenario')
    .selectOption('outside-zone');
  await sandbox
    .getByRole('button', { name: 'Capture sample evidence' })
    .click();
  await expect(guidance).toContainText('Resolve delivery exceptions');
  await expect(guidance).toContainText('Geocoded delivery site');
  await sandbox.locator('#commitment-role').selectOption('Finance Teams');
  await expect(
    sandbox.getByRole('button', { name: 'Simulate release authorization' }),
  ).toBeDisabled();
  await guidance.getByRole('button', { name: 'Open Sellers view' }).click();
  await expect(sandbox.locator('#commitment-role')).toHaveValue('Sellers');
  await sandbox.getByRole('button', { name: 'Clear sample evidence' }).click();
  await sandbox.getByTestId('sample-proof-scenario').selectOption('matching');
  await sandbox
    .getByRole('button', { name: 'Capture sample evidence' })
    .click();
  await guidance.getByRole('button', { name: 'Open Buyers view' }).click();
  const checks = sandbox.locator('.ap-commitment-check input[type=checkbox]');
  for (let i = 0; i < 3; i++) await checks.nth(i).check();
  await sandbox
    .getByRole('button', { name: 'Approve sample delivery evidence' })
    .click();
  await expect(guidance).toContainText('Request independent authorization');
  await guidance
    .getByRole('button', { name: 'Open Finance Teams view' })
    .click();
  await sandbox
    .getByRole('button', { name: 'Simulate release authorization' })
    .click();
  await expect(guidance).toContainText('Review the external release');
  await guidance
    .getByRole('button', { name: 'Open Institutions view' })
    .click();
  await sandbox
    .getByRole('button', { name: 'Simulate external settlement' })
    .click();
  await expect(guidance).toContainText('Review the completed sample audit');
  await expect(sandbox.getByTestId('sample-audit-trail')).toContainText(
    'Simulated external settlement completed',
  );
  await expect(guidance).toContainText('No real funds moved');
});
