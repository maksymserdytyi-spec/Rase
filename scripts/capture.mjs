import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const url = process.env.CAPTURE_URL;
const output = process.env.CAPTURE_DIR;
if (!url || !output) {
  console.error('[capture] CAPTURE_URL and CAPTURE_DIR are required.');
  process.exit(1);
}
try {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('URL must use http or https');
} catch (error) {
  console.error(`[capture] Invalid CAPTURE_URL: ${error.message}`);
  process.exit(1);
}

const transient = error => Object.assign(error, { exitCode: 75 });
const defect = error => Object.assign(error, { exitCode: 1 });
const parseFailure = error => error?.exitCode === 75 ? 75 : (error?.exitCode === 1 ? 1 : 1);

const playwrightRuntime = join(process.env.HOME, '.local/share/omgithub-playwright');
const require = createRequire(join(playwrightRuntime, 'package.json'));
const { chromium } = require('playwright');

if (process.platform === 'linux' && !process.env.DISPLAY) {
  try { process.env.DISPLAY = ':' + readFileSync(join(playwrightRuntime, 'display'), 'utf8').trim().replace(/^:/, ''); } catch {}
}

let launchOptions = { headless: false };
try {
  const config = JSON.parse(readFileSync(join(playwrightRuntime, process.platform === 'darwin' ? 'metal.json' : 'linux.json'), 'utf8'));
  launchOptions = { ...(config.browser?.launchOptions || {}) };
} catch {}
const lightArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-compositing', '--disable-gpu-rasterization', '--enable-unsafe-webgpu'];
if (process.platform === 'linux') launchOptions.args = lightArgs;
launchOptions.headless = false;

let paceFrames = null;
try {
  if (process.env.RUNTIME_DIR) {
    const mod = await import(pathToFileURL(join(process.env.RUNTIME_DIR, 'scripts/capture-pace.mjs')).href);
    paceFrames = mod.paceFrames || null;
  }
} catch {}
if (!paceFrames) {
  paceFrames = () => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      if (/webgl/.test(String(args[0]))) args[1] = { ...args[1], antialias: false };
      return getContext.apply(this, args);
    };
    window.__omgithubHoldFrames = () => {};
  };
}

mkdirSync(output, { recursive: true });
const patience = Number(process.env.CAPTURE_TIMEOUT_MS) > 0 ? Number(process.env.CAPTURE_TIMEOUT_MS) : 180000;
const requestOrigin = new URL(url).origin;

async function renderView(browser, name, viewport, mobile) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    ...(mobile ? { isMobile: true, hasTouch: true } : {}),
  }).catch(error => { throw transient(error); });

  let page;
  try {
    page = await context.newPage().catch(error => { throw transient(error); });
    page.setDefaultTimeout(patience);
    await page.addInitScript(paceFrames);

    const failures = [];
    const transientFailures = [];
    page.on('pageerror', error => failures.push(`pageerror: ${error.message}`));
    page.on('response', response => {
      if (response.status() < 400) return;
      let origin;
      try { origin = new URL(response.url()).origin; } catch { return; }
      if (origin !== requestOrigin) return;
      const entry = `HTTP ${response.status()}: ${response.url()}`;
      if ([408, 429, 500, 502, 503, 504].includes(response.status())) transientFailures.push(entry);
      else failures.push(entry);
    });
    page.on('requestfailed', request => {
      let origin;
      try { origin = new URL(request.url()).origin; } catch { return; }
      if (origin !== requestOrigin) return;
      const reason = request.failure()?.errorText || 'request failed';
      if (/ERR_ABORTED/i.test(reason)) return;
      transientFailures.push(`${reason}: ${request.url()}`);
    });

    let response;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: patience });
    } catch (error) {
      throw transient(new Error(`Navigation failed for ${url}: ${error.message}`));
    }
    if (!response) throw transient(new Error(`No response while navigating to ${url}`));
    if (!response.ok()) {
      const message = `HTTP ${response.status()} loading ${url}`;
      if ([408, 429, 500, 502, 503, 504].includes(response.status())) throw transient(new Error(message));
      throw defect(new Error(message));
    }
    if (transientFailures.length) throw transient(new Error(`Asset loading failed: ${transientFailures.join('; ')}`));
    if (failures.length) throw defect(new Error(`Page failed: ${failures.join('; ')}`));

    // The app boots asynchronously (WebGL showcase, fonts, generated card thumbnails).
    // Wait until it explicitly finishes and the rendered landing content is on screen.
    try {
      await page.waitForFunction(() => {
        const loading = document.getElementById('loading');
        const title = document.querySelector('.landing-title');
        const canvas = document.getElementById('gl');
        return !!loading && loading.classList.contains('done') &&
          !!title && title.getBoundingClientRect().width > 0 && title.textContent.trim().length > 0 &&
          !!canvas && canvas.width > 0 && canvas.height > 0;
      }, null, { timeout: patience, polling: 250 });
    } catch (error) {
      throw defect(new Error(`App did not finish rendering within ${patience}ms: ${error.message}`));
    }
    try {
      await page.waitForFunction(() => document.fonts.status === 'loaded', null, { timeout: 30000, polling: 200 });
    } catch {}
    await page.waitForTimeout(900);
    if (failures.length) throw defect(new Error(`Page failed: ${failures.join('; ')}`));
    if (transientFailures.length) throw transient(new Error(`Asset loading failed: ${transientFailures.join('; ')}`));

    // Freeze the 3D frame loop and settle queued GPU work before the screenshot.
    try {
      await page.evaluate(() => window.__omgithubHoldFrames?.(true));
    } catch (error) {
      if (!browser.isConnected()) throw transient(new Error(`Browser disconnected before capture: ${error.message}`));
    }
    const file = join(output, `final-${name}.png`);
    try {
      await page.screenshot({ path: file, type: 'png', timeout: patience });
    } catch (error) {
      if (error.name === 'TimeoutError' || !browser.isConnected()) throw transient(error);
      throw defect(error);
    }
    if (!statSync(file).isFile() || statSync(file).size < 1024) {
      throw defect(new Error(`Screenshot output is missing or too small: ${file}`));
    }
    console.log(`[capture] ${name}: ${viewport.width}x${viewport.height} -> ${file}`);
  } finally {
    await page?.close().catch(() => {});
    await context.close().catch(() => {});
  }
}

let browser;
try {
  try {
    browser = await chromium.launch({ ...launchOptions, timeout: 30000 });
  } catch (error) {
    throw transient(new Error(`Browser launch failed: ${error.message}`));
  }
  await renderView(browser, 'desktop', { width: 1440, height: 900 }, false);
  await renderView(browser, 'mobile', { width: 390, height: 844 }, true);
} catch (error) {
  console.error(`[capture] ${error.stack || error.message}`);
  process.exitCode = parseFailure(error);
} finally {
  if (browser) {
    try { await browser.close(); } catch (error) {
      console.error(`[capture] Failed to close browser: ${error.message}`);
      process.exitCode ||= 75;
    }
  }
}
