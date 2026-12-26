/** A shareable section URL without campaign parameters or an earlier fragment. */
export function sectionLink(href, id) {
  const url = new URL(href);
  url.pathname = url.pathname.replace(/\/$/, '');
  url.search = '';
  url.hash = id;
  return url.href;
}

export const copySectionLink = (href, id, clipboard, status) => copyLink(sectionLink(href, id), clipboard, status);

async function copyLink(url, clipboard, status) {
  status.textContent = '';
  try {
    await clipboard.writeText(url);
    status.textContent = 'Link copied';
    setTimeout(() => { if (status.textContent === 'Link copied') status.textContent = ''; }, 2000);
  } catch {
    status.textContent = `Copy this link: ${url}`;
  }
}

/** Gives every heading in the page's own text a button that copies the link to its spot. Every page with
 *  headings loads this file (test/heading-ids.test.mjs). Left out: headings drawn in a product demo
 *  (role="presentation") and ones only screen readers get. Safe to run again after a page adds headings. */
export function installSectionLinks(document, location, clipboard) {
  for (const heading of document.querySelectorAll('h2[id], h3[id], h4[id]')) {
    if (heading.getAttribute('role') === 'presentation' || heading.classList.contains('visually-hidden') || heading.querySelector('.section-copy')) continue;
    // A section named by this heading may have an id of its own, the one its links use.
    const section = heading.closest(`[aria-labelledby="${heading.id}"]`);
    const id = section?.id || heading.id;
    const title = heading.textContent.trim();
    const label = document.createElement('span');
    label.id = `${heading.id}-label`;
    label.append(...heading.childNodes);
    heading.append(label);
    heading.setAttribute('aria-labelledby', label.id);
    section?.setAttribute('aria-labelledby', label.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'section-copy';
    button.setAttribute('aria-label', `Copy link to ${title}`);
    button.title = 'Copy section link';
    // Standard chain-link geometry, drawn here independently of any other site's assets.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2');
    svg.append(path);
    button.append(svg);
    const status = document.createElement('span');
    status.className = 'section-copy-status';
    status.setAttribute('role', 'status');
    button.addEventListener('click', () => copySectionLink(location.href, id, clipboard, status));
    const at = document.createElement('span');
    at.className = 'section-copy-at';
    at.append('\u2060', button);   // a word joiner: it keeps the mark on the last word's line
    heading.append(at, status);
  }
}

if (globalThis.document) {
  installSectionLinks(document, location, navigator.clipboard);
  // A change on the changelog comes with its link in the page: pressing it copies its address too. A click
  // that opens it elsewhere (a new tab or window) is left to the browser.
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a.section-copy');
    if (link && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) copyLink(link.href, navigator.clipboard, link.closest('details').querySelector('.section-copy-status'));
  });
}
