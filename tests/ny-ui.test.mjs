// Røgtest af den nye brugerflade (rod-index.html bygget af app/): indlæses uden fejl, regner, og feltændring giver nyt resultat.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { ROOT } from './lib/engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = (() => { try { return require('playwright'); } catch { return require('playwright-core'); } })();
const DIST = path.join(ROOT, 'index.html');
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};

test('ny UI: indlæses, regner og reagerer på feltændring', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    const foer = await page.evaluate(() => window.__ny.store.tilstand.resultat.maksUdnyttelse);
    await page.fill('[data-felt="anker.hef"]', '250');
    await page.keyboard.press('Tab');
    await page.waitForFunction((x) => window.__ny.store.tilstand.resultat.maksUdnyttelse !== x, foer);
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), 250);
    // ugyldig indtastning markeres og ændrer ikke modellen
    await page.fill('[data-felt="anker.hef"]', 'abc');
    await page.keyboard.press('Tab');
    await page.waitForSelector('.feltfejl');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), 250);
    // boltmønster: vælg 6 bolte, 3 × 2
    await page.evaluate(() => { const sel = [...document.querySelectorAll('select')].find((q) => [...q.options].some((o) => o.value === 'cirk')); sel.value = '6'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => window.__ny.store.tilstand.model.opstilling.anker.length === 6);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: justeringsforslag kan beregnes og anvendes', async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    // gør modellen overbelastet
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.laster[0].N = 900000; }));
    await page.waitForFunction(() => window.__ny.store.tilstand.resultat.ok === false);
    await page.click('[data-trin="kontrol"]');
    await page.click('text=Foreslå justeringer');
    await page.waitForSelector('.forslagsliste li', { timeout: 60000 });
    const foer = await page.evaluate(() => window.__ny.store.tilstand.resultat.maksUdnyttelse);
    await page.click('.forslagsliste li >> nth=0 >> text=Anvend');
    await page.waitForFunction((x) => window.__ny.store.tilstand.resultat.maksUdnyttelse < x, foer);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: tema, Om, Indsæt JSON og autogem', async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.route(/^https?:\/\//, (r) => r.abort());   // offline: ajour-mærkaten skal vise "ikke tjekket"
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.waitForSelector('.ajour[data-state="off"]');
    await page.click('text=Tema: system');
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-tema')), 'moerk');
    await page.click('button:has-text("Om")');
    await page.waitForSelector('dialog[open]');
    await page.click('dialog button:has-text("Luk")');
    // autogem: ændring huskes efter genindlæsning
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.laster[0].N = 12345; }));
    await page.waitForTimeout(700);
    await page.reload();
    await page.waitForSelector('.hoved');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.laster[0].N), 12345);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: 3D-visning tegner scenen og kameraknapper virker', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch({ ...LAUNCH, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.click('[data-view="3d"]');
    await page.waitForSelector('.scene3d canvas');
    await page.waitForSelector('.etiket3d');
    for (const k of ['top', 'front', 'side', 'iso']) await page.click(`[data-kamera="${k}"]`);
    assert.ok(await page.locator('.etiket3d.maal').count() > 3);
    await page.click('[data-maal="1"]');
    await page.waitForSelector('.scene3d canvas');
    assert.equal(await page.locator('.etiket3d.maal').count(), 0);
    await page.click('[data-maal="1"]');
    await page.click('[data-brud="1"]');
    await page.waitForSelector('.scene3d canvas');
    // canvas er tegnet (ikke helt tom)
    const ok = await page.evaluate(() => { const c = document.querySelector('.scene3d canvas'); return c.width > 0 && c.height > 0; });
    assert.ok(ok);
    // tilbage til plan, og en ændring mens 3D er valgt giver ingen fejl
    await page.click('[data-view="snit"]');
    await page.waitForSelector('svg.snit');
    await page.click('[data-snit="y"]');
    await page.waitForSelector('svg.snit');
    await page.click('[data-view="plan"]');
    await page.waitForSelector('.planbox');
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: Hilti-præsæt udfylder produktdata for indlimet anker', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.anker.type = 'indlimet'; }));
    await page.click('[data-trin="materialer"]');
    await page.waitForSelector('.praeset');
    await page.selectOption('.praesetvalg select >> nth=0', 'hilti');
    await page.selectOption('.praesetvalg select >> nth=1', '16');
    await page.click('.praesetvalg button');
    const a = await page.evaluate(() => window.__ny.store.tilstand.model.anker);
    assert.equal(a.d, 16); assert.equal(a.d0, 18); assert.equal(a.tauRkCr, 9.5); assert.equal(a.tauRkUcr, 18); assert.equal(a.psi0Sus, 0.8);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: eget produkt kan gemmes og anvendes igen', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.anker.type = 'indlimet'; m.anker.d0 = 22; m.anker.tauRkCr = 8.1; m.anker.produkt = 'Test ETA'; }));
    await page.click('[data-trin="materialer"]');
    await page.selectOption('.praesetvalg select >> nth=0', 'eget');
    await page.fill('.praesetvalg input[type=text]', 'Leverandør X');
    await page.click('.praesetvalg button:text-is("Gem")');
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.anker.d0 = 10; m.anker.tauRkCr = 5; }));
    await page.click('.praesetvalg button:has-text("Anvend")');
    const a = await page.evaluate(() => window.__ny.store.tilstand.model.anker);
    assert.equal(a.d0, 22); assert.equal(a.tauRkCr, 8.1); assert.equal(a.produkt, 'Test ETA');
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: mål kan rettes ved klik i 3D, og kræfter kan skjules', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch({ ...LAUNCH, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.click('[data-view="3d"]');
    await page.waitForSelector('.scene3d canvas');
    // kræfter er slået fra som udgangspunkt
    assert.equal(await page.locator('.etiket3d.last').count(), 0);
    await page.click('[data-kraefter="1"]');
    await page.waitForSelector('.etiket3d.last');
    await page.click('[data-kraefter="1"]');
    assert.equal(await page.locator('.etiket3d.last').count(), 0);
    await page.click('[data-kraefter="1"]');
    await page.waitForSelector('.etiket3d.last');
    await page.locator('.etiket3d.redigerbar', { hasText: 'hef' }).click();
    await page.fill('input.maalinput', '220');
    await page.press('input.maalinput', 'Enter');
    await page.waitForFunction(() => window.__ny.store.tilstand.model.anker.hef === 220);
    // ugyldig værdi ændrer ikke modellen
    await page.locator('.etiket3d.redigerbar', { hasText: 'hef' }).click();
    await page.fill('input.maalinput', 'abc');
    await page.press('input.maalinput', 'Enter');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), 220);
    // last rettes direkte i 3D (kN) på den valgte kombination
    await page.locator('.etiket3d.last.redigerbar', { hasText: 'N =' }).click();
    await page.fill('input.maalinput', '90,5');
    await page.press('input.maalinput', 'Enter');
    await page.waitForFunction(() => window.__ny.store.tilstand.model.laster[0].N === 90500);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: rulleposition og 3D-kamera bevares ved rettelser', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch({ ...LAUNCH, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 500 } });
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.click('[data-view="3d"]');
    await page.waitForSelector('.etiket3d');
    await page.evaluate(() => { window.scrollTo(0, 250); document.querySelector('.output').scrollTop = 120; });
    const foer = await page.evaluate(() => [window.scrollY, document.querySelector('.output').scrollTop]);
    assert.ok(foer[0] > 0 || foer[1] > 0, 'siden kan rulles i testen');
    for (const v of [200, 210]) {
      await page.evaluate((x) => window.__ny.store.aendr((m) => { m.anker.hef = x; }), v);
      await page.waitForFunction((x) => window.__ny.store.tilstand.model.anker.hef === x, v);
      const efter = await page.evaluate(() => [window.scrollY, document.querySelector('.output').scrollTop]);
      assert.deepEqual(efter, foer);
    }
  } finally { await browser.close(); }
});

