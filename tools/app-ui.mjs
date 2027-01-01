// Builds public/app-ui.css from the Yoke app's own stylesheets, so the Features page's demos are
// drawn with the app's real tokens and rules, and the generated part of public/deploy-demo.css
// from the app's src/deploy.css. Every rule is scoped under `.yk` (the app's :root,
// html and body become `.yk` itself); comments are dropped; @keyframes are kept as they are.
//
//   node tools/app-ui.mjs              # read the app from GitHub (yoke-is/yoke, its latest release)
//   YOKE_APP_REF=v0.1.23 node tools/app-ui.mjs   # or from a given tag or branch
//   YOKE_APP_DIR=../yoke node tools/app-ui.mjs   # or from a local checkout
//
// test/features.test.mjs rebuilds it the same way and fails when the app has changed since.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const APP_REPO = "yoke-is/yoke";
export const APP_FILES = ["src/theme.css", "src/styles.css", "src/agents.css", "src/voice/voice.css", "src/board.css", "src/drag/drag.css", "src/memory.css", "src/reply.css", "src/settings.css", "src/library.css", "src/pastedPill.css", "src/commandPalette.css", "src/components/progressPictures.css", "src/components/threadFollow.css"];
export const DEPLOY_FILE = "src/deploy.css";
export const OUT = fileURLToPath(new URL("../public/app-ui.css", import.meta.url));
export const DEPLOY_OUT = fileURLToPath(new URL("../public/deploy-demo.css", import.meta.url));

/** The app version the site describes: YOKE_APP_REF when set, else the app's latest release tag,
 *  since the site describes what people can install, not unreleased main. */
export async function appRef(ref = process.env.YOKE_APP_REF) {
  if (ref) return ref;
  return (latest ??= latestTag().catch((e) => {
    latest = undefined;
    throw e;
  }));
}
/** Looked up once per process, so every check in a test run compares with the same release; a
 *  failed lookup isn't kept, so the next check tries again. */
let latest;

/** The tag the release page redirects to (`…/releases/tag/<tag>`): not GitHub's API, whose
 *  unauthenticated limit CI runners, which share addresses, can exhaust. */
export async function latestTag(get = fetch) {
  const res = await get(`https://github.com/${APP_REPO}/releases/latest`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(15_000) });
  const tag = tagFromLocation(res.headers.get("location"));
  if (!tag) throw new Error(`the latest release page didn't name a tag (HTTP ${res.status})`);
  return tag;
}

