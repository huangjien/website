/**
 * Format a byte count into a human-readable size string.
 * @param {number} bytes - Size in bytes.
 * @returns {string} e.g. "500 B", "1.4 MB", "23 GB"; "-" for invalid input.
 */
export const formatFileSize = (bytes) => {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "-";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  const rounded = size >= 10 ? Math.round(size) : size.toFixed(1);
  return `${rounded} ${units[unitIndex]}`;
};

/**
 * Format a unix timestamp (seconds) as a local date string.
 * @param {number} seconds - Unix timestamp in seconds.
 * @returns {string} Localized date string; "-" for invalid input.
 */
export const formatUnixTime = (seconds) => {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "-";
  }
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
};