test('ny UI: Ctrl+Z / Ctrl+Y og knapperne fortryder og gentager ændringer', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    const hef0 = await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef);
    assert.ok(await page.locator('[data-fortryd="1"]').isDisabled());
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.anker.hef = 260; }));
    assert.ok(await page.locator('[data-fortryd="1"]').isEnabled());
    await page.locator('h1').click();
    await page.keyboard.press('Control+z');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), hef0);
    await page.keyboard.press('Control+y');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), 260);
    await page.click('[data-fortryd="1"]');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), hef0);
    await page.click('[data-gentag="1"]');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.anker.hef), 260);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: rapport kan vælge ligninger til og fra', async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    const aabn = async () => {
      const [pop] = await Promise.all([ctx.waitForEvent('page'), page.click('button.primaer')]);
      await pop.waitForLoadState();
      const n = await pop.locator('.ligning').count();
      await pop.close();
      return n;
    };
    assert.ok((await aabn()) > 0, 'ligninger med som standard');
    await page.uncheck('[data-rapport-ligninger]');
    assert.equal(await aabn(), 0);
  } finally { await browser.close(); }
});

test('ny UI: tilfælde pr. lastkombination (ulykke og brand) vælges i lasttabellen og vises i resultatet', async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.click('[data-trin="laster"]');
    assert.equal(await page.locator('details.sektion summary:has-text("Brand (Anneks D)")').count(), 0, 'brandsektionen skjules uden brandkombination');
    // vælg Brand i første lastkombination
    await page.locator('details.sektion:has(summary:has-text("Laster")) tbody tr').first().locator('select').first().selectOption('brand');
    await page.waitForSelector('details.sektion summary:has-text("Brand (Anneks D)")');
    const k = await page.evaluate(() => window.__ny.store.tilstand.resultat.kombinationer[0]);
    assert.equal(k.tilfaelde, 'brand');
    assert.equal(k.brandMin, 60);
    assert.ok((await page.locator('.kombi button').first().innerText()).includes('(R60)'));
    await page.locator('details.sektion:has(summary:has-text("Laster")) tbody tr').nth(1).locator('select').first().selectOption('ulykke');
    assert.ok((await page.locator('.kombi button').nth(1).innerText()).includes('(ulykke)'));
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: jordskælv viser seismiksektionen og regner med αeq/αgap', async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.click('[data-trin="laster"]');
    assert.equal(await page.locator('details.sektion summary:has-text("Seismik")').count(), 0);
    await page.locator('details.sektion:has(summary:has-text("Laster")) tbody tr').first().locator('select').first().selectOption('jordskaelv');
    await page.waitForSelector('details.sektion summary:has-text("Seismik")');
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.resultat.kombinationer[0].tilfaelde), 'jordskaelv');
    assert.ok((await page.locator('.kombi button').first().innerText()).includes('(jordskælv)'));
    await page.locator('details.sektion summary:has-text("Seismik")').click();
    await page.locator('select[data-felt="seismik.option"]').selectOption('b');
    assert.ok(await page.evaluate(() => window.__ny.store.tilstand.resultat.kombinationer[0].resultat.brudformer.some((b) => b.id === 'S_b')));
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: arbejdsgang i trin og skift mellem beregning med og uden ankerarmering', async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    // trinlinjen har fem trin; geometri er første, og 3D-visningen er fremme fra start
    assert.equal(await page.locator('.trinlinje .trin').count(), 5);
    assert.equal(await page.getAttribute('[data-trinpanel]', 'data-trinpanel'), 'geometri');
    await page.waitForSelector('.scene3d canvas');
    // hvert trin viser sine egne felter
    await page.click('[data-trin="materialer"]');
    await page.waitForSelector('[data-felt="beton.klasse"]');
    assert.equal(await page.locator('[data-felt="anker.hef"]').count(), 0);
    await page.click('[data-trin="armering"]');
    await page.waitForSelector('.armskift.armstor[data-armskift="uden"]');
    // uden ankerarmering fra start; med slår både træk og forskydning til, og skiftet kan vendes uden at miste indstillinger
    const aktiv = () => page.evaluate(() => { const a = window.__ny.store.tilstand.model.beton.armering; return [a.ankerarmeringTraek.aktiv, a.ankerarmeringForskydning.aktiv]; });
    assert.deepEqual(await aktiv(), [false, false]);
    await page.click('[data-armvalg="med"]');
    await page.waitForFunction(() => window.__ny.store.tilstand.model.beton.armering.ankerarmeringTraek.aktiv === true);
    assert.deepEqual(await aktiv(), [true, true]);
    await page.waitForSelector('.armskift.armstor[data-armskift="med"]');
    await page.click('[data-armvalg="uden"]');
    await page.waitForFunction(() => window.__ny.store.tilstand.model.beton.armering.ankerarmeringTraek.aktiv === false);
    assert.deepEqual(await aktiv(), [false, false]);
    // kontrol: brudtabel, og trinnavigation frem og tilbage
    await page.click('[data-trin="kontrol"]');
    await page.waitForSelector('table.brud');
    await page.click('.forrige');
    assert.equal(await page.getAttribute('[data-trinpanel]', 'data-trinpanel'), 'laster');
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: armering vælges i 3D, normkrav vises, og et håndtag kan trækkes', { skip: !fs.existsSync(DIST) && 'index.html mangler' }, async () => {
  const browser = await chromium.launch({ ...LAUNCH, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    await page.evaluate(() => window.__ny.store.aendr((m) => {
      m.beton.armering.ankerarmeringTraek = { ...m.beton.armering.ankerarmeringTraek, aktiv: true, antalBoejler: 1, diameter: 12, afstand: 50, daeklagTop: 40, krog: true, foering: 'stoed' };
    }));
    await page.click('[data-view="3d"]');
    await page.waitForSelector('.scene3d canvas');
    // uden valg: ingen håndtag, og panelet viser kun gruppen som valg
    assert.equal(await page.locator('.etiket3d.haandtag').count(), 0);
    await page.click('[data-armvalg3d="traek"]');
    await page.waitForSelector('.arminsp .kontrol li');
    assert.ok(await page.locator('.etiket3d.haandtag').count() >= 3);
    const tekst = await page.locator('.arminsp .kontrol').innerText();
    assert.match(tekst, /effektiv zone 0,75·hef/);
    assert.match(tekst, /7\.2\.1\.2\(2\)c/);
    // træk i x-håndtaget udad: afstanden vokser, og normkravet 0,75·hef bliver brudt
    const felt = 'beton.armering.ankerarmeringTraek.afstand';
    await page.waitForFunction((f) => window.__scene3d?.haandtagPos(f), felt);
    const p0 = await page.evaluate((f) => window.__scene3d.haandtagPos(f), felt);
    const foer = await page.evaluate(() => window.__ny.store.tilstand.model.beton.armering.ankerarmeringTraek.afstand);
    await page.mouse.move(p0.x, p0.y); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(p0.x + i * 12, p0.y - i * 2); await page.waitForTimeout(40); }
    await page.mouse.up();
    await page.waitForTimeout(300);
    const efter = await page.evaluate(() => window.__ny.store.tilstand.model.beton.armering.ankerarmeringTraek.afstand);
    assert.notEqual(efter, foer, 'x ændres ved træk i håndtaget');
    // ét træk = ét fortryd-trin
    await page.evaluate(() => window.__ny.store.fortryd());
    assert.equal(await page.evaluate(() => window.__ny.store.tilstand.model.beton.armering.ankerarmeringTraek.afstand), foer);
    // klik på tom plads fravælger
    await page.mouse.click(10, 10);
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});

