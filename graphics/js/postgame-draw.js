// Draws ONE end-statistics picture with the OBS overlay in a (hidden) frame and returns its PNG bytes. Shared by the post-game pack page and the
// "PNG mentése" buttons of the live control page, so both give exactly the live broadcast's picture (global look included).
import { overlayLink } from './postgame.js';

/** `frame` = an iframe element; resolves with the PNG bytes, or null when the overlay did not draw within `timeoutMs`. */
export async function drawPicture(frame, code, g, token, timeoutMs = 30000) {
  frame.src = 'about:blank'; await new Promise(r => setTimeout(r, 50));
  frame.src = overlayLink(code, g, token);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await new Promise(r => setTimeout(r, 400));
    try {
      const w = frame.contentWindow, o = w && w.__overlay;
      if (o && o.draws() > 0) {
        await new Promise(r => setTimeout(r, 300)); // the partner logo / images are painted right after the count rises
        const blob = await new Promise(res => w.document.getElementById('c').toBlob(res, 'image/png'));
        return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
      }
    } catch { /* the frame is still loading */ }
  }
  return null;
}
