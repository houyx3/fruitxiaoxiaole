/* Build Cocos Creator 3.8.8 project via CLI with clean Electron environment. */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const GAME = path.resolve(__dirname, '..');
const EXE = 'C:/ProgramData/cocos/editors/Creator/3.8.8/CocosCreator.exe';
const platform = process.argv[2] || 'web-mobile';
const debug = process.argv[3] !== 'release';

function runOnce(attempt) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;

  void debug;
  const buildConfig = `platform=${platform}`;

  const logPath = path.join(GAME, 'temp', 'logs', 'project.log');
  if (fs.existsSync(logPath)) {
    try { fs.unlinkSync(logPath); } catch (_e) {}
  }

  const args = ['--project', GAME, '--build', buildConfig, '--nologin'];
  console.log(`\n[Attempt ${attempt}] Running Cocos CLI build...`);
  const start = Date.now();
  const res = spawnSync(EXE, args, {
    env,
    encoding: 'utf8',
    timeout: 540000,
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  const secs = ((Date.now() - start) / 1000).toFixed(1);

  const projLog = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  fs.writeFileSync(path.join(GAME, 'tools', `.build_stdout_${attempt}.log`), (res.stdout || '') + '\n=== PROJECT.LOG ===\n' + projLog, 'utf8');

  const missingClass = /Missing class:|missing or invalid/.test(projLog) || /Missing class:/.test(res.stdout || '');
  console.log(`[Attempt ${attempt}] finished in ${secs}s exit=${res.status} missingClass=${missingClass}`);

  if (res.status !== 0 || missingClass) {
    const combined = (res.stdout || '') + '\n' + projLog;
    const lines = combined.split(/\r?\n/).filter((l) => /error|Missing class/i.test(l) && l.length < 420).slice(0, 25);
    for (const l of lines) console.log(l);
  }
  const outDirCheck = path.join(GAME, 'build', platform);
  const mainJsPath = path.join(outDirCheck, 'assets', 'main', 'index.js');
  const mainFresh = fs.existsSync(mainJsPath) && fs.statSync(mainJsPath).mtimeMs >= start - 2000;
  const finishedOk = (res.stdout || '').includes('Finished') && fs.existsSync(path.join(outDirCheck, 'index.html'));
  return { ok: !missingClass && mainFresh && finishedOk, exit: res.status };
}

for (let attempt = 1; attempt <= 2; attempt++) {
  const r = runOnce(attempt);
  const outDir = path.join(GAME, 'build', platform);
  if (r.ok && fs.existsSync(path.join(outDir, 'index.html'))) {
    const indexHtmlPath = path.join(outDir, 'index.html');
    try { fs.writeFileSync(indexHtmlPath, fs.readFileSync(indexHtmlPath, 'utf8').replace(/<title>.*?<\/title>/, '<title>果力全开 - 阳光果园</title>'), 'utf8'); } catch (_e) {}
    console.log('BUILD SUCCEEDED:', outDir);
    console.log('assets dir:', fs.readdirSync(path.join(outDir, 'assets')));
    const srcDir = path.join(outDir, 'src');
    console.log('src dir:', fs.readdirSync(srcDir));
    process.exit(0);
  }
}
console.error('BUILD FAILED after retries');
process.exit(1);
