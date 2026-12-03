// Client for the question-bank endpoints.

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function apiBase() {
  const host = globalThis.location?.hostname;
  return host === "localhost" || host === "127.0.0.1"
    ? "http://localhost:8000"
    : "https://accounting-game.cse.eng.auburn.edu/api";
}

// Returns the bank's questions, or null on network error, non-2xx, or empty bank
// so callers can fall back to the spreadsheet.
export async function fetchBank(bank) {
  try {
    const res = await fetch(`${apiBase()}/questions/${encodeURIComponent(bank)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}

// Admin variant: distinguishes a failed load (throws ApiError) from an empty bank ([]).
export async function fetchBankForAdmin(bank) {
  let res;
  try {
    res = await fetch(`${apiBase()}/questions/${encodeURIComponent(bank)}`);
  } catch {
    throw new ApiError(0, "Network error - could not reach the server");
  }
  if (!res.ok) throw new ApiError(res.status, `Could not load questions (${res.status})`);
  let rows;
  try {
    rows = await res.json();
  } catch {
    throw new ApiError(res.status, "Could not read the server response");
  }
  return Array.isArray(rows) ? rows : [];
}

export async function fetchBanks() {
  const res = await fetch(`${apiBase()}/questions/banks`);
  if (!res.ok) throw new ApiError(res.status, "Could not load question banks");
  return res.json();
}

async function write(method, path, body) {
  let res;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Network error - could not reach the server");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body
  }
  if (!res.ok) {
    const detail = data && data.detail;
    throw new ApiError(
      res.status,
      typeof detail === "string" ? detail : `Request failed (${res.status})`
    );
  }
  return data;
}

export const createQuestion = (bank, { prompt, answer }) =>
  write("POST", `/admin/questions/${encodeURIComponent(bank)}`, { prompt, answer });

export const updateQuestion = (id, { prompt, answer }) =>
  write("PUT", `/admin/questions/${encodeURIComponent(id)}`, { prompt, answer });

export const deleteQuestion = (id) =>
  write("DELETE", `/admin/questions/${encodeURIComponent(id)}`);
