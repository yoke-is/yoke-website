// Visitor stats with PostHog, set up so nothing is stored in the visitor's browser:
//  - persistence "memory": no cookies, no localStorage (so no consent banner);
//  - unique visitors are counted by an id the Worker makes for one day (src/visitor.js); a page that
//    can't get it within 2 seconds goes on with PostHog's random one, which counts as no visitor;
//  - a page still open when that day ends sends nothing more: the next page loaded asks for a new id;
//  - no person profiles for anonymous visitors, no session recording, surveys, heatmaps or feature flags;
//  - Do Not Track and Global Privacy Control are respected;
//  - events go to /ph on this origin, which the Worker forwards to PostHog, so the CSP stays 'self'.
// The library loads after the page has, so it never competes with the page itself.
(() => {
  const start = ({ id, ends } = {}) => window.posthog?.init("phc_REPLACE_WITH_YOUR_PROJECT_TOKEN", {
    api_host: "/ph",
    ui_host: "https://us.posthog.com",
    persistence: "memory",
    person_profiles: "identified_only",
    respect_dnt: true,
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    disable_session_recording: true,
    disable_surveys: true,
    enable_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    // Checked at each event, not by a timer, which a sleeping computer or a frozen tab would hold up.
    ...(id ? { bootstrap: { distinctID: id }, before_send: (event) => (Date.now() < ends ? event : null) } : {}),
  });
  const visitor = async () => {
    if ([navigator.doNotTrack, window.doNotTrack].some((v) => v === "1" || v === "yes") || navigator.globalPrivacyControl) return undefined;
    const asked = Date.now();
    try {
      const res = await fetch("/ph/visitor", { signal: AbortSignal.timeout(2000) });
      if (res.status !== 200) return undefined;
      const { id, ms_left } = await res.json();
      return { id, ends: asked + ms_left };
    } catch {
      return undefined;
    }
  };
  const load = () => {
    const found = visitor();
    const script = document.createElement("script");
    script.src = "/vendor/posthog-1.458.7.no-external.js";
    script.onload = async () => start(await found);
    document.head.append(script);
  };
  if (document.readyState === "complete") load();
  else addEventListener("load", load, { once: true });
})();
