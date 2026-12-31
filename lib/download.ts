/**
 * Client-side download utilities.
 */

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Returns a yyyy-MM-dd_HHmm timestamp in Asia/Kolkata (IST).
 */
export function istStamp(d: Date = new Date()): string {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const datePart = dateFmt.format(d).replace(/\//g, '-');
  const timePart = timeFmt.format(d).replace(/,/g, '').trim().replace(':', '');
  return `${datePart}_${timePart}`;
}

/**
 * Device-local midnight start as ISO.
 * The input is a yyyy-MM-dd string in the device's local timezone (IST in production).
 */
export function dayStartISO(yyyyMMdd: string): string {
  return new Date(`${yyyyMMdd}T00:00:00`).toISOString();
}

/**
 * Device-local end-of-day as ISO.
 */
export function dayEndISO(yyyyMMdd: string): string {
  return new Date(`${yyyyMMdd}T23:59:59.999`).toISOString();
}
