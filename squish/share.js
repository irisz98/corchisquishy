// corchi squishy · share-card helpers
// QR code of the page people are on. When the game is embedded in an iframe on the brand site,
// the site can pass its own page address with ?share=<url> so the QR leads back there.
export function shareURL() {
  const q = new URLSearchParams(location.search).get('share');
  if (q && /^https?:\/\//.test(q)) return q;
  return new URL('./', location.href).href;   // the Squishy Lab entrance page, whichever mode you made it in
}
// draws a rounded white tile with the QR code; needs lib/qrcode.js (global `qrcode`)
export function drawQR(g, x, y, size, text = shareURL()) {
  if (!window.qrcode) return false;
  const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), cell = size / n, pad = 14;
  g.save(); g.fillStyle = '#fff'; g.shadowColor = 'rgba(120,60,90,.18)'; g.shadowBlur = 18; g.shadowOffsetY = 4;
  g.beginPath(); g.roundRect(x - pad, y - pad, size + pad * 2, size + pad * 2, 22); g.fill(); g.restore();
  g.fillStyle = '#3b2a33';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(x + c * cell, y + r * cell, Math.ceil(cell), Math.ceil(cell));
  return true;
}
