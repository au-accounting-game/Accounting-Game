// Pure formatting helpers for the admin "Restore Data" dialog.

// timeZone is optional (defaults to the viewer's zone); tests pass one for determinism.
export function formatBackupDate(iso, timeZone) {
  const opts = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" };
  if (timeZone) opts.timeZone = timeZone;
  return new Date(iso).toLocaleString("en-US", opts);
}

export function formatBackupLine(backup, timeZone) {
  return `Last cleared ${formatBackupDate(backup.cleared_at, timeZone)} by ${backup.cleared_by} — ${backup.profile_count} students, ${backup.game_count} games`;
}

export function formatRestoredLine(backup, timeZone) {
  return `Restored ${formatBackupDate(backup.restored_at, timeZone)}`;
}

export function describeBackupError(status, detail) {
  if (status === 401) return "Not authenticated – log in again";
  if (status === 403) return "Admin access required";
  if (status === 404 || status === 409) return detail;
  return "Restore failed – try again";
}
