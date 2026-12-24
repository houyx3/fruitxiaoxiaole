/* Browser check for the commercial-upgrade integration: win-streak boosters, lucky drop DDA, VFX manager dim. */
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

    const setDda = async (obj) => {
      await evalJs('window.localStorage.setItem("guoliquankai_dda_v1", ' + JSON.stringify(JSON.stringify(obj)) + ')');
      await cdp.send('Page.reload');
      await waitFor((s) => s.ready && s.screen === 'home', 60000, 'home after reload');
      await sleep(400);
    };

    // 1) winStreak=3 => starting a non-guide level (10) should grant 2 Lv1 special tiles
    await setDda({ winStreak: 3, consecutiveFails: {} });
    await evalJs('window.__gameDebug.startLevelById(10)');
    let st = await waitFor((s) => s.screen === 'game' && s.levelId === 10 && !s.inputLocked && !s.modalOpen, 20000, 'L10 with streak boosters');
    console.log('streak-state:', JSON.stringify({ winStreak: st.winStreak, startBoostersGranted: st.startBoostersGranted, specials: st.specials.length, lucky: st.luckyDropFactor }));
    if (st.winStreak !== 3 || st.startBoostersGranted !== 2 || st.specials.length < 2) throw new Error('Win-streak start boosters not applied as expected');
    await shot('upgrade_streak3_2boosters');

    // 2) VfxManager dim + hit-stop path (preview lv3 watermelon)
    await evalJs('window.__gameDebug.previewPower("watermelon", 3)');
    await sleep(130);
    await shot('upgrade_vfx_dim_focus');
    await sleep(900);

    // 3) fails=3 on level 10 => lucky drop factor 1.25 and no streak boosters
    await setDda({ winStreak: 0, consecutiveFails: { '10': 3 } });
    await evalJs('window.__gameDebug.startLevelById(10)');
    st = await waitFor((s) => s.screen === 'game' && s.levelId === 10 && !s.inputLocked && !s.modalOpen, 20000, 'L10 with dda fails');
    console.log('dda-state:', JSON.stringify({ winStreak: st.winStreak, failsThisLevel: st.failsThisLevel, luckyDropFactor: st.luckyDropFactor, startBoostersGranted: st.startBoostersGranted }));
    if (st.failsThisLevel !== 3 || st.luckyDropFactor !== 1.25 || st.startBoostersGranted !== 0) throw new Error('DDA lucky factor/booster state unexpected');
    await shot('upgrade_dda_lucky_factor');

    // 4) DDA revive offer on a near-miss loss → free +5 moves resumes the SAME attempt
    await evalJs('window.__gameDebug.debugForceNearLose()');
    st = await waitFor((s) => s.modalOpen, 10000, 'lose modal after force');
    await sleep(400);
    await shot('upgrade_revive_offer');
    const revivePoint = await evalJs('window.__gameDebug.buttonPoint("fail_revive")');
    console.log('revive-button point:', JSON.stringify(revivePoint), '| goals:', JSON.stringify(st.goals));
    if (!revivePoint) throw new Error('fail_revive button missing on near-miss loss');
    await clickButton('fail_revive', 800);
    st = await waitFor((s) => s.screen === 'game' && s.status === 'playing' && !s.modalOpen && !s.inputLocked && s.movesLeft === 5, 15000, 'revive resumes with 5 moves');
    console.log('revived-state:', JSON.stringify({ status: st.status, movesLeft: st.movesLeft, revivedOnce: st.revivedOnce, failsThisLevel: st.failsThisLevel }));
    await shot('upgrade_revive_resumed');

    console.log('commercial-upgrade pageErrors:', cdp.pageErrors.length, cdp.pageErrors.slice(0, 3));
    console.log('commercial-upgrade consoleErrors:', cdp.consoleErrors.length);
    cleanup();
    process.exit(cdp.pageErrors.length === 0 ? 0 : 1);
  } catch (err) {
    console.error('commercial-upgrade check failed:', err);
    try { cleanup(); } catch (_e) {}
    process.exit(1);
  }
}
main();
`;
fs.writeFileSync(path.join(__dirname, '_run_commercial_upgrade.cjs'), setup + body, 'utf8');
