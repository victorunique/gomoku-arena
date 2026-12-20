import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('WCAG 2.2 AA accessibility audit', () => {
  test('Setup screen passes axe-core in Classic and Pro (Swap2) views', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 856 });
    await page.goto('/');

    const classicResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(classicResults.violations).toEqual([]);

    await page.getByTestId('opening-swap2').click();
    const proResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(proResults.violations).toEqual([]);
  });

  test('Arena play screen passes axe-core with active board and dialogs', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 856 });
    await page.goto('/');
    await page.getByTestId('mode-local').click();
    await page.getByTestId('btn-start').click();

    const arenaResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(arenaResults.violations).toEqual([]);

    await page.getByTestId('btn-help').click();
    const helpResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(helpResults.violations).toEqual([]);
  });
});
