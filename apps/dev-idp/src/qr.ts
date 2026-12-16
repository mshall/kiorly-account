import qrcode from 'qrcode-generator';

/**
 * QR code of an otpauth URI as a self-contained SVG, generated in this process.
 * The URI carries the TOTP secret, so it is never sent to an outside QR service and never logged.
 * Always dark on white with a 4-module quiet zone: authenticator apps cannot read it otherwise in the dark theme.
 */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const size = n + 8;
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="220" height="220" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