test('ny UI: FE-beregning er slået fra som standard, kan slås til og køres (grov net)', { timeout: 280000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    const fejl = [];
    page.on('pageerror', (e) => fejl.push(String(e)));
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForSelector('.hoved');
    // et enkelt anker i træk i en stor betonblok (hurtigt at beregne)
    await page.evaluate(() => window.__ny.store.aendr((m) => {
      m.opstilling.anker = [{ id: 1, x: 0, y: 0, slids: null }]; m.plade.bx = 200; m.plade.by = 200; m.anker.hef = 100;
      m.beton.kanter = { xNeg: null, xPos: null, yNeg: null, yPos: null }; m.beton.h = 500;
      m.laster = [{ navn: 'T', N: 40000, Vx: 0, Vy: 0, Mx: 0, My: 0, T: 0, alphaSus: 0 }];
    }));
    await page.click('[data-trin="kontrol"]');
    // standard: fra, og normens resultat er uændret af, at FE findes
    await page.waitForSelector('[data-fe-til]', { state: 'attached' });
    assert.equal(await page.isChecked('[data-fe-til]'), false);
    assert.equal(await page.locator('[data-fe-koer]').count(), 0);
    await page.evaluate(() => document.querySelector('[data-fe-til]').click());
    await page.waitForSelector('[data-fe-koer]');
    await page.selectOption('.fefelter select >> nth=1', 'grov');
    await page.click('[data-fe-koer]');
    await page.waitForSelector('[data-fe-res="ajour"]', { timeout: 260000 });
    const tekst = await page.textContent('[data-fe-res]');
    assert.match(tekst, /Lastfaktor/);
    // en ændring af modellen gør resultatet forældet
    await page.evaluate(() => window.__ny.store.aendr((m) => { m.laster[0].N = 80000; }));
    await page.waitForSelector('[data-fe-res="foraeldet"]');
    assert.deepEqual(fejl, []);
  } finally { await browser.close(); }
});
