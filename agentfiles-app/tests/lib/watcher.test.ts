import { describe, expect, it, vi } from "vitest";
import { SkillWatcher } from "../../src/lib/watcher";

describe("watcher", () => {
  it("registers debounced recursive watchers for each unique path", async () => {
    const unwatch = vi.fn();
    const watchImpl = vi.fn(async () => unwatch);
    const onChange = vi.fn();
    const watcher = new SkillWatcher(750, onChange, watchImpl);

    await watcher.watchPaths(["/tmp/a", "/tmp/a", "/tmp/b"]);

    expect(watchImpl).toHaveBeenCalledTimes(2);
    expect(watchImpl).toHaveBeenNthCalledWith(
      1,
      "/tmp/a",
      expect.any(Function),
      { recursive: true, delayMs: 750 },
    );
    expect(watchImpl).toHaveBeenNthCalledWith(
      2,
      "/tmp/b",
      expect.any(Function),
      { recursive: true, delayMs: 750 },
    );

    watcher.close();
    expect(unwatch).toHaveBeenCalledTimes(2);
  });
});
