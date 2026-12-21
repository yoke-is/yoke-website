export const IMAGE_FILES = new Set(["board.png", "chat.png", "demo-agent-logos.png", "demo-agent-row.png", "demo-agent-terminal.png", "demo-draw-in-box.png", "demo-env-backup.png", "demo-label-filter.png", "demo-memory.png", "demo-needs-you.png", "demo-prompt-card.png", "demo-rename.png", "demo-shared-canvas.png", "demo-stop-bar.png", "demo-task-canvases.png", "memory.png"]);

// The public app's generated assets stay current without a site deployment for each merge.
export async function appImage(request, url) {
  const file = url.pathname.slice('/app-images/'.length);
  if (!IMAGE_FILES.has(file)) return new Response('Not found',{status:404});
  if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed',{status:405,headers:{allow:'GET, HEAD'}});
  const unavailable = () => new Response('Image temporarily unavailable',{status:503,headers:{'cache-control':'no-store'}});
  try {
    // A fixed repository/path, no incoming headers, and no query string: this is not an open proxy.
    const response = await fetch(`https://raw.githubusercontent.com/yoke-is/yoke/app-screenshots/${file}`, {
      // Manual mode is supported at our compatibility date; reject 3xx without following it.
      redirect:'manual', signal:AbortSignal.timeout(10000), cf:{cacheTtl:300,cacheEverything:true},
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return new Response('Not found',{status:404,headers:{'cache-control':'public, max-age=60'}});
    }
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/png') {
      await response.body?.cancel();
      return unavailable();
    }
    if (request.method === 'HEAD') await response.body?.cancel();
    return new Response(request.method === 'HEAD' ? null : response.body, {headers:{
      'content-type':'image/png', 'cache-control':'public, max-age=300', 'x-content-type-options':'nosniff',
    }});
  } catch {return unavailable();}
}
