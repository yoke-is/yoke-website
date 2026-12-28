// yoke.is/blog: the list, feed and posts.json, made from every public post, and the pages of posts kept
// in the database (src/blog-posts.js). Everything else under /blog is a file in public/.

import { filtersOf, indexPage, postPage, postsJson, rss } from "./blog-render.js";
import { SLUG_RE, publishedPost, publishedPosts } from "./blog-posts.js";
import { siteHeaders, textAsset } from "./text-assets.js";

const LISTS = {
  "/blog": [(posts, url) => indexPage(posts, filtersOf(url.searchParams)), "text/html; charset=utf-8"],
  "/blog/rss.xml": [rss, "application/rss+xml; charset=utf-8"],
  "/blog/posts.json": [postsJson, "application/json"],
};

const send = (request, body, type) => siteHeaders(new Response(request.method === "HEAD" ? null : body, { headers: { "content-type": type } }));

export async function handleBlog(request, env, url) {
  const path = url.pathname;
  const file = async () => (path === "/blog/rss.xml" ? textAsset(request, env, path) : siteHeaders(await env.ASSETS.fetch(request)));
  if (request.method !== "GET" && request.method !== "HEAD") return file();
  if (Object.hasOwn(LISTS, path)) {
    const [render, type] = LISTS[path];
    let posts;
    try {
      posts = await publishedPosts(env);
    } catch (err) {
      // The deployed copy lists the posts kept as files, which beats an error page.
      console.error("blog list unavailable; served the deployed one:", err?.message ?? err);
      return file();
    }
    return send(request, render(posts, url), type);
  }
  const res = await file();
  const slug = path.slice("/blog/".length).replace(/\/$/, "");
  if (res.status !== 404 || !SLUG_RE.test(slug)) return res;
  let page;
  try {
    const post = await publishedPost(env, slug);
    if (!post) return res;
    if (path.endsWith("/")) return siteHeaders(new Response(null, { status: 307, headers: { location: `/blog/${slug}` } }));   // as for a file
    page = postPage(post);
  } catch (err) {
    console.error("blog post unavailable:", slug, err?.name ?? "error");
    return siteHeaders(new Response("This post can't be shown right now. Please try again in a minute.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "60" } }));
  }
  return send(request, page, "text/html; charset=utf-8");
}
