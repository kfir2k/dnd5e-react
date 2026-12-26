import { type BrowserContext, expect, type Page, test } from '@playwright/test';

// The DM's live map, over the same-browser table. Any uncaught error or console error fails the test.
let errors: string[] = [];
const watch = (page: Page) => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
};
test.beforeEach(({ page }) => {
  errors = [];
  watch(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const local = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    if (location.protocol.startsWith('http')) localStorage.setItem('dnd5e-binder-party-local', '1');
  });

/** A player's own device: its own character, table memory and maps, though the tabs share one storage. */
async function player(ctx: BrowserContext, code: string, busy = false) {
  const page = await ctx.newPage();
  watch(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.addInitScript(() => {
    const id = 't-mira';
    const real = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    const mine: Record<string, string> = {
      'dnd5e-binder-table-v1': 'table',
      'dnd5e-binder-maps-v3': 'maps',
    };
    Storage.prototype.getItem = function (k: string) {
      if (this === localStorage && k === 'dnd5e-binder-roster-v1')
        return JSON.stringify({ list: [id], active: id, meta: { [id]: { t: 1 } } });
      if (this === localStorage && mine[k]) return real.call(sessionStorage, mine[k]);
      if (this === localStorage && k === `dnd5e-binder-char-${id}`)
        return real.call(this, k) ?? JSON.stringify({ name: 'Mira', classId: 'ranger', level: 3 });
      return real.call(this, k);
    };
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === localStorage && k === 'dnd5e-binder-roster-v1') return;
      if (this === localStorage && mine[k]) return set.call(sessionStorage, mine[k], v);
      set.call(this, k, v);
    };
  });
  await tap(page);
  await page.goto(`/#table=${code}`);
  await page.click('.pt-invite .pt-primary');
  await expect(page.locator('#ptGrid')).toContainText('Mira');
  if (!busy) await page.click('#partyModal .close-x');
  return page;
}

/** Red on the left, green on the right: what is uncovered and what is secret can be told apart by one pixel. */
async function twoHalves(page: Page) {
  const url = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 600;
    const g = c.getContext('2d')!;
    g.fillStyle = '#c81e1e';
    g.fillRect(0, 0, 500, 600);
    g.fillStyle = '#1ec83c';
    g.fillRect(500, 0, 500, 600);
    const url = c.toDataURL('image/png');
    c.width = 0;
    return url;
  });
  return { name: 'The_Valley.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') };
}

/** Listens to the table itself: everything that was sent there, whatever a player's screen makes of it. */
async function listen(ctx: BrowserContext, code: string) {
  const spy = await ctx.newPage();
  await spy.goto('/');
  await spy.evaluate(c => {
    (window as any).heard = [];
    new BroadcastChannel(`dnd5e-binder-party-${c}`).onmessage = e => (window as any).heard.push(e.data);
  }, code);
  return {
    sent: () => spy.evaluate(() => (window as any).heard.filter((m: any) => m.t === 'live')) as Promise<any[]>,
    everything: () => spy.evaluate(() => JSON.stringify((window as any).heard)),
  };
}
/** Keeps all that reaches a player's device over the direct link, before the binder makes anything of it. */
const tap = (page: Page) =>
  page.addInitScript(() => {
    const got: { i: number; bytes: number[] }[] = [];
    const heads: any[] = [];
    Object.assign(window, { got, heads });
    const real = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (...a) {
      const ch = real.apply(this, a);
      ch.addEventListener('message', e => {
        if (typeof e.data === 'string') {
          const m = JSON.parse(e.data);
          heads.push(m);
          if (m.t === 'tile') got.push({ i: m.i, bytes: [] });
        } else if (heads.at(-1).t === 'tile') got.at(-1)!.bytes.push(...new Uint8Array(e.data));
      });
      return ch;
    };
  });
/** Every square that ever came, as the brightest red and green in it. */
const squares = (page: Page) =>
  page.evaluate(async () => {
    const out: { i: number; red: number; green: number }[] = [];
    for (const { i, bytes } of (window as any).got) {
      if (!bytes.length) continue;
      const img = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const { data } = g.getImageData(0, 0, img.width, img.height);
      let [red, green] = [0, 0];
      for (let p = 0; p < data.length; p += 4) {
        red = Math.max(red, data[p] - data[p + 1]);
        green = Math.max(green, data[p + 1] - data[p]);
      }
      out.push({ i, red, green });
    }
    return out;
  });
