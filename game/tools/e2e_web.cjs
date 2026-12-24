/* End-to-end browser verification via Chrome DevTools Protocol (real mouse events + screenshots). */
const fs = require('fs');
const http = require('http');
const path = require('path');
const net = require('net');
const { spawn, execSync } = require('child_process');

const GAME = path.resolve(__dirname, '..');
const ROOT = path.resolve(GAME, '..');
const BUILD_DIR = path.join(GAME, 'build', 'web-mobile');
const SHOT_DIR = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('Chrome not found');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
        const filePath = path.resolve(rootDir, rel);
        if (!filePath.startsWith(path.resolve(rootDir))) {
          res.writeHead(403);
          res.end();
          return;
        }
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch (e) {
        res.writeHead(500);
        res.end(String(e));
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function getFreePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.pageErrors = [];
    this.consoleErrors = [];
    this.logs = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => reject(e));
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString()); } catch (_e) { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.method + ' CDP error: ' + JSON.stringify(msg.error)));
        else resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails || {};
        const txt = d.exception && d.exception.description ? d.exception.description : d.text;
        this.pageErrors.push(String(txt));
        console.error('[PAGE EXCEPTION]', String(txt).slice(0, 400));
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const p = msg.params;
        const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : a.description || '')).join(' ');
        if (p.type === 'log' || p.type === 'info' || p.type === 'warning' || p.type === 'warn') {
          if (this.logs.length < 300) this.logs.push(text);
        }
        if (p.type === 'error') {
          this.consoleErrors.push(text);
          console.log('[console.error]', text.slice(0, 300));
        }
      } else if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        if (e.level === 'error' && e.source !== 'network') {
          this.consoleErrors.push(e.text + ' ' + (e.url || ''));
        }
      }
    });
  }

  send(method, params = {}, timeoutMs = 30000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('CDP timeout: ' + method));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try { this.ws.close(); } catch (_e) {}
  }
}

// Pure-JS best move finder on board state grid (array of full fruit names).
// Special-aware pure-JS move helper for browser E2E bot.
function powerAreaApprox(rows, cols, r, c, fruit, kind, dir) {
  const out = [];
  if (fruit === 'watermelon') {
    const rad = kind === 'ultra' ? 2 : 1;
    for (let rr = Math.max(0, r - rad); rr <= Math.min(rows - 1, r + rad); rr++)
      for (let cc = Math.max(0, c - rad); cc <= Math.min(cols - 1, c + rad); cc++) out.push({ r: rr, c: cc });
  } else if (fruit === 'banana') {
    for (let rr = 0; rr < rows; rr++) {
      for (let cc = 0; cc < cols; cc++) {
        const onMain = dir === 'row' ? (rr + cc === r + c) : (rr - cc === r - c);
        const onExtra = kind === 'ultra' && (dir === 'row' ? Math.abs(rr + cc - (r + c)) === 1 : Math.abs(rr - cc - (r - c)) === 1);
        if (onMain || onExtra) out.push({ r: rr, c: cc });
      }
    }
  } else if (fruit === 'apple') {
    const isRow = dir === 'row';
    for (let i = 0; i < (isRow ? cols : rows); i++) out.push(isRow ? { r, c: i } : { r: i, c });
    if (kind === 'ultra') for (let i = 0; i < (isRow ? rows : cols); i++) out.push(isRow ? { r: i, c } : { r, c: i });
  } else {
    for (let rr = 0; rr < rows; rr++) {
      for (let cc = 0; cc < cols; cc++) {
        const onX = rr + cc === r + c || rr - cc === r - c;
        const onPlus = kind === 'ultra' && (rr === r || cc === c);
        if (onX || onPlus) out.push({ r: rr, c: cc });
      }
    }
  }
  return out;
}

