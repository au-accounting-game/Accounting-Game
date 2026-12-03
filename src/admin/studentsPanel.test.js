import { describe, it, expect } from "vitest";
import { mountStudentsPanel } from "./studentsPanel.js";
import { mountOverlay } from "./mountOverlay.js";

describe("studentsPanel module", () => {
  it("loads without touching the DOM at import time", () => {
    expect(typeof mountStudentsPanel).toBe("function");
    expect(typeof mountOverlay).toBe("function");
  });
});
