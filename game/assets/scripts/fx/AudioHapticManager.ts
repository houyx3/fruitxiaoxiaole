import { AudioClip, AudioSource, Node } from 'cc';

export type HapticStrength = 'light' | 'medium' | 'heavy';

/**
 * 音阶爬升 + 防爆音限流 + 震动反馈（商用优化提案里的 AudioHapticManager）。
 *
 * 由 SoundManager 持有并对外保持旧的 play(name, volume, throttleMs) 调用方式；
 * 这里额外提供 playMatch(comboIndex) 让连续消除时音调逐级上扬，并触发轻量震动。
 *
 * 适配说明：Gemini 草图里写了 `AudioSource.playbackRate = pitch`，但 Cocos Creator 3.8.8
 * 的 AudioSource 只有音量、没有 playbackRate（那是 VideoPlayer 的属性）。为了让“音阶爬升”
 * 真正可听，这里改为播放预先生成的 7 个变调素材 match3_p1…p7.wav（22050Hz，
 * 比例 1.06/1.12/1.19/1.26/1.33/1.41/1.50），由 tools 里用 ffmpeg 的 asetrate 生成。
 */
export class AudioHapticManager {
  private sfxPool: AudioSource[] = [];
  private voiceCursor = 0;
  private lastPlayTime = new Map<string, number>();
  private enabled = true;
  private comboScale = [1.0, 1.06, 1.12, 1.19, 1.26, 1.33, 1.41, 1.5];

  constructor(private host: Node, private clips: Map<string, AudioClip>, poolSize = 8) {
    for (let i = 0; i < poolSize; i++) {
      const n = new Node(`sfx_${i}`);
      this.host.addChild(n);
      const src = n.addComponent(AudioSource);
      src.playOnAwake = false;
      src.loop = false;
      src.volume = 0.9;
      this.sfxPool.push(src);
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /** 连消音阶：comboIndex 0→1.0、1→1.06、2→1.12 …（最高 1.5 倍速）。 */
  public playMatch(comboIndex: number, key = 'match3'): void {
    if (!this.enabled) return;
    const i = Math.max(0, Math.min(comboIndex, this.comboScale.length - 1));
    const variantKey = i === 0 ? key : `${key}_p${i}`;
    this.play(this.clips.has(variantKey) ? variantKey : key, 0.9, 45);
    this.vibrate(comboIndex >= 3 ? 'medium' : 'light');
  }

  public play(key: string, volume = 1.0, minIntervalMs = 40): void {
    if (!this.enabled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this.lastPlayTime.get(key) || -1e9) < minIntervalMs) return;
    const clip = this.clips.get(key);
    if (!clip) return;
    let src = this.sfxPool.find((s) => !s.playing);
    if (!src) {
      // 全部声道忙时轮询抢占，避免每次连消都只掐断 0 号声道造成爆音/节奏丢失。
      src = this.sfxPool[this.voiceCursor % this.sfxPool.length];
      this.voiceCursor = (this.voiceCursor + 1) % this.sfxPool.length;
    }
    if (!src) return;
    try {
      src.stop();
      src.clip = clip;
      src.volume = Math.max(0.05, Math.min(1, volume));
      src.play();
      this.lastPlayTime.set(key, now);
    } catch (_e) {
      // 浏览器在首次用户手势前可能拒绝播放音频，安全忽略。
    }
  }

  public vibrate(type: HapticStrength): void {
    if (!this.enabled) return;
    try {
      const wxApi = (globalThis as any).wx;
      if (wxApi && typeof wxApi.vibrateShort === 'function') {
        wxApi.vibrateShort({ type });
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        // 浏览器没有用户手势时会拒绝 vibrate 并在控制台报错；先检查 userActivation（支持的浏览器）。
        const ua = (navigator as any).userActivation;
        if (!ua || ua.hasBeenActive) {
          navigator.vibrate(type === 'heavy' ? 35 : type === 'medium' ? 20 : 10);
        }
      }
    } catch (_e) {
      // 不支持振动的桌面浏览器：静默忽略。
    }
  }

  public destroy(): void {
    for (const n of this.host.children.slice()) {
      if (n.name.startsWith('sfx_') && n.isValid) n.destroy();
    }
    this.sfxPool = [];
    this.lastPlayTime.clear();
  }
}
