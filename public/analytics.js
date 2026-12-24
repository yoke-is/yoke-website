// Visitor stats with PostHog, set up so nothing is stored in the visitor's browser:
//  - persistence "memory": no cookies, no localStorage (so no consent banner); each page view is anonymous;
//  - unique visitors are counted by an id the Worker makes, new every day (/ph/visitor, src/visitor.js); a page
//    that can't get it within a second still counts as a view, under an id PostHog makes up, if the visitor hasn't left by then;
//  - no person profiles for anonymous visitors, no session recording, surveys, heatmaps or feature flags;
//  - Do Not Track is respected;
//  - events go to /ph on this origin, which the Worker forwards to PostHog, so the CSP stays 'self'.
// The library loads after the page has, so it never competes with the page itself.
(() => {
  const init = (id) => window.posthog?.init("phc_REPLACE_WITH_YOUR_PROJECT_TOKEN", {
    api_host: "/ph",
    ui_host: "https://us.posthog.com",
    persistence: "memory",
    ...(id ? { bootstrap: { distinctID: id } } : {}),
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
  });
  const visitor = async () => {
    try {
      const res = await fetch("/ph/visitor", { signal: AbortSignal.timeout(1000) });
      return res.ok ? (await res.json()).id : null;
    } catch { return null; }
  };
  const load = () => {
    const id = visitor();
    const script = document.createElement("script");
    script.src = "/vendor/posthog-1.458.7.no-external.js";
    script.onload = async () => init(await id);
    document.head.append(script);
  };
  if (document.readyState === "complete") load();
  else addEventListener("load", load, { once: true });
})();