/** The colour of a spot (fractions) on the player's map: 'red', 'green' or 'black'. */
const colour = (page: Page, x: number, y: number) =>
  page.locator('#lmImg').evaluate(
    (el, [px, py]) => {
      // The map at every size it is kept in: they have to agree.
      const all = [...el.querySelectorAll('canvas')].map(c => {
        const [r, g, b] = c.getContext('2d')!.getImageData(px * c.width, py * c.height, 1, 1).data;
        return r + g + b < 12 ? 'black' : r > g ? 'red' : 'green';
      });
      return [...new Set(all)].join(' and ');
    },
    [x, y],
  );

/** A spot of the DM's map, by fractions of the picture, on screen. */
async function spot(page: Page, x: number, y: number) {
  const b = (await page.locator('#mapImg').boundingBox())!;
  return { x: b.x + b.width * x, y: b.y + b.height * y };
}
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await spot(page, ...from);
  const b = await spot(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}
/** The menu of a spot, as a mouse asks for it. */
async function hold(page: Page, x: number, y: number) {
  const at = await spot(page, x, y);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect(page.locator('#lmSpot')).toBeVisible();
}
async function addPin(page: Page, x: number, y: number, label: string, shown: boolean) {
  await hold(page, x, y);
  await page.click('#lmSpot button:has-text("Place")');
  await page.fill('#mapSelLabel', label);
  if (shown) await page.check('#lmPinShown');
  await page.click('#mapPinDoneBtn');
}

async function dmScreen(page: Page, context: BrowserContext) {
  await local(context);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.click('#charsBtn');
  await page.click('#dmOpen');
}
async function setUp(page: Page, context: BrowserContext) {
  await dmScreen(page, context);
  await page.click('#dmPartyBtn');
  await page.click('#dmParty #ptOpen');
  const code = (await page.locator('#dmParty .pt-code').textContent())!.replace('-', '');
  await page.click('#dmParty .close-x');
  return code;
}

