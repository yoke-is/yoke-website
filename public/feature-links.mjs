/** A shareable section URL without campaign parameters or an earlier fragment. */
export function sectionLink(href, id) {
  const url = new URL(href);
  url.pathname = url.pathname.replace(/\/$/, '');
  url.search = '';
  url.hash = id;
  return url.href;
}

export async function copySectionLink(href, id, clipboard, status) {
  const url = sectionLink(href, id);
  status.textContent = '';
  try {
    await clipboard.writeText(url);
    status.textContent = 'Link copied';
  } catch {
    status.textContent = `Copy this link: ${url}`;
  }
}

export function installSectionLinks(document, location, clipboard) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/feature-links.css';
  document.head.append(style);
  for (const heading of document.querySelectorAll('.feature-head h2, #f-built')) {
    const section = heading.closest('section[id]');
    const id = section?.id || heading.id;
    if (!id || heading.querySelector('.section-copy')) continue;
    const title = heading.textContent.trim();
    const label = document.createElement('span');
    label.id = `${heading.id || id}-label`;
    label.append(...heading.childNodes);
    heading.append(label);
    heading.setAttribute('aria-labelledby', label.id);
    if (section?.getAttribute('aria-labelledby') === heading.id) section.setAttribute('aria-labelledby', label.id);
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
    heading.append(button, status);
  }
}
