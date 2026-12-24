/* Capture Gemini-designed new features: 6x6 tutorial, 10x10 obstacles, two Lv3 full-screen effects. */
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'e2e_web.cjs'), 'utf8');
const headEnd = src.indexOf('async function main() {');
const navIdx = src.indexOf("console.log('Navigating to game...');");
const setup = src.slice(0, headEnd) + src.slice(headEnd, navIdx);

const body = `
    console.log('Navigating to game...');
    await cdp.send('Page.navigate', { url: baseUrl });
    await waitFor((s) => s.ready && s.screen === 'home', 60000, 'home ready');
    await sleep(600);

    // 6x6 guide tutorial (L6)
    await evalJs('window.__gameDebug.startLevelById(6)');
    let s = await waitFor((x) => x.screen === 'game' && x.levelId === 6, 15000, 'L6 ready');
    await sleep(600);
    await shot('gemini_l6_6x6_guide');
    console.log('L6 state:', JSON.stringify({ guideKind: s.guideKind, guideSwap: s.guideSwap, gridSize: s.grid.length, pool: s.poolFruits }));

    // 10x10 obstacle board (L15)
    await evalJs('window.__gameDebug.startLevelById(15)');
    s = await waitFor((x) => x.screen === 'game' && x.levelId === 15 && !x.modalOpen && !x.inputLocked, 15000, 'L15 ready');
    await sleep(700);
    await shot('gemini_l15_10x10_obstacles');
    console.log('L15 state:', JSON.stringify({ gridSize: s.grid.length, obstacles: (s.obstacles || []).flat().filter(o => o !== 'none').length }));

    // Two Lv3 full-screen animated effects on L15 board
    await evalJs('window.__gameDebug.previewPower("lemon", 3)');
    await sleep(170); await shot('gemini_lv3_lemon_sunburst_1');
    await sleep(280); await shot('gemini_lv3_lemon_sunburst_2');
    await sleep(900);
    await evalJs('window.__gameDebug.previewPower("starfruit", 3)');
    await sleep(170); await shot('gemini_lv3_star_cosmic_1');
    await sleep(280); await shot('gemini_lv3_star_cosmic_2');
    await sleep(900);

    console.log('gemini-features pageErrors:', cdp.pageErrors.length, cdp.pageErrors.slice(0, 3));
    console.log('gemini-features consoleErrors:', cdp.consoleErrors.length);
    cleanup();
    process.exit(cdp.pageErrors.length === 0 ? 0 : 1);
  } catch (err) {
    console.error('capture failed:', err);
    try { cleanup(); } catch (_e) {}
    process.exit(1);
  }
}
main();
`;
fs.writeFileSync(path.join(__dirname, '_run_gemini_features.cjs'), setup + body, 'utf8');