test('the DM uncovers, pins and talks; players get only that', async ({ page, context }) => {
  const code = await setUp(page, context);
  const table = await listen(context, code);
  const mira = await player(context, code);

  await page.bringToFront();
  await page.click('#dmMapBtn');
  await page.setInputFiles('#mapImageFile', await twoHalves(page));
  await expect(page.locator('#lmFog')).toBeVisible();
  await addPin(page, 0.2, 0.55, 'Old Mill', true);
  await addPin(page, 0.8, 0.55, 'Lich lair', false);
  // Nothing at all has been sent before "Share with players".
  expect(await table.sent()).toEqual([]);

  await page.click('#lmGo');
  await expect(page.locator('#lmState')).toHaveText('Live · 1');
  // It starts fully covered: the map is there, and nothing of its picture has been sent.
  await expect(mira.locator('#lmImg')).toBeVisible();
  expect(await colour(mira, 0.25, 0.5)).toBe('black');
  expect(await squares(mira)).toEqual([]);

  // On a new map the DM's next drag already uncovers.
  await expect(page.locator('#lmTool-reveal')).toHaveAttribute('aria-pressed', 'true');
  await drag(page, [0.02, 0.2], [0.45, 0.8]);
  await page.keyboard.press('KeyV');
  await expect(page.locator('#lmTool-move')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('red');
  for (const at of [0.55, 0.75, 0.98]) expect(await colour(mira, at, 0.5)).toBe('black');
  expect(await colour(mira, 0.25, 0.1)).toBe('black');
  // Nothing of the covered half has ever reached their device, and no picture at all went through the table.
  const secret = async () => {
    for (const s of await squares(mira)) {
      expect(s.green).toBeLessThan(12);
      expect([0, 2]).toContain(s.i);
    }
  };
  await secret();
  expect(await table.everything()).not.toMatch(/data:image/);
  const said = JSON.stringify(await table.sent());
  expect(said).toContain('Old Mill');
  expect(said).not.toContain('Lich');

  // It has opened on the player's screen by itself.
  await mira.bringToFront();
  await expect(mira.locator('#lmImg')).toBeVisible();
  await expect(mira.locator('#lmNotice')).toHaveCount(0);
  await expect(mira.locator('#lmPlayer .map-pin')).toHaveCount(1);
  // A pin prepared beforehand arrives with the map; it isn't news of its own.
  await expect(mira.locator('#lmFeed')).toContainText('The Valley');
  await expect(mira.locator('#lmPlayerState')).toHaveText('Live: the DM is showing this');
  await mira.locator('#lmPlayer .map-pin').click();
  await expect(mira.locator('#lmPinCard')).toContainText('Old Mill');

  // A pin taken back is gone from their map; one shown during the session is announced, until it is taken back.
  await page.bringToFront();
  await page.locator('#mapPinLayer .map-pin', { hasText: 'Old Mill' }).click();
  await page.uncheck('#lmPinShown');
  await expect(mira.locator('#lmPlayer .map-pin')).toHaveCount(0);
  await page.check('#lmPinShown');
  await expect(mira.locator('#lmFeed')).toContainText('Old Mill');
  await page.uncheck('#lmPinShown');
  await expect(mira.locator('#lmFeed')).not.toContainText('Old Mill');
  await page.check('#lmPinShown');
  await page.click('#mapPinDoneBtn');
  await expect(mira.locator('#lmPlayer .map-pin')).toHaveCount(1);

  await page.click('#lmLive');
  await expect(page.locator('#lmPeople li')).toHaveText('MiraHas the map');
  await page.fill('#lmMsg', 'The wheel is still turning.');
  await page.press('#lmMsg', 'Enter');
  await expect(mira.locator('#lmFeed')).toContainText('The wheel is still turning.');
  await page.setInputFiles('#lmPictureFile', await twoHalves(page));
  await expect(mira.locator('#lmShot img')).toBeVisible();
  await mira.click('#lmShotClose');

  await page.keyboard.press('Escape');
  await expect(page.locator('#lmPanel')).toHaveCount(0);
  await hold(page, 0.3, 0.7);
  await page.click('#lmPing');
  await expect(mira.locator('#lmPlayer .lm-pingmark')).toHaveCount(1);

  const view = () => mira.locator('#lmStage .map-viewport').evaluate(el => (el as HTMLElement).style.transform);
  const before = await view();
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  await hold(page, 0.3, 0.6);
  await page.click('#lmBring');
  await expect.poll(view).not.toBe(before);
  // Back in their sheet, a call brings them to the map; a finger pointing only asks.
  await mira.click('#mapClose');
  await page.keyboard.press('0');
  await page.waitForTimeout(350);
  await hold(page, 0.2, 0.7);
  await page.click('#lmPing');
  await expect(mira.locator('#lmNotice')).toContainText('pointing at the map');
  await expect(mira.locator('#lmImg')).toHaveCount(0);
  await hold(page, 0.2, 0.7);
  await page.click('#lmBring');
  await expect(mira.locator('#lmImg')).toBeVisible();

  // A reload of the DM's tab picks the session up again.
  await page.reload();
  await expect(page.locator('#dmMapBtn')).toContainText('Live');
  await expect(mira.locator('#lmPlayerState')).toHaveText('Live: the DM is showing this');
  await page.click('#dmMapBtn');
  await expect(page.locator('#lmState')).toHaveText('Live · 1');
  await expect(page.locator('#lmFog')).toBeVisible();
  await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('red');
  // What was uncovered is still uncovered, and more can be.
  await page.click('#lmTool-reveal');
  await page.click('#lmShape-32');
  await page.keyboard.press('0');
  await page.waitForTimeout(350);
  expect(await colour(mira, 0.2, 0.9)).toBe('black');
  await drag(page, [0.15, 0.9], [0.25, 0.9]);
  await expect.poll(() => colour(mira, 0.2, 0.9)).toBe('red');
  expect(await colour(mira, 0.25, 0.5)).toBe('red');
  await secret();
  expect(JSON.stringify(await table.sent())).not.toContain('Lich');
  await page.click('#lmUndo');
  await expect.poll(() => colour(mira, 0.2, 0.9)).toBe('black');
  // Somebody who joins late has it all as well.
  const late = await player(context, code);
  await late.click('#mapBtn');
  await expect.poll(() => colour(late, 0.25, 0.5)).toBe('red');
  await late.close();
  await page.bringToFront();
  await page.keyboard.press('Escape');
  await page.click('#mapMenuBtn');
  const chooser = page.waitForEvent('filechooser');
  await page.click('#mapReplaceBtn');
  await (await chooser).setFiles(await twoHalves(page));
  await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('black');
  // Something for them to keep.
  await drag(page, [0.02, 0.2], [0.45, 0.8]);
  await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('red');

  // Stop: nothing more is sent, and the player keeps what they saw, also after a reload.
  await page.click('#lmLive');
  await page.click('#lmStop');
  await expect(page.locator('#lmGo')).toBeVisible();
  await expect(mira.locator('#lmPlayerState')).toHaveText('Not live: this is what you saw last');
  await expect(mira.locator('#lmImg')).toBeVisible();
  const count = (await table.sent()).length;
  await page.click('#lmAll');
  await page.waitForTimeout(800);
  expect((await table.sent()).length).toBe(count);
  expect(await colour(mira, 0.75, 0.5)).toBe('black');
  await mira.reload();
  await mira.click('#mapBtn');
  await expect(mira.locator('#lmImg')).toBeVisible();
  await expect(mira.locator('#lmPlayer .map-pin')).toHaveCount(1);
  await expect(mira.locator('#lmFeed')).toContainText('The wheel is still turning.');
  await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('red');
  expect(await colour(mira, 0.75, 0.5)).toBe('black');
});

test('a player the DM’s device can’t reach is told so, and one tap tries again', async ({ page, context }) => {
  const code = await setUp(page, context);
  const mira = await player(context, code);
  // A network that keeps devices apart: their introductions never lead anywhere.
  await mira.evaluate(() => {
    const real = RTCPeerConnection.prototype.setRemoteDescription;
    (window as any).join = () => {
      RTCPeerConnection.prototype.setRemoteDescription = real;
    };
    RTCPeerConnection.prototype.setRemoteDescription = () => Promise.resolve();
  });
  await page.bringToFront();
  await page.click('#dmMapBtn');
  await page.setInputFiles('#mapImageFile', await twoHalves(page));
  await expect(page.locator('#lmFog')).toBeVisible();
  await drag(page, [0.02, 0.2], [0.45, 0.8]);
  await page.click('#lmGo');
  await page.click('#lmLive');
  await expect(page.locator('#lmPeople li')).toHaveAttribute('data-link', 'connecting');
  await expect(page.locator('#lmPeople li')).toHaveText('MiraCan’t be reached', { timeout: 20_000 });
  await expect(page.locator('#lmReach')).toBeVisible();
  // The words still come through, and say why the map doesn't.
  await mira.bringToFront();
  await expect(mira.locator('#lmNotice')).toContainText('The DM is showing a map');
  await mira.click('#lmLook');
  await expect(mira.locator('#lmLost')).toContainText('Join the same Wi-Fi');
  await mira.evaluate(() => (window as any).join());
  await mira.click('#lmRetry');
  await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('red');
  await expect(mira.locator('#lmLost')).toHaveCount(0);
  await expect(page.locator('#lmPeople li')).toHaveAttribute('data-link', 'on');
});

test('a closed map gives its memory back, and a small picture is said to be one', async ({ page, context }) => {
  // Safari has a limit for all of a page's canvases, also the discarded ones: past it, a map came out at an eighth.
  await context.addInitScript(() => {
    const all: HTMLCanvasElement[] = [];
    const real = Document.prototype.createElement;
    Document.prototype.createElement = function (this: Document, ...a: [string]) {
      const el = real.apply(this, a);
      if (el instanceof HTMLCanvasElement) all.push(el);
      return el;
    } as typeof real;
    // Pixels held by canvases that are no longer on the page (the small ones of the backdrop aside).
    (window as any).wasted = () =>
      all.filter(c => !c.isConnected && c.width * c.height > 100_000).reduce((n, c) => n + c.width * c.height, 0);
  });
  // While anything moves on the page, Chrome holds toBlob() back for a second each time: the map may not wait for it.
  await context.addInitScript(() => {
    HTMLCanvasElement.prototype.toBlob = () => {};
  });
  // Against tracking, Safari changes what is read back from a canvas: opaque black comes back a little less than opaque.
  await context.addInitScript(() => {
    const real = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...a: [number, number, number, number]) {
      const d = real.apply(this, a);
      for (let i = 0; i < d.data.length; i += 4)
        if (d.data[i + 3] && !d.data[i] && !d.data[i + 1] && !d.data[i + 2]) d.data[i + 3] -= 3;
      return d;
    };
  });
  const wasted = (p: Page) => p.evaluate(() => (window as any).wasted() as number);
  const code = await setUp(page, context);
  const mira = await player(context, code);
  await page.bringToFront();
  await page.click('#dmMapBtn');
  await page.setInputFiles('#mapImageFile', await twoHalves(page));
  await page.click('#lmGo');
  await drag(page, [0.02, 0.2], [0.45, 0.8]);
  await drag(page, [0.1, 0.1], [0.3, 0.4]);
  for (let n = 0; n < 3; n++) {
    await expect(mira.locator('#lmImg')).toBeVisible();
    await expect.poll(() => colour(mira, 0.25, 0.5)).toBe('red');
    // Full size, and still nothing of what is covered.
    expect(await mira.locator('#lmImg canvas').first().getAttribute('width')).toBe('1000');
    expect(await colour(mira, 0.75, 0.5)).toBe('black');
    await mira.click('#mapClose');
    await expect(mira.locator('#lmImg')).toHaveCount(0);
    expect(await wasted(mira)).toBe(0);
    await mira.click('#mapBtn');
  }
  await expect.poll(() => wasted(page)).toBe(0);

  // The DM is told what the picture can give, and can change it there.
  await page.click('#lmLive');
  await expect(page.locator('#lmSoft')).toContainText('1000 × 600');
  const chosen = page.waitForEvent('filechooser');
  await page.click('#lmSoft button');
  const url = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 3200;
    c.height = 1900;
    c.getContext('2d')!.fillRect(0, 0, 3200, 1900);
    const u = c.toDataURL('image/jpeg');
    c.width = 0;
    return u;
  });
  await (await chosen).setFiles({
    name: 'Large.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(url.split(',')[1], 'base64'),
  });
  await expect(page.locator('#mapImg')).toHaveCSS('width', '3200px');
  await page.click('#lmLive');
  await expect(page.locator('#lmPeople')).toBeVisible();
  await expect(page.locator('#lmSoft')).toHaveCount(0);
});

