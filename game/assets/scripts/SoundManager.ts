import { AudioClip, Node, resources } from 'cc';
import { SaveManager } from './SaveData';
import { AudioHapticManager, HapticStrength } from './fx/AudioHapticManager';

/**
 * 对外的音频门面：保留原先 play(name, volume, throttleMs) / toggle() 的全部调用方式，
 * 内部改为 AudioHapticManager 的 AudioSource 对象池，从而支持连消音阶爬升、限流与震动反馈。
 */
export class SoundManager {
  private clips: Record<string, AudioClip> = {};
  private clipMap = new Map<string, AudioClip>();
  private haptic: AudioHapticManager;
  private save: SaveManager;

  constructor(hostNode: Node, save: SaveManager) {
    this.save = save;
    this.haptic = new AudioHapticManager(hostNode, this.clipMap, 8);
    this.haptic.setEnabled(save.data.soundOn);
  }

  registerClips(clips: Record<string, AudioClip>): void {
    this.clips = { ...this.clips, ...clips };
    for (const k of Object.keys(clips)) this.clipMap.set(k, clips[k]);
  }

  loadAll(done: () => void): void {
    const names = [
      'click', 'swap', 'pop', 'match3',
      'match3_p1', 'match3_p2', 'match3_p3', 'match3_p4', 'match3_p5', 'match3_p6', 'match3_p7',
      'boom', 'slash', 'pine', 'star', 'win', 'fail',
    ];
    let remaining = names.length;
    const finish = () => {
      remaining--;
      if (remaining <= 0) done();
    };
    for (const name of names) {
      resources.load(`audio/${name}`, AudioClip, (err, clip) => {
        if (!err && clip) {
          this.clips[name] = clip;
          this.clipMap.set(name, clip);
        }
        finish();
      });
    }
  }

  /** 兼容旧接口：第 3 个参数仍是节流毫秒数（0 表示不节流）。 */
  play(name: string, volume = 1, throttleMs = 25): void {
    if (!this.save.data.soundOn) return;
    this.haptic.play(name, volume, throttleMs);
  }

  /** 普通消除 / 连消：音阶随连击级数爬升，并带轻微触感反馈。 */
  playMatch(comboIndex: number, key = 'match3'): void {
    if (!this.save.data.soundOn) return;
    this.haptic.playMatch(comboIndex, key);
  }

  /** 果力爆炸 / 大招 / 合体震感。 */
  vibrate(type: HapticStrength = 'light'): void {
    if (!this.save.data.soundOn) return;
    this.haptic.vibrate(type);
  }

  toggle(): boolean {
    this.save.data.soundOn = !this.save.data.soundOn;
    this.haptic.setEnabled(this.save.data.soundOn);
    this.save.persist();
    if (this.save.data.soundOn) this.play('click', 0.8);
    return this.save.data.soundOn;
  }
}