function bestSwapOnGrid(grid, goals, specials = [], obstacles = []) {
  const rows = grid.length, cols = grid[0].length;
  const need = {};
  for (const g of goals) need[g.fruit] = Math.max(0, g.remaining);
  const specMap = new Map();
  for (const sp of specials) specMap.set(sp.r + ',' + sp.c, sp);
  const pairs = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= rows || c2 >= cols || !grid[r][c] || !grid[r2][c2]) continue;
        if ((obstacles[r]?.[c] || 'none') !== 'none' || (obstacles[r2]?.[c2] || 'none') !== 'none') continue;
        const a = { r, c }, b = { r: r2, c: c2 };
        const ka = r + ',' + c, kb = r2 + ',' + c2;
        const sa = specMap.get(ka), sb = specMap.get(kb);

        if (sa && sb) {
          const area = sa.fruit === sb.fruit
            ? (sa.fruit === 'watermelon' ? powerAreaApprox(rows, cols, b.r, b.c, 'watermelon', 'ultra', 'row') : sa.fruit === 'apple' ? powerAreaApprox(rows, cols, b.r, b.c, 'apple', 'ultra', 'row') : powerAreaApprox(rows, cols, b.r, b.c, sa.fruit, 'power', 'row'))
            : [...powerAreaApprox(rows, cols, b.r, b.c, sa.fruit, sa.kind, sa.fruit === 'banana' ? 'row' : 'row'), ...powerAreaApprox(rows, cols, a.r, a.c, sb.fruit, sb.kind, 'row')];
          const uniq = new Set(area.map((p) => p.r + ',' + p.c));
          let goalHits = 0;
          for (const k of uniq) {
            const [pr, pc] = k.split(',').map(Number);
            const f = grid[pr] ? grid[pr][pc] : null;
            if (f && need[f] > 0) goalHits++;
          }
          pairs.push({ a, b, score: (sa.fruit === sb.fruit ? 1600 : 820) + goalHits * 28 + uniq.size * 4 });
          continue;
        }
        // Ordinary match swap
        const g = grid.map((row) => row.slice());
        const t = g[r][c]; g[r][c] = g[r2][c2]; g[r2][c2] = t;
        const mark = Array.from({ length: rows }, () => Array(cols).fill(false));
        for (let rr = 0; rr < rows; rr++) {
          let cc = 0;
          while (cc < cols) {
            const f = g[rr][cc];
            if (!f) { cc++; continue; }
            let c3 = cc + 1;
            while (c3 < cols && g[rr][c3] === f) c3++;
            if (c3 - cc >= 3) for (let k = cc; k < c3; k++) mark[rr][k] = true;
            cc = c3;
          }
        }
        for (let cc = 0; cc < cols; cc++) {
          let rr = 0;
          while (rr < rows) {
            const f = g[rr][cc];
            if (!f) { rr++; continue; }
            let r3 = rr + 1;
            while (r3 < rows && g[r3][cc] === f) r3++;
            if (r3 - rr >= 3) for (let k = rr; k < r3; k++) mark[k][cc] = true;
            rr = r3;
          }
        }
        let count = 0, goalHits = 0, hitsSpecial = false;
        for (let rr = 0; rr < rows; rr++) {
          for (let cc = 0; cc < cols; cc++) {
            if (mark[rr][cc]) {
              count++;
              if (specMap.has(rr + ',' + cc)) hitsSpecial = true;
              if (need[g[rr][cc]] > 0) goalHits++;
            }
          }
        }
        if (count >= 3) {
          const score = goalHits * 16 + count * 3 + (hitsSpecial ? 180 : 0);
          pairs.push({ a, b, score });
        }
      }
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  return { best: pairs[0] || null, invalid: findInvalid(grid, specials) };
}


function findInvalidSpecialSwap(grid, specials) {
  const rows = grid.length, cols = grid[0].length;
  for (const sp of specials) {
    const a = { r: sp.r, c: sp.c };
    for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const r2 = a.r + dr, c2 = a.c + dc;
      if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) continue;
      if (specials.some((x) => x.r === r2 && x.c === c2)) continue; // both-special swap triggers combo
      const b = { r: r2, c: c2 };
      if (grid[a.r][a.c] === grid[b.r][b.c]) {
        // Swapping identical fruits is a no-op anyway; still test cross-swap when possible below.
      }
      const g = grid.map((row) => row.slice());
      const t = g[a.r][a.c]; g[a.r][a.c] = g[b.r][b.c]; g[b.r][b.c] = t;
      // Check if g has any run >= 3 at all
      let has = false;
      for (let rr = 0; rr < rows && !has; rr++) {
        for (let cc = 0; cc < cols - 2 && !has; cc++) {
          if (g[rr][cc] && g[rr][cc] === g[rr][cc + 1] && g[rr][cc] === g[rr][cc + 2]) has = true;
        }
      }
      for (let cc = 0; cc < cols && !has; cc++) {
        for (let rr = 0; rr < rows - 2 && !has; rr++) {
          if (g[rr][cc] && g[rr][cc] === g[rr + 1][cc] && g[rr][cc] === g[rr + 2][cc]) has = true;
        }
      }
      if (!has) return { a, b };
    }
  }
  return null;
}

