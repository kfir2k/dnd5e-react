import { expect, type Page } from '@playwright/test';

/** Call it before a cast, and what it returns after: was the spell drawn? The page itself takes note, since on a slow machine the
 *  two seconds of a cast can be over before the click that began it has answered. */
export async function watchStage(page: Page) {
  await page.evaluate(() => {
    const c = document.querySelector<HTMLElement>('.cast-stage')!;
    delete c.dataset.played;
    new MutationObserver((_, me) => {
      c.dataset.played = '';
      me.disconnect();
    }).observe(c, { attributes: true, attributeFilter: ['hidden'] });
  });
  return () => expect(page.locator('.cast-stage')).toHaveAttribute('data-played');
}
