import { expect, test, type Page } from '@playwright/test';
import { registerAndConfirm } from './authentication';

async function authenticate(page: Page, label: string, found = false) {
  await page.goto('/start?advanced=1');
  await page.getByTestId('email').fill(`harmonize-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@assurapay.test`);
  await page.getByTestId('display-name').fill(`Harmonization ${label}`);
  await registerAndConfirm(page);
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('session-summary')).toBeVisible();
  if (!found) return;
  await page.getByTestId('organization-name').fill(`Harmonization ${label} workspace`);
  await page.getByTestId('found-tenant').click();
  await expect(page.getByTestId('outcome-ok')).toContainText('Tenant founding succeeded');
  const workspaceId = (await page.getByTestId('membership-workspace').innerText()).trim();
  const userId = (await page.getByTestId('session-user').innerText()).trim();
  await page.getByTestId(`activate-${workspaceId}`).click();
  await expect(page.getByTestId('session-workspace')).toHaveText(workspaceId);
  return { workspaceId, userId };
}

const routes = [
  '/agreement-intelligence',
  '/approvals',
  '/auth/sign-in',
  '/clauses',
  '/completion-assurance',
  '/contracts',
  '/disputes',
  '/enterprise-analytics',
  '/enterprise-intelligence',
  '/execution-orchestration',
  '/execution',
  '/legal',
  '/onboarding/organization',
  '/organization',
  '/parties',
  '/performance-blueprint',
  '/performance-readiness',
  '/settings',
  '/settlement-assurance',
  '/settlement-execution',
  '/settlements',
  '/signature-packages',
  '/start',
  '/workflow-intelligence',
  ...[
    'buyer',
    'seller',
    'enterprise',
    'finance',
    'verifier',
    'disputes',
    'compliance',
    'admin',
  ].map((persona) => '/workspace/' + persona),
  ...[
    'contracts',
    'performance-blueprints',
    'milestones',
    'definition-of-done-packages',
    'execution-workspaces',
    'completion-certificates',
    'payment-eligibility',
    'financial-entitlements',
    'invoices',
    'funding-commitments',
    'fund-reservations',
    'release-requests',
    'payment-instructions',
    'reconciliation-records',
    'ledger-entries',
    'final-settlement-accounts',
    'disputes',
  ].map((type) => '/records/' + type + '/00000000-0000-4000-8000-000000000001'),
];

