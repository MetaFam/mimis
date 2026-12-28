const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB']

/** `bytes` for people: whole bytes, else one decimal in binary units. */
export function sizeOf(bytes: number) {
  let n = bytes
  let unit = 0
  while(n >= 1024 && unit < UNITS.length - 1) {
    n /= 1024
    unit++
  }
  return `${unit === 0 ? n : n.toFixed(1)} ${UNITS[unit]}`
}

/** `size` in binary units, to `precision` decimals at most. */
export function metricize(size: number, options = { precision: 3 }) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB']
  let adjustedSize = size
  let unitIndex = 0
  while(adjustedSize >= 1024 && unitIndex++ < units.length - 1) {
    adjustedSize /= 1024
  }
  return `${adjustedSize.toLocaleString(
    undefined, { maximumFractionDigits: options.precision }
  )}${units[unitIndex]}`
}
