import { watch, type WatchEvent } from "@tauri-apps/plugin-fs";

type Unwatch = () => void;

interface WatchImplementation {
  (
    paths: string | string[],
    cb: (event: WatchEvent) => void,
    options?: { recursive?: boolean; delayMs?: number },
  ): Promise<Unwatch>;
}

export class SkillWatcher {
  private readonly debounceMs: number;
  private readonly onChange: () => void;
  private readonly watchImpl: WatchImplementation;
  private unwatchers: Unwatch[] = [];

  constructor(
    debounceMs: number,
    onChange: () => void,
    watchImpl: WatchImplementation = watch,
  ) {
    this.debounceMs = debounceMs;
    this.onChange = onChange;
    this.watchImpl = watchImpl;
  }

  async watchPaths(paths: string[]): Promise<void> {
    this.close();
    if (paths.length === 0) {
      return;
    }

    const uniquePaths = [...new Set(paths)];
    for (const path of uniquePaths) {
      try {
        const unwatch = await this.watchImpl(
          path,
          () => this.onChange(),
          {
            recursive: true,
            delayMs: this.debounceMs,
          },
        );
        this.unwatchers.push(unwatch);
      } catch {
        // ignore invalid or unsupported watch targets and keep the rest alive
      }
    }
  }

  close(): void {
    for (const unwatch of this.unwatchers) {
      try {
        unwatch();
      } catch {
        // ignore unwatch cleanup failures
      }
    }
    this.unwatchers = [];
  }
}