for (const route of routes) {
  test(`global page hierarchy: ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() =>
      localStorage.setItem('assurapay-landing-theme', 'dark'),
    );
    await page.goto(route);
    await expect(page.getByTestId('app-navigation')).toHaveCount(1);
    await expect(page.locator('main .page-intro h1')).toBeVisible();
    await expect(page.locator('main .page-intro .eyebrow')).toBeVisible();
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(
      page.locator('[data-testid="app-navigation"] a[aria-current="page"]'),
    ).toHaveCount(1);

    const fits = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      );
    expect(await fits(), 'mobile horizontal overflow').toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('main .page-intro h1')).toBeVisible();
    expect(await fits(), 'desktop horizontal overflow').toBe(true);
  });
}

test('public landing stays full width and carries its own chrome', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('app-navigation')).toHaveCount(0);
  const main = page.locator('#assurapay-landing .ap-main');
  await expect(main).toBeVisible();
  const bounds = await main.boundingBox();
  const viewportWidth = await page.evaluate(
    () => document.documentElement.clientWidth,
  );
  expect(bounds?.width).toBeGreaterThanOrEqual(viewportWidth - 1);
});

test('mobile section navigation is usable and closes with Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await authenticate(page, 'navigation');
  await page.goto('/settlements');
  const menu = page.locator('.app-navigation__menu');
  await expect(menu).toContainText('Financial assurance');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByRole('navigation', { name: 'Application' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();
  await menu.click();
  await page
    .getByRole('navigation', { name: 'Application' })
    .getByRole('link', { name: 'Agreements', exact: true })
    .click();
  await expect(page).toHaveURL(/\/contracts$/);
  await expect(menu).toContainText('Agreements');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});

test('reference photography and persona carousel load and navigate to real workspaces', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const hero = page.locator('.ap-hero-photo');
  await expect(hero).toBeVisible();
  expect(
    await hero.evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBe(1536);
  const carousel = page.getByRole('region', { name: 'Customer outcomes' });
  await expect(carousel).toContainText('Get what you paid for.');
  await carousel.getByRole('button', { name: 'Next customer outcome' }).click();
  await expect(carousel).toContainText('Deliver with payment confidence.');
  await carousel
    .getByRole('button', { name: 'Show Finance teams outcome' })
    .click();
  await expect(carousel).toContainText('Know what you’re paying for.');
  await expect(
    carousel.getByRole('link', { name: 'Explore workspace' }),
  ).toHaveAttribute('href', '/workspace/finance');
  const story = page.locator('#purchase-story');
  const photos = story.locator('.ap-story-stage img');
  await expect(photos).toHaveCount(3);
  for (let index = 0; index < 3; index++) {
    const trigger = story.locator('.ap-cascade h3 button').nth(index);
    if (index > 0) await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(story.locator('.ap-story-stage img:visible')).toHaveCount(1);
    const photo = photos.nth(index);
    await photo.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        photo.evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBe(1536);
    const size = await photo.boundingBox();
    expect(size!.width / size!.height).toBeCloseTo(1.5, 1);
  }
  // Capture the whole page from the top, where the sticky header actually belongs.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({
    path: 'test-results/harmonized-landing-desktop-hero.png',
  });
  await page.screenshot({
    path: 'test-results/harmonized-landing-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.ap-hero-photo')).toBeVisible();
  await page.screenshot({ path: 'test-results/harmonized-landing-mobile.png' });
});

test('account entry routes use working account controls instead of descriptive screens', async ({
  page,
}) => {
  for (const [route, title] of [
    ['/auth/sign-in', 'Sign in'],
    ['/auth/register', 'Create your account'],
    ['/onboarding/organization', 'Set up your workspace'],
  ]) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByTestId('email')).toBeVisible();
    await expect(page.getByTestId(route === '/auth/sign-in' ? 'sign-in' : 'register')).toBeVisible();
  }
});

test('landscape and tablet layouts stay inside the viewport', async ({
  page,
}) => {
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(viewport);
    for (const route of [
      '/',
      '/workspace/buyer',
      '/workspace/finance',
      '/contracts',
      '/start',
    ]) {
      await page.goto(route);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
        `${route} at ${viewport.width}px`,
      ).toBe(true);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  }
});

test('landing and all persona routes use the same loaded Inter font and theme ink', async ({
  page,
}) => {
  for (const theme of ['light', 'dark']) {
    await page.goto('/');
    await page.evaluate(
      (value) => localStorage.setItem('assurapay-landing-theme', value),
      theme,
    );
    for (const route of [
      '/',
      '/start',
      ...[
        'buyer',
        'seller',
        'enterprise',
        'finance',
        'verifier',
        'disputes',
        'compliance',
        'admin',
      ].map((p) => `/workspace/${p}`),
    ]) {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const style = await page.evaluate(async () => {
        await document.fonts.load('500 16px "Inter Variable"');
        await document.fonts.ready;
        const heading = document.querySelector('main h1')!;
        const body = getComputedStyle(document.body);
        const font = getComputedStyle(heading).fontFamily;
        const expected = (theme: string | undefined) =>
          theme === 'dark' ? 'rgb(237, 243, 255)' : 'rgb(15, 27, 53)';
        return {
          font,
          bodyFont: body.fontFamily,
          color: body.color,
          expected: expected(document.documentElement.dataset.theme),
          loaded: [...document.fonts].some(
            (f) => f.family.includes('Inter Variable') && f.status === 'loaded',
          ),
        };
      });
      expect(style.font).toContain('Inter Variable');
      expect(style.bodyFont).toContain('Inter Variable');
      expect(style.color).toBe(style.expected);
      expect(style.loaded).toBe(true);
    }
  }
});

test('desktop application navigation is collapsed, supports keyboard and dismissal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/settlements');
  const trigger = page.locator('.app-navigation__menu');
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  const nav = page.getByRole('navigation', {
    name: 'Application',
    exact: true,
  });
  await expect(nav).toBeHidden();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(8);
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(nav).toBeHidden();
  await trigger.click();
  const panel = await nav.boundingBox();
  expect(panel).not.toBeNull();
  // Click outside the dropdown; the page heading is partially covered by the open panel.
  await page.mouse.click(
    panel!.x + panel!.width + 30,
    panel!.y + panel!.height + 30,
  );
  await expect(nav).toBeHidden();
});

test('persona selector is compact, lists only authorized workspaces and navigates', async ({ page }) => {
  const fixture = await authenticate(page, 'persona', true);
  expect(fixture).toBeTruthy();
  const { workspaceId, userId } = fixture!;
  const mint = async () => {
    const response = await page.request.post('/api/v1/auth/assertion', { data: { workspaceId } });
    expect(response.ok()).toBe(true);
    return { 'x-assurapay-identity-assertion': (await response.json()).assertion };
  };
  const grant = await page.request.post('/api/v1/roles/assignments', {
    headers: await mint(), data: { userId, role: 'PAYMENT_OPERATOR' },
  });
  expect(grant.status(), await grant.text()).toBe(201);
  const contextResponse = await page.request.get('/api/v1/product-context', { headers: await mint() });
  expect(contextResponse.ok()).toBe(true);
  const { workspaces } = (await contextResponse.json()) as {workspaces: string[]};
  expect(workspaces).toContain('finance');
  expect(workspaces).toContain('admin');
  for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await page.goto('/workspace/admin');
    const selector = page.locator('.workspace-disclosure');
    await expect(selector).not.toHaveAttribute('open', '');
    await selector.locator('summary').click();
    await expect(selector.locator('nav')).toBeVisible();
    await expect(selector.locator('nav a')).toHaveCount(workspaces.length);
    const hrefs = await selector.locator('nav a').evaluateAll(links => links.map(link => link.getAttribute('href')));
    expect(hrefs.sort()).toEqual(workspaces.map(id => '/workspace/' + id).sort());
    await selector.locator('a[href="/workspace/finance"]').click();
    await expect(page).toHaveURL(/\/workspace\/finance$/);
    await expect(selector.locator('a[href="/workspace/finance"]')).toHaveAttribute('aria-current', 'page');
    await expect(selector.locator('nav')).toBeHidden();
  }
});

test('descriptive topics cascade while live workflow controls remain exposed', async ({ page }) => {
  await authenticate(page, 'module-overview', true);
  for (const route of [
    '/agreement-intelligence', '/performance-readiness',
    '/enterprise-intelligence', '/enterprise-analytics', '/workflow-intelligence',
  ]) {
    await page.goto(route);
    await expect(page.locator('main .page-intro .lead')).toBeVisible();
    const topics = page.getByRole('region', { name: 'Overview topics' });
    const items = topics.locator('details');
    expect(await items.count()).toBeGreaterThan(2);
    await expect(topics.locator('details[open]')).toHaveCount(1);
    await expect(items.nth(1).locator('p')).toBeHidden();
    await items.nth(1).locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(items.nth(1).locator('p')).toBeVisible();
  }
  for (const [route, stage] of [
    ['/contracts', 'agreements'], ['/performance-blueprint', 'planning'],
    ['/execution-orchestration', 'delivery'], ['/completion-assurance', 'completion'],
    ['/settlement-assurance', 'settlement'], ['/settlement-execution', 'finance'],
  ]) {
    await page.goto(route);
    await expect(page.locator('main .page-intro .lead')).toBeVisible();
    await expect(page.getByTestId('lifecycle-' + stage)).toBeVisible();
    await expect(page.locator('#stage-' + stage)).toBeVisible();
  }
});
