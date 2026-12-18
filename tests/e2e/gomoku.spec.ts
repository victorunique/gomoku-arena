import { expect, test, type Page } from '@playwright/test';

async function clickIntersection(page: Page, col: number, row: number): Promise<void> {
  const stage = page.getByTestId('board-stage');
  const box = await stage.boundingBox();
  if (box === null) throw new Error('Missing board stage');
  const x = box.x + ((col + 0.5) / 15) * box.width;
  const y = box.y + ((14.5 - row) / 15) * box.height;
  await page.mouse.click(x, y);
  const idx = row * 15 + col;
  await expect(page.locator(`[data-index="${idx}"]`)).toHaveAttribute('aria-label', /last move/);
}

test.describe('Gomoku Arena E2E', () => {
  test('Classic (default) mode: defaults, Computer-first immediate AI move, and Play Again keeps choice', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 856 });
    await page.goto('/');

    // Setup defaults: Play vs Computer + Classic + You (Black) + Easy
    await expect(page.getByTestId('mode-cpu')).toHaveAttribute('data-checked', 'true');
    await expect(page.getByTestId('opening-basic')).toHaveAttribute('data-checked', 'true');
    await expect(page.getByTestId('first-P1')).toHaveAttribute('data-checked', 'true');
    await expect(page.getByTestId('level-easy')).toHaveAttribute('data-checked', 'true');

    // Choose Computer (Black) goes first -> start -> Computer immediately places H8 (112)
    await page.getByTestId('first-P2').click();
    await page.getByTestId('btn-start').click();
    await expect(page.locator('[data-index="112"]')).toHaveAttribute('aria-label', 'H8, black, last move', { timeout: 5000 });
    await expect(page.getByTestId('turn-heading')).toContainText('Your turn');

    // Resign via More -> Play Again keeps Computer going first
    await page.getByTestId('btn-more').click();
    await page.getByTestId('more-resign').click();
    await page.getByTestId('btn-confirm-resign').click();
    await expect(page.getByTestId('btn-play-again')).toBeVisible();
    await page.getByTestId('btn-play-again').click();
    await expect(page.locator('[data-index="112"]')).toHaveAttribute('aria-label', 'H8, black, last move', { timeout: 5000 });
  });

  test('Pro (Swap2) mode: Two Players full Swap2 Add-Two flow, exact-5 win, and Play Again opener swap', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 856 });
    await page.goto('/');

    // Switch to Two Players -> difficulty & first-move hidden -> select Pro (Swap2)
    await page.getByTestId('mode-local').click();
    await expect(page.getByTestId('level-easy')).toHaveCount(0);
    await expect(page.getByTestId('first-P1')).toHaveCount(0);
    await page.getByTestId('opening-swap2').click();
    await page.getByTestId('btn-start').click();

    // S1: Player 1 places H8 (7,7), I8 (8,7), H9 (7,8)
    await expect(page.getByTestId('turn-heading')).toContainText('Player 1');
    await clickIntersection(page, 7, 7);
    await clickIntersection(page, 8, 7);
    await clickIntersection(page, 7, 8);

    // S2: Player 2 chooses Add Two Stones, places G7 (6,6) white and J9 (9,8) black
    await expect(page.getByTestId('btn-add-two')).toBeVisible();
    await page.getByTestId('btn-add-two').click();
    await expect(page.getByTestId('turn-heading')).toContainText('white');
    await clickIntersection(page, 6, 6);
    await clickIntersection(page, 9, 8);

    // S4: Player 1 chooses White -> Player 1 plays White move 6 (no Add Two button in S4)
    await expect(page.getByTestId('btn-add-two')).toHaveCount(0);
    await page.getByTestId('btn-choose-white').click();
    await expect(page.getByTestId('turn-heading')).toContainText("Player 1's turn");

    // Hint works in S5 and hides cleanly
    await page.getByTestId('btn-hint').click();
    await expect(page.getByTestId('btn-hint')).toContainText('Hide Hint');
    await page.getByTestId('btn-hint').click();
    await expect(page.getByTestId('btn-hint')).toContainText('Hint');

    // Play out an exact-5 horizontal win for Player 1 (White): A1..E1 vs Black A2..D2
    await clickIntersection(page, 0, 0); // P1 W A1
    await clickIntersection(page, 0, 1); // P2 B A2
    await clickIntersection(page, 1, 0); // P1 W B1
    await clickIntersection(page, 1, 1); // P2 B B2
    await clickIntersection(page, 2, 0); // P1 W C1
    await clickIntersection(page, 2, 1); // P2 B C2
    await clickIntersection(page, 3, 0); // P1 W D1
    await clickIntersection(page, 3, 1); // P2 B D2
    await clickIntersection(page, 4, 0); // P1 W E1 -> 5 in a row!

    await expect(page.getByTestId('turn-heading')).toContainText('Player 1 wins!');
    await expect(page.getByTestId('btn-play-again')).toBeVisible();

    // Play Again in Pro (Swap2) swaps opener to Player 2
    await page.getByTestId('btn-play-again').click();
    await expect(page.getByTestId('turn-heading')).toContainText('Player 2');
  });

  test('Classic Play vs Computer: reload resume, theme toggle, keyboard placement, and offline resilience', async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 856 });
    await page.goto('/');

    // Toggle Dark mode
    await page.getByTestId('btn-theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Start default Classic CPU game (You go first as Black)
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('turn-heading')).toContainText('Your turn');

    // Place first stone via keyboard (focus H8 -> Enter) -> CPU replies automatically
    const h8Cell = page.locator('[data-index="112"]');
    await h8Cell.focus();
    await page.keyboard.press('Enter');
    await expect(h8Cell).toHaveAttribute('aria-label', /H8, black/);
    await expect(page.getByTestId('turn-heading')).toContainText('Your turn', { timeout: 5000 });

    // Reload -> Resume screen appears with Resume Game
    await page.reload();
    await expect(page.getByTestId('btn-resume')).toBeVisible();
    await page.getByTestId('btn-resume').click();
    await expect(h8Cell).toHaveAttribute('aria-label', /H8, black/);

    // Go offline after initial load and play another move -> CPU responds offline!
    await context.setOffline(true);
    await clickIntersection(page, 0, 0); // A1 black
    await expect(page.getByTestId('turn-heading')).toContainText('Your turn', { timeout: 5000 });
    await context.setOffline(false);
  });

  test('Responsive layouts across tablet, mobile portrait (390 & 320), compact landscape (667x375) have zero horizontal overflow', async ({ page }) => {
    const viewports = [
      { width: 1280, height: 856 },
      { width: 1024, height: 768 },
      { width: 716, height: 800 },
      { width: 715, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
      { width: 667, height: 375 },
    ];

    await page.goto('/');
    await page.getByTestId('mode-local').click();
    await page.getByTestId('btn-start').click();

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBe(false);
    }

    // Zoom in and pan controls work on mobile portrait
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('btn-zoom').click();
    await expect(page.getByTestId('pan-left')).toBeVisible();
    await page.getByTestId('pan-right').click();
    await page.getByTestId('btn-zoom').click();
    await expect(page.getByTestId('pan-left')).toHaveCount(0);
  });
});
