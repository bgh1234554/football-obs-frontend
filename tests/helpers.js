const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const near = (actual, expected, label, tolerance = 2) =>
  assert(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`);
const settle = page => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(resolve))));

/** 요청을 저장소 파일로 응답하고 외부 요청은 막는다. */
function serveApp(route, url = 'http://localhost/') {
  const requestUrl = new URL(route.request().url());
  if (requestUrl.origin !== new URL(url).origin) return route.abort();
  const file = path.join(root, requestUrl.pathname === '/' ? 'overlay_dashboard.html' : decodeURIComponent(requestUrl.pathname));
  if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ body: fs.readFileSync(file), contentType: {
    '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json'
  }[path.extname(file)] || 'application/octet-stream' });
}

async function openPage(browser, { dpr, platform, viewport, touch = false, mobile = false, uaPlatform, url = 'http://localhost/' }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: dpr, hasTouch: touch, isMobile: mobile });
  await page.addInitScript(({ platform, uaPlatform }) => {
    Object.defineProperty(navigator, 'platform', { value: platform });
    Object.defineProperty(navigator, 'userAgentData', {
      value: uaPlatform ? { platform: uaPlatform } : undefined
    });
  }, { platform, uaPlatform });
  await page.route('**/*', route => serveApp(route, url));
  await page.goto(url, { waitUntil: 'load' });
  await page.addStyleTag({ content: '* { transition: none !important; animation: none !important; }' });
  await settle(page);
  return page;
}

async function measurePage(page, name) {
  await page.evaluate(name => activatePage(name), name);
  await settle(page);
  return page.evaluate(name => {
    const rect = selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return { width: r.width, height: r.height, bottom: r.bottom, left: r.left, top: r.top };
    };
    return {
      viewport: { width: innerWidth, height: innerHeight },
      dpr: devicePixelRatio,
      layoutScale: Number(document.documentElement.style.getPropertyValue('--display-scale')),
      body: rect('body'), page: rect(`#page-${name}`), board: rect('#board'),
      content: rect(name === 'schedule' ? '.widgetGrid' : '#tactics-main-area'),
      zoom: Number(getComputedStyle(document.documentElement).zoom),
      ...(name === 'tactics' ? { pitch: rect('#tactics-pitch'), token: rect('.tactics-token > div') } : {}),
      text: [...document.querySelectorAll(name === 'tactics'
        ? '#tactics-topbar button, #tactics-topbar label, .tactics-token > div'
        : '#board .name, #board .digits, #page-schedule .panelHeader')].filter(el => el.getBoundingClientRect().width).map(el => {
          const r = document.createRange();
          r.selectNodeContents(el);
          const box = r.getBoundingClientRect();
          return { width: box.width * devicePixelRatio, height: box.height * devicePixelRatio,
            font: getComputedStyle(el).fontSize, text: el.textContent };
        })
    };
  }, name);
}

/**
 * 점수판(없으면 문서 전체)의 끝이 있는 애니메이션·전환이 모두 끝날 때까지 기다린다.
 * 고정 시간 대기 대신 쓴다. 전환이 늦게 시작될 수 있어 두 프레임을 먼저 넘긴다.
 * @param {import('playwright').Page} page
 * @param {string} [selector] 기다릴 범위. 기본은 첫 점수판.
 * @param {object} [options] 전환 대기 방식이다.
 * @param {boolean} [options.finish] 도착 상태만 검사할 때 실행 중인 전환을 끝으로 이동한다.
 */
const waitForAnimations = (page, selector = '.fsm-board', { finish = false } = {}) => page.evaluate(async ({ selector, finish }) => {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  for (let round = 0; round < 5; round++) {
    const scope = document.querySelector(selector);
    const running = (scope ? scope.getAnimations({ subtree: true }) : document.getAnimations())
      .filter(animation => animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime));
    if (!running.length) return;
    if (finish) running.forEach(animation => animation.finish());
    await Promise.allSettled(running.map(animation => animation.finished));
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
}, { selector, finish });

/**
 * 페이지 안의 타이머로 ms만큼 기다린다. page.waitForTimeout 대신 쓴다.
 * Node 쪽에서 시간을 재면 동시 실행으로 브라우저가 느려졌을 때 앱이 먼저 걸어 둔 타이머(디바운스, 자동 전환 등)보다
 * 측정이 먼저 일어날 수 있다. 페이지 타이머는 먼저 걸리고 먼저 끝나는 예약을 항상 먼저 실행하므로 순서가 보장된다.
 * 상태로 기다릴 수 있으면 waitForFunction이나 waitForAnimations를 먼저 쓴다.
 * @param {import('playwright').Page} page
 * @param {number} ms
 */
const pageDelay = (page, ms) => page.evaluate(ms => new Promise(resolve => setTimeout(resolve, ms)), ms);

module.exports = { near, settle, serveApp, openPage, measurePage, waitForAnimations, pageDelay };
