// The header offers Sign in and Sign up, or Open Yoke to a visitor already signed in. Clerk
// (clerk.yoke.is) keeps a __client_uat cookie on yoke.is: the time of the last sign-in, or 0 once
// signed out. Its value is all this reads; the sign-in itself lives at /sign-in and app.yoke.is.
(() => {
  if (!/(?:^|;\s*)__client_uat(?:_[\w-]+)?=[1-9]/.test(document.cookie)) return;
  for (const a of document.querySelectorAll('.site-header [data-account]')) a.hidden = a.dataset.account !== "in";
})();
