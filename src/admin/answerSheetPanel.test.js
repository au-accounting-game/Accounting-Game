import { describe, it, expect } from "vitest";
import { describeSaveError } from "./answerSheetPanel.js";

describe("describeSaveError", () => {
  it("401 asks the admin to log in again", () => {
    expect(describeSaveError(401, "Not authenticated")).toBe("Not authenticated – log in again");
  });

  it("403 says admin access is required", () => {
    expect(describeSaveError(403, "whatever")).toBe("Admin access required");
  });

  it("409 passes the server message through", () => {
    expect(describeSaveError(409, "Question already exists in this bank")).toBe(
      "Question already exists in this bank"
    );
  });

  it("422 passes the server message through", () => {
    expect(describeSaveError(422, "Question text cannot be blank")).toBe("Question text cannot be blank");
  });

  it("500 and anything else give a generic retry message", () => {
    expect(describeSaveError(500, "Internal Server Error")).toBe("Save failed – try again");
    expect(describeSaveError(0, "Network error - could not reach the server")).toBe("Save failed – try again");
  });

  it("404 passes the server message through", () => {
    expect(describeSaveError(404, "Question not found")).toBe("Question not found");
  });

  it("never returns an empty string for 404/409/422", () => {
    expect(describeSaveError(404, "")).toBe("Question not found");
    expect(describeSaveError(409, undefined)).toBe("Question already exists in this bank");
    expect(describeSaveError(422, "")).toBe("Check the question and try again");
  });

  it("delete failures use a delete-specific fallback", () => {
    expect(describeSaveError(500, "boom", "delete")).toBe("Delete failed – try again");
    expect(describeSaveError(0, "net", "delete")).toBe("Delete failed – try again");
    expect(describeSaveError(500, "boom")).toBe("Save failed – try again");
  });
});