function findInvalid(grid, specials = []) {
  const rows = grid.length, cols = grid[0].length;
  const specSet = new Set(specials.map((sp) => sp.r + ',' + sp.c));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (specSet.has(r + ',' + c) || specSet.has(r + ',' + (c + 1))) continue;
      if (grid[r][c] === grid[r][c + 1]) continue;
      const g = grid.map((row) => row.slice());
      const t = g[r][c]; g[r][c] = g[r][c + 1]; g[r][c + 1] = t;
      let has = false;
      for (let rr = 0; rr < rows && !has; rr++) {
        for (let cc = 0; cc < cols - 2 && !has; cc++) {
          if (g[rr][cc] && g[rr][cc] === g[rr][cc + 1] && g[rr][cc] === g[rr][cc + 2]) has = true;
        }
      }
      for (let cc = 0; cc < cols && !has; cc++) {
        for (let rr = 0; rr < rows - 2 && !has; rr++) {
          if (g[rr][cc] && g[rr][cc] === g[rr + 1][cc] && g[rr][cc] === g[rr + 2][cc]) has = true;
        }
      }
      if (!has) return { a: { r, c }, b: { r, c: c + 1 } };
    }
  }
  return null;
}

async function main() {
  const { server, port: httpPort } = await startStaticServer(BUILD_DIR);
  const cdpPort = await getFreePort();
  const profileDir = path.join(GAME, 'tools', '.e2e-chrome-profile');
  fs.rmSync(profileDir, { recursive: true, force: true });
  const baseUrl = `http://127.0.0.1:${httpPort}/index.html`;
  console.log('Serving', BUILD_DIR, 'at', baseUrl);

  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-dev-shm-usage',
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=540,960',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  let cdp = null;
  const cleanup = () => {
    try { if (cdp) cdp.close(); } catch (_e) {}
    try { execSync(`taskkill /pid ${chrome.pid} /T /F`, { stdio: 'ignore' }); } catch (_e) {}
    try { server.close(); } catch (_e) {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (_e) {}
  };

  try {
    // Wait for DevTools endpoint
    let targetInfo = null;
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      try {
        const list = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((r) => r.json());
        targetInfo = list.find((t) => t.type === 'page');
        if (targetInfo) break;
      } catch (_e) {}
    }
    if (!targetInfo) throw new Error('Chrome DevTools endpoint never came up');

    cdp = new CdpClient(targetInfo.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 1, mobile: false });

    const evalJs = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error('evalJs exception: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      }
      return r.result ? r.result.value : undefined;
    };
    const getState = () => evalJs('window.__gameDebug && window.__gameDebug.getState ? window.__gameDebug.getState() : { ready: false }');
    const shot = async (name) => {
      const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(SHOT_DIR, name + '.png');
      fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
      console.log('  [screenshot]', name + '.png');
    };
    const waitFor = async (pred, timeoutMs, label) => {
      const start = Date.now();
      let last = null;
      while (Date.now() - start < timeoutMs) {
        last = await getState();
        if (last && pred(last)) return last;
        await sleep(200);
      }
      throw new Error(`waitFor timeout (${timeoutMs}ms): ${label}; last=${JSON.stringify(last).slice(0, 600)}`);
    };
    const mouseClick = async (x, y) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await sleep(20);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(35);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    const mouseSwipe = async (x1, y1, x2, y2) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        await sleep(18);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });
      }
      await sleep(25);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
    };
    const clickButton = async (id, waitMs = 450) => {
      const pt = await evalJs(`window.__gameDebug.buttonPoint(${JSON.stringify(id)})`);
      if (!pt) {
        const st = await getState();
        throw new Error(`buttonPoint not found: ${id}; state=${JSON.stringify(st).slice(0, 500)}`);
      }
      await mouseClick(pt.x, pt.y);
      await sleep(waitMs);
    };
    const doSwap = async (a, b, mode = 'swipe') => {
      const pa = await evalJs(`window.__gameDebug.cellPoint(${a.r}, ${a.c})`);
      const pb = await evalJs(`window.__gameDebug.cellPoint(${b.r}, ${b.c})`);
      if (!pa || !pb) throw new Error('cellPoint missing for ' + JSON.stringify({ a, b }));
      if (mode === 'tap') {
        await mouseClick(pa.x, pa.y);
        await sleep(180);
        await mouseClick(pb.x, pb.y);
      } else {
        await mouseSwipe(pa.x, pa.y, pb.x, pb.y);
      }
      return { pa, pb };
    };

    console.log('Navigating to game...');
    await cdp.send('Page.navigate', { url: baseUrl });
    let st = await waitFor((s) => s.ready && s.screen === 'home', 60000, 'home ready');
    await sleep(1200);
    if (!st.homeIntroActive) throw new Error('Expected first-time home intro active');
    await shot('01_home_intro');

    // CTA -> prep -> back
    await clickButton('home_cta', 700);
    st = await getState();
    if (!st.modalOpen) throw new Error('Prep modal did not open after home CTA');
    await shot('02_level_prep');
    await clickButton('prep_back', 500);

    // Codex (L11 starfruit / L20 cherry labels)
    await clickButton('home_codex', 600);
    await shot('03_codex');
    await clickButton('codex_close', 500);

    // Level map modal & chapter paging
    await clickButton('home_map', 600);
    await shot('03b_level_map_ch1');
    await clickButton('map_next', 500);
    await shot('03c_level_map_ch2_typhoon');
    await clickButton('map_close', 500);

    // Helper: run a guided swap step from current guide state
    const runOneGuideSwap = async (mode = 'swipe', shotBefore = null) => {
      const s0 = await waitFor((x) => x.guideKind === 'swap' && x.guideSwap, 12000, 'guide swap step');
      await sleep(350);
      if (shotBefore) await shot(shotBefore);
      await doSwap(s0.guideSwap.a, s0.guideSwap.b, mode);
    };

    const clickNextDialog = async (expectNextKind = 'swap') => {
      await waitFor((x) => x.guideKind === 'dialog', 20000, 'guide dialog appear');
      await sleep(250);
      await clickButton('guide_next', 500);
      await waitFor((x) => x.guideKind === expectNextKind, 10000, 'after dialog expect ' + expectNextKind);
    };

    // Helper: free-play bot to finish level
    const playToWin = async (levelLabel) => {
      const start = Date.now();
      let retriesLeft = 4;
      while (Date.now() - start < 220000) {
        const s = await getState();
        if (s.status === 'won') {
          await waitFor((x) => x.modalOpen, 30000, levelLabel + ' win modal');
          await sleep(900);
          return;
        }
        if (s.status === 'lost') {
          if (retriesLeft > 0) {
            retriesLeft--;
            console.log(levelLabel + ' lost (rare variance); retrying...');
            await clickButton('fail_retry', 1000);
            await waitFor((x) => x.screen === 'game' && x.status === 'playing' && !x.inputLocked, 15000, levelLabel + ' retry ready');
            continue;
          }
          throw new Error(levelLabel + ' failed after retries');
        }
        if (s.status !== 'playing' || s.inputLocked || s.modalOpen) {
          await sleep(300);
          continue;
        }
        const { best } = bestSwapOnGrid(s.grid, s.goals, s.specials || [], s.obstacles || []);
        if (!best) { await sleep(500); continue; }
        const prevMoves = s.movesLeft;
        await doSwap(best.a, best.b, Math.random() < 0.5 ? 'swipe' : 'tap');
        await waitFor((x) => (x.movesLeft !== prevMoves || x.status !== 'playing') && (!x.inputLocked || x.modalOpen || x.status !== 'playing'), 30000, levelLabel + ' move settle');
        await sleep(100);
      }
      throw new Error(levelLabel + ' did not finish in time');
    };

    // ---------------- Level 1 (3-color: watermelon/banana/apple) ----------------
    await clickButton('home_node_1', 500);
    await clickButton('prep_start', 900);
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 1 && s.guideKind === 'dialog', 20000, 'L1 dialog');
    if (st.poolFruits.length !== 3 || st.poolFruits.includes('starfruit') || st.poolFruits.includes('cherry')) {
      throw new Error('L1 pool must be exactly watermelon/banana/apple: ' + JSON.stringify(st.poolFruits));
    }
    await sleep(500);
    await shot('05_level1_dialog');
    await clickNextDialog('swap');
    await runOneGuideSwap('swipe', '06_level1_swap3_guide');
    await clickNextDialog('swap');
    await runOneGuideSwap('tap', '08_level1_swap4_guide');
    await waitFor((x) => x.guideKind === 'dialog', 20000, 'L1 special spawned dialog');
    await sleep(200);
    await shot('09a_level1_special_on_board');
    await clickNextDialog('swap');
    await runOneGuideSwap('tap');
    await sleep(180);
    await shot('09_level1_boom_fx');
    st = await waitFor((x) => x.guideKind === 'free' && !x.guideActive && !x.inputLocked, 20000, 'L1 free play');
    console.log('L1 free play reached:', JSON.stringify({ goals: st.goals, movesLeft: st.movesLeft }));

    // Special 2-piece non-match swap must bounce (0 moves)
    const invSpec = findInvalidSpecialSwap(st.grid, st.specials || []);
    if (invSpec) {
      const mb = st.movesLeft;
      await doSwap(invSpec.a, invSpec.b, 'tap');
      await sleep(1000);
      const s2 = await getState();
      if (s2.movesLeft !== mb) throw new Error('Special 2-swap non-match deducted moves!');
      console.log('Special 2-piece swap bounces cleanly (3+ required).');
    }

    // Bubble booster test (clock +5 moves)
    const beforeClk = (await getState()).movesLeft;
    await clickButton('prop_clock', 700);
    const afterClk = (await getState()).movesLeft;
    if (afterClk !== beforeClk + 5) throw new Error('Clock booster +5 failed');
    await shot('12_level1_3color_free');

    await playToWin('Level 1');
    st = await getState();
    console.log('L1 WON:', JSON.stringify({ stars: st.stars, score: st.score }));
    await shot('13_level1_win');

    // ---------------- Level 2 (banana horizontal rows guide) ----------------
    await clickButton('win_next', 1100);
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 2 && s.guideKind === 'dialog', 20000, 'L2 guide start');
    await clickNextDialog('swap');
    await runOneGuideSwap('swipe', '15_level2_banana_guide');
    await clickNextDialog('swap');
    await runOneGuideSwap('swipe');
    await sleep(170);
    await shot('16_level2_banana_rows_fx');
    const stL2 = await getState();
    if (!(stL2.lastPowers || []).some((p) => p.fruit === 'banana' && p.source === 'match' && p.direction === 'row')) {
      throw new Error('L2 banana row sweep did not trigger via 3+ match: ' + JSON.stringify(stL2.lastPowers));
    }
    await waitFor((x) => x.guideKind === 'free' && !x.inputLocked, 20000, 'L2 free');
    await playToWin('Level 2');
    await shot('17_level2_win');

    // ---------------- Level 3 (APPLE vertical columns guide) ----------------
    await clickButton('win_next', 1100);
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 3 && s.guideKind === 'dialog', 20000, 'L3 guide start');
    await clickNextDialog('swap');
    await runOneGuideSwap('swipe', '18_level3_apple_guide');
    await clickNextDialog('swap');
    await runOneGuideSwap('swipe');
    await sleep(170);
    await shot('19_level3_apple_col_fx');
    const stL3 = await getState();
    if (!(stL3.lastPowers || []).some((p) => p.fruit === 'apple' && p.source === 'match' && p.direction === 'col')) {
      throw new Error('L3 apple column sweep did not trigger via 3+ match: ' + JSON.stringify(stL3.lastPowers));
    }
    await waitFor((x) => x.guideKind === 'free' && !x.inputLocked, 20000, 'L3 free');
    await playToWin('Level 3');
    st = await getState();
    await shot('21_level3_win');
    await clickButton('win_home', 1000);
    st = await waitFor((x) => x.screen === 'home', 15000, 'home after L3');
    if (st.unlocked < 4) throw new Error('Expected unlocked >= 4 after beating 1-3, got ' + st.unlocked);
    await shot('22_home_after_l3');

    // ---------------- Fruit unlock rules: L10 (3 fruits), L11 (unlock starfruit), L20 (unlock cherry) ----------------
    await evalJs('window.__gameDebug.startLevelById(10)');
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 10 && !s.inputLocked && !s.modalOpen, 20000, 'L10 ready');
    for (const row of st.grid) for (const f of row) {
      if (f !== 'watermelon' && f !== 'banana' && f !== 'apple') throw new Error('L10 must ONLY have watermelon/banana/apple, saw ' + f);
    }
    await shot('unlock_10_three_fruits');

    await evalJs('window.__gameDebug.startLevelById(11)');
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 11 && s.modalOpen, 20000, 'L11 unlock modal open');
    await sleep(500);
    await shot('unlock_11_modal');
    await clickButton('unlock_modal_ok', 700);
    st = await getState();
    if (st.modalOpen || st.poolFruits.length !== 4 || !st.poolFruits.includes('starfruit') || st.poolFruits.includes('cherry')) {
      throw new Error('L11 unlock pool check failed: ' + JSON.stringify(st.poolFruits));
    }
    if (!st.specials.some((sp) => sp.fruit === 'starfruit' && sp.kind === 'power')) {
      throw new Error('L11 should start with a gifted starfruit Lv1 power tile (new-fruit welcome gift)');
    }
    console.log('L11 welcome gift verified: starfruit power tile on board.');
    await shot('unlock_11_starfruit_board');

    await evalJs('window.__gameDebug.startLevelById(20)');
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 20 && s.modalOpen, 20000, 'L20 unlock modal open');
    await sleep(400);
    await shot('unlock_20_modal');
    await clickButton('unlock_modal_ok', 700);
    st = await getState();
    if (st.modalOpen || st.poolFruits.length !== 5 || !st.poolFruits.includes('cherry')) {
      throw new Error('L20 unlock cherry pool check failed: ' + JSON.stringify(st.poolFruits));
    }
    if (!st.specials.some((sp) => sp.fruit === 'cherry' && sp.kind === 'power')) {
      throw new Error('L20 should start with a gifted cherry Lv1 power tile (new-fruit welcome gift)');
    }
    console.log('L20 welcome gift verified: cherry power tile on board.');
    await shot('unlock_20_cherry_board');

    // ---------------- Hazard chapters via Level Map UI (chapter 2 typhoon) ----------------
    await clickButton('game_pause', 500);
    await clickButton('pause_home', 900);
    await waitFor((s) => s.screen === 'home', 10000, 'home before map hazard nav');
    await clickButton('home_map', 500);
    // Navigate to chapter 2 (21-40 typhoon): click map_next once (initial chapter based on unlocked ~4 -> ch1)
    const stMap0 = await getState();
    // Click map_next until we see map_lv_21? Map nodes exist per chapter; click map_next then inspect which map_lv buttons exist via buttonPoint
    let foundTyphoonNode = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const pt25 = await evalJs('window.__gameDebug.buttonPoint("map_lv_25")');
      if (pt25) { foundTyphoonNode = true; break; }
      await clickButton('map_next', 450);
    }
    if (!foundTyphoonNode) throw new Error('Map did not navigate to chapter containing level 25');
    await clickButton('map_lv_25', 700);
    st = await getState();
    if (!st.modalOpen) throw new Error('Map level 25 click did not open prep modal');
    await shot('hz_25_typhoon_prep');
    await clickButton('prep_start', 900);
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 25, 15000, 'L25 screen entered');
    if (st.modalOpen) {
      await sleep(350);
      await shot('hz_typhoon_intro_modal');
      await clickButton('hazard_intro_ok', 600);
    }
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 25 && s.hazard === 'typhoon' && !s.modalOpen && !s.inputLocked, 15000, 'L25 typhoon ready');

    const playFreeMoves = async (count, stopWhen) => {
      for (let i = 0; i < count; i++) {
        const s = await getState();
        if (stopWhen && stopWhen(s)) return s;
        if (s.status !== 'playing') return s;
        const { best } = bestSwapOnGrid(s.grid, s.goals, s.specials || [], s.obstacles || []);
        if (!best) { await sleep(400); continue; }
        const prev = s.movesLeft;
        await doSwap(best.a, best.b, 'swipe');
        await sleep(80);
        await waitFor((x) => (!x.inputLocked && x.status === 'playing') || x.status !== 'playing' || x.modalOpen, 25000, 'free move settle');
        if (!xInputLockWaitNeeded(s)) { /* noop */ }
        const settled = await getState();
        if (stopWhen && stopWhen(settled)) return settled;
        if (settled.status !== 'playing') return settled;
      }
      return await getState();
    };
    const xInputLockWaitNeeded = () => false;
    st = await playFreeMoves(8, (s) => s.movesLeft <= 16);
    await shot('hz_25_typhoon_board');

    const dismissHazardIntro = async (lvId, hz, shotName) => {
      let s = await waitFor((x) => x.screen === 'game' && x.levelId === lvId && x.hazard === hz, 15000, 'hazard level ' + lvId);
      if (s.modalOpen) {
        await sleep(300);
        if (shotName) await shot(shotName);
        await clickButton('hazard_intro_ok', 600);
      }
      return waitFor((x) => x.screen === 'game' && x.levelId === lvId && x.hazard === hz && !x.modalOpen && !x.inputLocked, 15000, 'hazard ' + lvId + ' ready');
    };

    // Rain chapter (45): water tiles visible + water goal icon
    await evalJs('window.__gameDebug.startLevelById(45)');
    st = await dismissHazardIntro(45, 'rain');
    if (st.waterTilesCount <= 0) throw new Error('Rain level 45 should start with water tiles');
    await shot('hz_45_rain_water_board');

    // Hail chapter (65): play until frozen tiles appear
    await evalJs('window.__gameDebug.startLevelById(65)');
    st = await dismissHazardIntro(65, 'hail', 'hz_hail_intro_modal');
    st = await playFreeMoves(8, (s) => (s.frozenCount || 0) > 0);
    if ((st.frozenCount || 0) <= 0) throw new Error('Hail level 65 did not freeze any fruits within 8 moves');
    await sleep(400);
    await shot('hz_65_hail_frozen_board');
    console.log('Hail level verified frozenCount =', st.frozenCount);

    // Background resume simulation: grid unchanged and no crash
    const gridBeforeResume = JSON.stringify(st.grid);
    await evalJs('window.__gameDebug.simulateResume()');
    await sleep(250);
    const stAfterResume = await getState();
    if (JSON.stringify(stAfterResume.grid) !== gridBeforeResume) throw new Error('simulateResume changed engine grid unexpectedly');
    console.log('Background resume sync verified (grid unchanged, 0 errors).');

    // Lightning chapter (85): warning marks on board immediately
    await evalJs('window.__gameDebug.startLevelById(85)');
    const preL85 = await waitFor((s) => s.screen === 'game' && s.levelId === 85 && s.hazard === 'lightning', 15000, 'L85 entered');
    if (!preL85.modalOpen) throw new Error('Expected first-time lightning hazard intro modal on L85');
    st = await dismissHazardIntro(85, 'lightning');
    if ((st.lightningMarksCount || 0) < 2) throw new Error('Lightning level should have warning marks on entry');
    await shot('hz_85_lightning_warning_board');
    st = await playFreeMoves(6, (s) => (s.lightningMarksCount || 0) >= 2 && s.movesLeft <= 20);
    await shot('hz_85_lightning_after_moves');

    console.log('\n=== E2E SUMMARY ===');
    console.log('Uncaught page exceptions:', cdp.pageErrors.length);
    if (cdp.pageErrors.length) console.log(cdp.pageErrors.slice(0, 8).join('\n'));
    console.log('Console error entries:', cdp.consoleErrors.length);
    if (cdp.consoleErrors.length) console.log(cdp.consoleErrors.slice(0, 8).join('\n').slice(0, 2000));

    fs.writeFileSync(path.join(ROOT, 'docs', 'e2e-result.json'), JSON.stringify({
      passed: cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0,
      pageErrors: cdp.pageErrors,
      consoleErrors: cdp.consoleErrors,
      timestamp: new Date().toISOString(),
    }, null, 2), 'utf8');

    if (cdp.pageErrors.length > 0) throw new Error('Uncaught page exceptions during E2E');
    console.log('ALL E2E CHECKS PASSED');
    cleanup();
    process.exit(0);
  } catch (err) {
    console.error('E2E FAILED:', err && err.stack ? err.stack : err);
    try {
      if (cdp) {
        const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(SHOT_DIR, '99_failure_state.png'), Buffer.from(res.data, 'base64'));
        const st = await cdp.send('Runtime.evaluate', { expression: 'window.__gameDebug ? JSON.stringify(window.__gameDebug.getState()) : "no bridge"', returnByValue: true });
        console.log('Failure state:', st.result && st.result.value);
        console.log('Captured pageErrors:', JSON.stringify(cdp.pageErrors || []));
        console.log('Captured consoleErrors:', JSON.stringify((cdp.consoleErrors || []).slice(0, 10)));
      }
    } catch (_e) {}
    cleanup();
    process.exit(1);
  }
}

main();