/** `v0.1.23` from `https://github.com/yoke-is/yoke/releases/tag/v0.1.23`, else null. */
export function tagFromLocation(location) {
  const m = /\/releases\/tag\/([^/?#]+)$/.exec(location ?? "");
  return m ? decodeURIComponent(m[1]) : null;
}

/** One app file at `ref`, from GitHub. */
export async function readAppFile(ref, f) {
  const res = await fetch(`https://raw.githubusercontent.com/${APP_REPO}/${ref}/${f}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`GET ${f}: HTTP ${res.status}`);
  return res.text();
}

/** The app's files, from `dir` when given, else from GitHub at its latest release (in parallel, 15 s each). */
export async function readApp(dir = process.env.YOKE_APP_DIR, files = APP_FILES) {
  const ref = dir ? null : await appRef();
  const one = async (f) => {
    if (dir) return readFile(join(dir, f), "utf8");
    return readAppFile(ref, f);
  };
  const texts = await Promise.all(files.map(one));
  return Object.fromEntries(files.map((f, i) => [f, texts[i]]));
}

/** Top-level blocks of a stylesheet: [{ prelude, body }], comments removed. */
export function blocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  let depth = 0;
  let start = 0;
  let open = -1;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== "\\") quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === ";" && depth === 0 && text.slice(start, i).trim().startsWith("@")) {
      const rule = text.slice(start, i).trim();
      // An import of a file APP_FILES already lists adds nothing; any other would be lost.
      const file = /^@import\s+["']\.\/([\w-]+\.css)["']$/.exec(rule)?.[1];
      if (!APP_FILES.includes(`src/${file}`)) throw new Error(`unsupported statement at-rule: ${rule}`);
      start = i + 1;
    } else if (c === "{") {
      if (depth++ === 0) open = i;
    } else if (c === "}") {
      if (--depth === 0) {
        out.push({ prelude: text.slice(start, open).trim(), body: text.slice(open + 1, i) });
        start = i + 1;
      }
      if (depth < 0) throw new Error("unbalanced } in stylesheet");
    }
  }
  if (depth !== 0) throw new Error("unbalanced { in stylesheet");
  return out;
}

/** Split a selector list on top-level commas (not those inside :is(), :has() or [..]). */
function splitList(sel) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (const c of sel) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  parts.push(cur.trim());
  return parts;
}

/** One selector under `.yk`; null for selectors that only make sense on the app's own <html>, its
 * dark theme included: the demos are always light. */
export function scope(sel) {
  if (sel === ":root" || sel === "html" || sel === "body") return ".yk";
  if (/^(html|:root|:where\(:root)[.\[:]/.test(sel)) return null;
  if (/^(html|body)\s/.test(sel)) return `.yk ${sel.replace(/^(html|body)\s+/, "")}`;
  return `.yk ${sel}`;
}

/** A rule's declarations, one space apart: split only at top-level `;`; strings kept as written. */
export function decls(body) {
  const out = [];
  let cur = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) {
      cur += c;
      if (c === "\\") cur += body[++i] ?? "";
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === ";" && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    if (/\s/.test(c)) {
      if (cur && !cur.endsWith(" ")) cur += " ";
      continue;
    }
    cur += c;
  }
  out.push(cur.trim());
  return out.filter(Boolean).join("; ");
}

function emit(list, indent = "") {
  const lines = [];
  for (const { prelude, body } of list) {
    if (prelude.startsWith("@keyframes")) {
      lines.push(`${indent}${prelude} {${blocks(body).map((b) => ` ${b.prelude} { ${decls(b.body)}; }`).join("")} }`);
    } else if (prelude.startsWith("@")) {
      const inner = emit(blocks(body), indent + "  ");
      if (inner.length) lines.push(`${indent}${prelude.replace(/\s+/g, " ")} {`, ...inner, `${indent}}`);
    } else {
      const sels = [...new Set(splitList(prelude).map(scope).filter(Boolean))];
      if (sels.length && decls(body)) lines.push(`${indent}${sels.join(", ")} { ${decls(body)}; }`);
    }
  }
  return lines;
}

/** One app stylesheet, scoped under .yk the same way (for copies kept outside app-ui.css). */
export function scoped(css) {
  return emit(blocks(css)).join("\n") + "\n";
}

/** deploy-demo.css with its generated rules rebuilt from the app's src/deploy.css: the leading
 * comment and everything from the "Site adjustments" marker on are written by hand and kept. */
export function deployDemo(current, deployCss) {
  const header = /^\/\*[\s\S]*?\*\/\n/.exec(current);
  if (!header) throw new Error("deploy-demo.css must start with its header comment");
  const marker = current.indexOf("/* Site adjustments", header[0].length);
  if (marker < 0) throw new Error("deploy-demo.css lost its /* Site adjustments marker");
  return header[0] + scoped(deployCss) + "\n" + current.slice(marker);
}

/** public/app-ui.css for these app files ({ path: css }). */
export function build(files) {
  const out = [
    "/* Generated by tools/app-ui.mjs from the Yoke app's stylesheets (github.com/yoke-is/yoke). Do not edit:",
    "   change the app, then run `node tools/app-ui.mjs`. Every rule is scoped under .yk. */",
  ];
  for (const f of APP_FILES) {
    if (!(f in files)) throw new Error(`missing app file ${f}`);
    out.push("", `/* ${f} */`, ...emit(blocks(files[f])));
  }
  return out.join("\n") + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [app, deploy] = await Promise.all([readApp(), readApp(undefined, [DEPLOY_FILE])]);
  // Build both before writing either, so a failure leaves the two files in step.
  const outputs = [[OUT, build(app)], [DEPLOY_OUT, deployDemo(await readFile(DEPLOY_OUT, "utf8"), deploy[DEPLOY_FILE])]];
  for (const [path, text] of outputs) {
    await writeFile(path, text);
    console.log(`wrote ${path}`);
  }
}
