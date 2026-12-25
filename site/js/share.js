/* What all pages share: reading the address, and the button that passes it on.
   Each page keeps its selection after the #, as a list with commas, so the address is the view. */
(() => {
'use strict';
window.LINK = {
  tokens() {
    // Some messengers encode the commas; a broken % must not stop the page.
    let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch { /* read it as it is */ }
    return h.split(',').filter(Boolean);
  },
  slug: s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  save(tokens) {
    try { history.replaceState(null, '', tokens.length ? '#' + tokens.map(encodeURIComponent).join(',').replace(/%2B/g, '+') : location.pathname + location.search); } catch { /* not available in some embedded previews */ }
  },
};
const button = document.getElementById('share'), said = document.getElementById('shared'), label = button.textContent;
let timer;
button.addEventListener('click', async () => {
  const url = location.href;
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ title: document.title, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }  // closed without sharing
  }
  try { await navigator.clipboard.writeText(url); }
  catch { prompt('Copy this link:', url); return; }
  button.textContent = said.textContent = 'Link copied';
  clearTimeout(timer); timer = setTimeout(() => { button.textContent = label; said.textContent = ''; }, 2000);
});
})();
