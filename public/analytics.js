// Visitor stats with PostHog, set up so nothing is stored in the visitor's browser:
//  - persistence "memory": no cookies, no localStorage (so no consent banner); each page view is anonymous;
//  - no person profiles for anonymous visitors, no session recording, surveys, heatmaps or feature flags;
//  - Do Not Track is respected;
//  - events go to /ph on this origin, which the Worker forwards to PostHog, so the CSP stays 'self'.
// The library loads after the page has, so it never competes with the page itself.
(() => {
  const init = () => window.posthog?.init("phc_REPLACE_WITH_YOUR_PROJECT_TOKEN", {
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
  });
  const load = () => {
    const script = document.createElement("script");
    script.src = "/vendor/posthog-1.458.7.no-external.js";
    script.onload = init;
    document.head.append(script);
  };
  if (document.readyState === "complete") load();
  else addEventListener("load", load, { once: true });
})();
