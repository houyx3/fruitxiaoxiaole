import { AudioClip, AudioSource, Node, resources } from 'cc';
import { SaveManager } from './SaveData';

export class SoundManager {
  private clips: Record<string, AudioClip> = {};
  private source: AudioSource;
  private save: SaveManager;
  private lastPlayTime: Record<string, number> = {};

  constructor(hostNode: Node, save: SaveManager) {
    this.save = save;
    this.source = hostNode.addComponent(AudioSource);
    this.source.playOnAwake = false;
    this.source.loop = false;
    this.source.volume = 0.8;
  }

  registerClips(clips: Record<string, AudioClip>): void {
    this.clips = { ...this.clips, ...clips };
  }

  loadAll(done: () => void): void {
    const names = ['click', 'swap', 'pop', 'match3', 'boom', 'slash', 'pine', 'star', 'win', 'fail'];
    let remaining = names.length;
    const finish = () => {
      remaining--;
      if (remaining <= 0) done();
    };
    for (const name of names) {
      resources.load(`audio/${name}`, AudioClip, (err, clip) => {
        if (!err && clip) this.clips[name] = clip;
        finish();
      });
    }
  }

  play(name: string, volume = 1, throttleMs = 25): void {
    if (!this.save.data.soundOn) return;
    const clip = this.clips[name];
    if (!clip) return;
    const now = Date.now();
    if (this.lastPlayTime[name] && now - this.lastPlayTime[name] < throttleMs) return;
    this.lastPlayTime[name] = now;
    try {
      this.source.playOneShot(clip, Math.max(0.05, Math.min(1, volume)));
    } catch (_e) {
      // Audio playback can fail before first gesture on some browsers; ignore safely.
    }
  }

  toggle(): boolean {
    this.save.data.soundOn = !this.save.data.soundOn;
    this.save.persist();
    if (this.save.data.soundOn) this.play('click', 0.8);
    return this.save.data.soundOn;
  }
}
