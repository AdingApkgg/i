/** 低频细分、高频合并；保留窄带峰值，静音时不留底柱。 */
export function spectrumBands(bins: Uint8Array, peaks: Uint8Array) {
  let start = 0;
  for (let i = 0; i < peaks.length; i++) {
    const ratio = (i + 1) / peaks.length;
    const end = i + 1 + Math.floor((bins.length - peaks.length) * ratio * ratio);
    let peak = 0;
    for (; start < end; start++) peak = Math.max(peak, bins[start] ?? 0);
    peaks[i] = peak;
  }
}
