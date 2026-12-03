import { describe, it, expect } from "vitest";
import { formatBackupDate, formatBackupLine, formatRestoredLine, describeBackupError } from "./backupFormat.js";

const backup = {
  cleared_at: "2026-12-03T15:05:00Z", cleared_by: "jdoe", profile_count: 12, game_count: 40,
  restored_at: "2026-12-04T09:30:00Z", restored_by: "jdoe",
};

describe("formatBackupDate", () => {
  it("formats as Mon D, YYYY h:mm AM/PM in the given zone", () => {
    expect(formatBackupDate("2026-12-03T15:05:00Z", "UTC")).toBe("Dec 3, 2026, 3:05 PM");
  });
  it("respects the zone", () => {
    expect(formatBackupDate("2026-12-03T15:05:00Z", "America/Chicago")).toBe("Dec 3, 2026, 9:05 AM");
  });
});

describe("formatBackupLine", () => {
  it("builds the Last cleared line", () => {
    expect(formatBackupLine(backup, "UTC")).toBe("Last cleared Dec 3, 2026, 3:05 PM by jdoe — 12 students, 40 games");
  });
});

describe("formatRestoredLine", () => {
  it("builds the Restored line", () => {
    expect(formatRestoredLine(backup, "UTC")).toBe("Restored Dec 4, 2026, 9:30 AM");
  });
});

describe("describeBackupError", () => {
  it("maps statuses", () => {
    expect(describeBackupError(401, "x")).toBe("Not authenticated – log in again");
    expect(describeBackupError(403, "x")).toBe("Admin access required");
    expect(describeBackupError(404, "No backup to restore")).toBe("No backup to restore");
    expect(describeBackupError(409, "This backup was already restored")).toBe("This backup was already restored");
    expect(describeBackupError(500, "boom")).toBe("Restore failed – try again");
  });
});
