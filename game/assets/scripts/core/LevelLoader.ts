/**
 * 万关分包加载器（来自 Gemini 商用优化方案，保留为可选的上万关 CDN 加载能力）。
 *
 * 目前《果力全开》的 500 关由 levelTableData.ts 随包提供，getLevelConfig 同步读取即可；
 * 本模块用于未来把 501+ 关按每 50 关一个 JSON 分包放到 CDN 时接入。
 * 数据约定：每个 chunk 是 `[{ id: 1, ...LevelConfig }, ...]` 的数组；
 * 文件名 levels_00001_00050.json（见 chunkFileName）。
 */
export interface LevelChunkLoaderOptions {
  baseUrl: string;
  chunkSize?: number;
}

export class LevelLoader {
  private cache = new Map<number, any>();
  private loadingChunks = new Map<number, Promise<void>>();
  private chunkSize: number;

  constructor(private opts: LevelChunkLoaderOptions) {
    this.chunkSize = opts.chunkSize ?? 50;
  }

  private getChunkIndex(levelId: number): number {
    return Math.floor((levelId - 1) / this.chunkSize);
  }

  public chunkFileName(chunkIndex: number): string {
    const start = String(chunkIndex * this.chunkSize + 1).padStart(5, '0');
    const end = String((chunkIndex + 1) * this.chunkSize).padStart(5, '0');
    return `levels_${start}_${end}.json`;
  }

  public async getLevel(levelId: number): Promise<any> {
    if (this.cache.has(levelId)) {
      this.maybePreloadNext(levelId);
      return this.cache.get(levelId);
    }
    const chunkIdx = this.getChunkIndex(levelId);
    await this.loadChunk(chunkIdx);
    this.maybePreloadNext(levelId);
    if (!this.cache.has(levelId)) throw new Error(`Level ${levelId} not found in ${this.chunkFileName(chunkIdx)}`);
    return this.cache.get(levelId);
  }

  private maybePreloadNext(levelId: number): void {
    const posInChunk = (levelId - 1) % this.chunkSize;
    // 打到当前分包的最后 10 关时，静默预加载下一个分包
    if (posInChunk >= this.chunkSize - 10) {
      const nextChunk = this.getChunkIndex(levelId) + 1;
      if (!this.loadingChunks.has(nextChunk)) {
        this.loadChunk(nextChunk).catch(() => {});
      }
    }
  }

  private async loadChunk(chunkIdx: number): Promise<void> {
    const existing = this.loadingChunks.get(chunkIdx);
    if (existing) return existing;

    const url = `${this.opts.baseUrl}/${this.chunkFileName(chunkIdx)}`;
    const task = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.json();
      })
      .then((list: any[]) => {
        for (const item of list) this.cache.set(item.id, item);
      })
      .finally(() => {
        this.loadingChunks.delete(chunkIdx);
      });

    this.loadingChunks.set(chunkIdx, task);
    return task;
  }

  public getCached(levelId: number): any | undefined {
    return this.cache.get(levelId);
  }
}
