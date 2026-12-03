// Admin data endpoints used by the Students page: Clear All Data and the
// one-slot backup (GET / restore). fetchImpl is injectable for tests.

// Same request semantics as the Phaser AdminDash.clearAllData: DELETE with
// cookies, throw on a non-2xx (status + body text) or a non-success result.
export async function clearAllData(apiBase, fetchImpl = fetch) {
  const response = await fetchImpl(`${apiBase}/admin/clear-data`, {
    method: "DELETE",
    credentials: "include",
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`HTTP ${response.status}: ${error}`);
  }

  const result = await response.json();

  if (result.status !== "success") {
    throw new Error("Server failed to clear data");
  }
  return result;
}

// Error carrying the HTTP status (0 = network) and the server's `detail`.
export class BackupError extends Error {
  constructor(status, detail) {
    super(detail || `HTTP ${status}`);
    this.name = "BackupError";
    this.status = status;
    this.detail = detail;
  }
}

async function backupRequest(url, init, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, { ...init, credentials: "include" });
  } catch {
    throw new BackupError(0, "");
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const detail = body && typeof body.detail === "string" ? body.detail : "";
    throw new BackupError(response.status, detail);
  }
  return body;
}

// Resolves to the backup object, or null when there is none.
export async function fetchBackup(apiBase, fetchImpl = fetch) {
  const body = await backupRequest(`${apiBase}/admin/backup`, { method: "GET" }, fetchImpl);
  return body && body.backup ? body.backup : null;
}

// Resolves to {status, restored_profiles, restored_games}.
export async function restoreBackup(apiBase, fetchImpl = fetch) {
  const body = await backupRequest(`${apiBase}/admin/backup/restore`, { method: "POST" }, fetchImpl);
  if (!body || body.status !== "success") throw new BackupError(500, "");
  return body;
}
