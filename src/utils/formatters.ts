/** Format an ISO 8601 timestamp as HH:mm:ss. */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '--:--:--'

  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}

/** Format a number with a fixed number of decimal places. */
export function formatValue(value: number, decimals: number): string {
  return value.toFixed(decimals)
}
