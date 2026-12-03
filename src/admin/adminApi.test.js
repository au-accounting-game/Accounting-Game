import { describe, it, expect, vi } from "vitest";
import { clearAllData, fetchBackup, restoreBackup } from "./adminApi.js";

const res = (status, body, text = "") => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (body === undefined) throw new Error("no json");
    return body;
  },
  text: async () => text,
});

describe("clearAllData", () => {
  it("sends DELETE with credentials to /admin/clear-data", async () => {
    const f = vi.fn(async () => res(200, { status: "success" }));
    await expect(clearAllData("http://api", f)).resolves.toEqual({ status: "success" });
    expect(f).toHaveBeenCalledWith("http://api/admin/clear-data", { method: "DELETE", credentials: "include" });
  });
  it("throws with status and body text on a non-2xx", async () => {
    const f = async () => res(403, undefined, '{"detail":"Admin access required"}');
    await expect(clearAllData("http://api", f)).rejects.toThrow('HTTP 403: {"detail":"Admin access required"}');
  });
  it("throws when the result isn't success", async () => {
    const f = async () => res(200, { status: "error" });
    await expect(clearAllData("http://api", f)).rejects.toThrow("Server failed to clear data");
  });
});

describe("fetchBackup", () => {
  it("returns the backup or null, with credentials", async () => {
    const b = { cleared_at: "2026-12-03T15:05:00Z", cleared_by: "a", profile_count: 1, game_count: 2, restored_at: null, restored_by: null };
    const f = vi.fn(async () => res(200, { backup: b }));
    await expect(fetchBackup("http://api", f)).resolves.toEqual(b);
    expect(f).toHaveBeenCalledWith("http://api/admin/backup", { method: "GET", credentials: "include" });
    await expect(fetchBackup("http://api", async () => res(200, { backup: null }))).resolves.toBeNull();
  });
  it("throws status + detail on errors", async () => {
    await expect(fetchBackup("http://api", async () => res(401, { detail: "Not authenticated" })))
      .rejects.toMatchObject({ status: 401, detail: "Not authenticated" });
    await expect(fetchBackup("http://api", async () => { throw new TypeError("net"); }))
      .rejects.toMatchObject({ status: 0 });
  });
});

describe("restoreBackup", () => {
  it("POSTs with credentials and returns the counts", async () => {
    const body = { status: "success", restored_profiles: 3, restored_games: 9 };
    const f = vi.fn(async () => res(200, body));
    await expect(restoreBackup("http://api", f)).resolves.toEqual(body);
    expect(f).toHaveBeenCalledWith("http://api/admin/backup/restore", { method: "POST", credentials: "include" });
  });
  it("passes 404/409 detail through", async () => {
    await expect(restoreBackup("http://api", async () => res(409, { detail: "This backup was already restored" })))
      .rejects.toMatchObject({ status: 409, detail: "This backup was already restored" });
    await expect(restoreBackup("http://api", async () => res(500, undefined)))
      .rejects.toMatchObject({ status: 500, detail: "" });
  });
});