test('covering needs no table, and nothing about a player’s own maps changes', async ({ page, context }) => {
  await local(context);
  await page.goto('/');
  await page.click('#mapBtn');
  await page.setInputFiles('#mapImageFile', await twoHalves(page));
  await expect(page.locator('#mapImg')).toBeVisible();
  // Their own window has none of the DM's tools and no extra tab.
  await expect(page.locator('#mapModal [id^=lm]')).toHaveCount(0);
  await page.click('#mapClose');

  await page.click('#charsBtn');
  await page.click('#dmOpen');
  await page.click('#dmMapBtn');
  // Covering works before there is any table, and Escape steps back before it closes.
  await page.click('#lmTool-hide');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mapModal')).toBeVisible();
  await expect(page.locator('#lmTool-hide')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mapModal')).toBeHidden();
});

test('one tap opens a table and shares; a busy player is asked, and a view can be followed', async ({
  page,
  context,
}) => {
  await dmScreen(page, context);
  await page.click('#dmMapBtn');
  await page.setInputFiles('#mapImageFile', await twoHalves(page));
  await expect(page.locator('#lmTip')).toBeVisible();
  await drag(page, [0.05, 0.1], [0.95, 0.75]);
  await expect(page.locator('#lmTip')).toHaveCount(0);
  await page.click('#lmGo');
  // Nobody is there yet: the panel says how to let them in.
  await expect(page.locator('#lmState')).toHaveText('Live');
  await expect(page.locator('#lmPanel .pt-qrbox')).toBeVisible();
  const code = (await page.locator('#lmPanel .pt-code').textContent())!.replace('-', '');
  // The party's window was open when the map arrived, so it waited to be asked for.
  const mira = await player(context, code, true);
  await expect(mira.locator('#lmNotice')).toContainText('The DM is showing a map');
  await mira.click('#partyModal .close-x');
  await expect(mira.locator('#mapModal')).toBeHidden();
  await mira.click('#lmLook');
  await expect(mira.locator('#lmImg')).toBeVisible();

  await page.bringToFront();
  await expect(page.locator('#lmState')).toHaveText('Live · 1');
  await page.check('#lmSetFollow');
  await page.check('#lmSetPins');
  await page.keyboard.press('Escape');
  const view = () => mira.locator('#lmStage .map-viewport').evaluate(el => (el as HTMLElement).style.transform);
  await page.waitForTimeout(500);
  const before = await view();
  await page.keyboard.press('+');
  await expect.poll(view, { timeout: 9000 }).not.toBe(before);
  // Looking around by hand is left alone, until they ask for the DM's view again.
  await mira.bringToFront();
  await mira.locator('#lmStage button[aria-label="Zoom out"]').click();
  await expect(mira.locator('#lmBack')).toBeVisible();
  await page.waitForTimeout(500);
  const mine = await view();
  await page.bringToFront();
  await page.keyboard.press('+');
  await page.waitForTimeout(1200);
  expect(await view()).toBe(mine);
  await mira.bringToFront();
  await mira.click('#lmBack');
  await expect.poll(view).not.toBe(mine);
  await expect(mira.locator('#lmBack')).toHaveCount(0);
  // A view that moves is no news to a sheet; the way back to the map is marked.
  await mira.click('#mapClose');
  await page.bringToFront();
  await page.keyboard.press('0');
  await page.waitForTimeout(1000);
  await expect(mira.locator('#lmNotice')).toHaveCount(0);
  await expect(mira.locator('#mapBtn')).toHaveClass(/lm-live/);

  // A new pin is theirs at once now, and what the DM previews is what they have.
  await hold(page, 0.4, 0.4);
  await page.click('#lmSpot button:has-text("Quest")');
  await page.fill('#mapSelLabel', 'The ford');
  await expect(page.locator('#lmPinShown')).toBeChecked();
  await expect(mira.locator('#lmNotice')).toContainText('The ford');
  await page.uncheck('#lmPinShown');
  await page.click('#mapPinDoneBtn');
  await page.click('#lmPreview');
  await expect(page.locator('#mapPinLayer .map-pin')).toBeHidden();
  await expect(mira.locator('#lmNotice')).toHaveCount(0);

  // Another map is not shown just because the DM looks at it.
  await page.setInputFiles('#mapImageFile', { ...(await twoHalves(page)), name: 'The_Crypt.png' });
  await expect(page.locator('#lmElse')).toContainText('The Valley');
  await expect(mira.locator('#mapModal')).toBeHidden();
  await page.click('#lmShow');
  await expect(mira.locator('#lmPlayer .lm-mapname')).toHaveText('The Crypt');
});

test('a finger resting on the map opens its menu, and moving it only moves the map', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 820, height: 1180 } });
  const page = await context.newPage();
  watch(page);
  await dmScreen(page, context);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.click('#dmMapBtn');
  await page.setInputFiles('#mapImageFile', await twoHalves(page));
  await expect(page.locator('#lmFog')).toBeVisible();
  await page.click('#lmTool-move');
  const cdp = await context.newCDPSession(page);
  const at = await spot(page, 0.5, 0.5);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = at.x, y = at.y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart');
  await touch('touchMove', at.x + 40, at.y);
  await page.waitForTimeout(700);
  await touch('touchEnd');
  await expect(page.locator('#lmSpot')).toHaveCount(0);
  await touch('touchStart');
  await page.waitForTimeout(700);
  await touch('touchEnd');
  await expect(page.locator('#lmSpot')).toBeVisible();
  // Before sharing there is nobody to point for: only pins.
  await expect(page.locator('#lmPing')).toHaveCount(0);
  await page.locator('#lmSpot button', { hasText: 'Danger' }).tap();
  await expect(page.locator('#mapPinLayer .map-pin')).toHaveCount(1);
  await expect(page.locator('#lmSpot')).toHaveCount(0);
  await context.close();
});
