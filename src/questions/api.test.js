import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchBank, fetchBankForAdmin, ApiError } from "./api.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

const okJson = (body) => ({ ok: true, status: 200, json: async () => body });

describe("fetchBank", () => {
  it("passes an abort signal and returns null when the request times out", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    vi.stubGlobal("fetch", fetchStub);
    expect(await fetchBank("terms")).toBeNull();
    expect(fetchStub.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null for non-2xx and empty banks", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    expect(await fetchBank("terms")).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okJson([])));
    expect(await fetchBank("terms")).toBeNull();
  });
});

describe("fetchBankForAdmin", () => {
  it("throws ApiError with the status on non-2xx", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const err = await fetchBankForAdmin("terms").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(503);
  });

  it("throws ApiError(0) on network error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed")));
    const err = await fetchBankForAdmin("terms").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });

  it("returns [] for an empty bank and the rows otherwise", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okJson([])));
    expect(await fetchBankForAdmin("terms")).toEqual([]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okJson([{ id: 1 }])));
    expect(await fetchBankForAdmin("terms")).toEqual([{ id: 1 }]);
  });
});
