// The site's header nav, the same on every page: the static pages carry it as written, and the
// generated ones (tools/blog.mjs, the changelog Worker) take it from here. Indented for a
// <header class="site-header"> block. On a phone the nav keeps only Get Yoke, and SITE_MENU, a
// menu button, holds the rest (styles.css). Both end with Sign in and Sign up, which
// public/account-nav.js swaps for Open Yoke when the visitor is signed in.
export const SITE_MENU = `<details class="nav-menu">
      <summary aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></summary>
      <nav aria-label="Site menu">
        <a href="/features">Features</a>
        <a href="/docs">Docs</a>
        <a href="/handbook/">Handbook</a>
        <a href="/blog">Blog</a>
        <a href="/changelog">Changelog</a>
        <a href="https://github.com/yoke-is">GitHub</a>
        <a href="/sign-in#log-in" class="nav-account" data-account="out">Sign in</a>
        <a href="/sign-up" class="nav-button" data-account="out">Sign up</a>
        <a href="https://app.yoke.is/" class="nav-account nav-button" data-account="in" hidden>Open Yoke</a>
      </nav>
    </details>`;

export const SITE_NAV = `<nav aria-label="Site">
      <a href="/features">Features</a>
      <a href="/docs">Docs</a>
      <a href="/handbook/">Handbook</a>
      <a href="/blog">Blog</a>
      <a href="https://github.com/yoke-is" class="nav-github"><svg class="octocat" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg><span class="nav-label">GitHub</span></a>
      <a href="https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg" class="nav-cta">Get Yoke for Mac</a>
      <a href="/changelog">Changelog</a>
      <a href="/sign-in#log-in" data-account="out">Sign in</a>
      <a href="/sign-up" class="nav-button" data-account="out">Sign up</a>
      <a href="https://app.yoke.is/" class="nav-button" data-account="in" hidden>Open Yoke</a>
    </nav>
    ${SITE_MENU}`;
