/* Capture peak-action frames of redesigned directional VFX (banana sweep, apple thunder, starfruit cross). */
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
    await evalJs('window.__gameDebug.startLevelById(15)');
    await waitFor((s) => s.screen === 'game' && s.levelId === 15 && !s.inputLocked && !s.modalOpen, 20000, 'L15 ready');
    await sleep(1000);

    const shootPower = async (fruit, lv, shots) => {
      await evalJs(\`window.__gameDebug.previewPower("\${fruit}", \${lv})\`);
      const t0 = Date.now();
      for (const [atMs, name] of shots) {
        const remain = atMs - (Date.now() - t0);
        if (remain > 0) await sleep(remain);
        await shot(name);
      }
      await sleep(1300);
    };

    await shootPower('banana', 1, [[110, 'vfx_new_banana_lv1_1_extend'], [210, 'vfx_new_banana_lv1_2_blades']]);
    await shootPower('banana', 3, [[170, 'vfx_new_banana_lv3_6rows_a'], [290, 'vfx_new_banana_lv3_6rows_b']]);
    await shootPower('apple', 1, [[140, 'vfx_new_apple_lv1_1_bolts'], [260, 'vfx_new_apple_lv1_2_sparks']]);
    await shootPower('apple', 3, [[190, 'vfx_new_apple_lv3_6cols']]);
    await shootPower('starfruit', 1, [[130, 'vfx_new_star_lv1_1_lances'], [240, 'vfx_new_star_lv1_2_flowers']]);
    await shootPower('starfruit', 3, [[150, 'vfx_new_star_lv3_1_cross'], [260, 'vfx_new_star_lv3_2_comet']]);

    console.log('VFX showcase pageErrors:', cdp.pageErrors.length, cdp.pageErrors.slice(0, 3));
    console.log('VFX showcase consoleErrors:', cdp.consoleErrors.length);
    cleanup();
    process.exit(cdp.pageErrors.length === 0 ? 0 : 1);
  } catch (err) {
    console.error('Showcase failed:', err);
    try { cleanup(); } catch (_e) {}
    process.exit(1);
  }
}
main();
`;
fs.writeFileSync(path.join(__dirname, '_run_vfx_showcase.cjs'), setup + body, 'utf8');
