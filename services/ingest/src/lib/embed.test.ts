import { describe, expect, it, vi } from "vitest";
import { runAutoEmbed, type EmbedDeps } from "./embed.js";

const noopLog = { info: () => {}, error: () => {} };

describe("runAutoEmbed", () => {
  it("embeds the given node ids and logs success", async () => {
    const info = vi.fn();
    const deps: EmbedDeps = {
      embedNodes: vi.fn().mockResolvedValue(2),
      log: { info, error: () => {} },
    };
    await runAutoEmbed(["a", "b"], deps);
    expect(deps.embedNodes).toHaveBeenCalledWith(["a", "b"]);
    expect(info).toHaveBeenCalledWith({ msg: "embed.done", requested: 2, embedded: 2 });
  });

  it("does nothing when there are no node ids", async () => {
    const deps: EmbedDeps = { embedNodes: vi.fn(), log: noopLog };
    await runAutoEmbed([], deps);
    expect(deps.embedNodes).not.toHaveBeenCalled();
  });

  it("logs and does not throw when embedding fails (node already persisted)", async () => {
    const error = vi.fn();
    const deps: EmbedDeps = {
      embedNodes: vi.fn().mockRejectedValue(new Error("voyage down")),
      log: { info: () => {}, error },
    };
    await expect(runAutoEmbed(["a"], deps)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    expect((error.mock.calls[0]?.[0] as { msg: string }).msg).toBe("embed.failed");
  });
});
