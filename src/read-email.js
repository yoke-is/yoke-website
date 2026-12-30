// Reads a raw email: who it is from, whether that was proven, and the words the person typed.

const MAX_DEPTH = 8;
const MAX_PARTS = 100;

const latin1 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return s;
};
const toBytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);

/** A message or part cut into its headers, in order with folded lines joined, and its body. */
function split(raw) {
  const at = raw.startsWith("\n") ? 0 : raw.indexOf("\n\n");
  const head = at < 0 ? raw : raw.slice(0, at);
  const headers = [];
  for (const line of head.split("\n")) {
    if (/^[ \t]/.test(line) && headers.length) headers.at(-1)[1] += ` ${line.trim()}`;
    else {
      const colon = line.indexOf(":");
      if (colon > 0) headers.push([line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()]);
    }
  }
  return { headers, body: at < 0 ? "" : raw.slice(at === 0 ? 1 : at + 2) };
}

const all = (headers, name) => headers.filter(([n]) => n === name).map(([, v]) => v);
const first = (headers, name) => all(headers, name)[0] ?? "";

/** `value` with a space for each comment (nested ones too), or null when its quotes or parentheses don't close. */
function withoutComments(value) {
  let out = "", depth = 0, quoted = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === "\\" && (quoted || depth)) {
      if (!depth) out += c + (value[i + 1] ?? "");
      i++;
    } else if (c === '"' && !depth) { quoted = !quoted; out += c; }
    else if (c === "(" && !quoted) { if (!depth++) out += " "; }
    else if (c === ")" && !quoted) { if (--depth < 0) return null; }
    else if (!depth) out += c;
  }
  return depth || quoted ? null : out;
}

/** The one address the From header names, in lower case. Null for none, several, or one a reader could take
 *  two ways. */
export function fromAddress(headers) {
  const values = all(headers, "from");
  if (values.length !== 1) return null;
  const bare = withoutComments(values[0])?.replace(/"(?:[^"\\]|\\.)*"/g, "").trim();
  if (!bare || /[,;:"\\]/.test(bare)) return null;
  const angled = bare.match(/^[^<>@]*<([^<>\s]+)>$/);
  const address = angled ? angled[1] : bare;
  return /^[^\s<>@]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(address) ? address.toLowerCase() : null;
}

/** Whether Cloudflare, which took the mail in, found that `domain` stands behind the From address (DMARC: an
 *  SPF or DKIM pass for that same domain). Only the first Authentication-Results field is Cloudflare's; a
 *  sender can write any after it. Parts of it repeat what the sender chose, so anything but one plain DMARC
 *  result in the line as it came, comments and all, for `domain` where it names one, is a no. */
export function provenFrom(headers, domain) {
  const raw = first(headers, "authentication-results"), value = withoutComments(raw);
  if (!value || /["\\]/.test(value) || raw.match(/(?<![\w.-])dmarc=/gi)?.length !== 1) return false;
  const [server, ...results] = value.split(";").map((s) => s.trim().toLowerCase());
  const dmarc = results.filter((r) => r.startsWith("dmarc="));
  if (!/^mx\.cloudflare\.net( 1)?$/.test(server) || dmarc.length !== 1) return false;
  const words = dmarc[0].split(/\s+/);
  return words[0] === "dmarc=pass" && words.every((w) => !w.startsWith("header.from=") || w === `header.from=${domain}`);
}

/** Whether a machine sent it: an out-of-office answer, a delivery report, a list. */
export function automatic(headers) {
  const auto = first(headers, "auto-submitted").toLowerCase();
  return Boolean(auto && !/^no\b/.test(auto)) || /^(bulk|junk|list|auto_reply)$/i.test(first(headers, "precedence"))
    || ["x-autoreply", "x-autorespond", "list-id"].some((n) => first(headers, n))
    || /^multipart\/report\b/i.test(first(headers, "content-type"));
}

function contentType(headers) {
  const [type, ...rest] = (first(headers, "content-type") || "text/plain").match(/(?:[^;"]|"(?:[^"\\]|\\.)*")+/g) ?? ["text/plain"];
  const params = {};
  for (const p of rest) {
    const [, name, quoted, plain] = p.match(/^\s*([\w-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|(\S+))\s*$/) ?? [];
    if (name) params[name.toLowerCase()] = quoted?.replace(/\\(.)/g, "$1") ?? plain;
  }
  return { type: type.trim().toLowerCase(), params };
}

function decoded({ headers, body }, charset) {
  const encoding = first(headers, "content-transfer-encoding").toLowerCase();
  let text = body;
  if (encoding === "base64") {
    const clean = body.replace(/[^A-Za-z0-9+/]/g, "");
    text = atob(clean.slice(0, clean.length - (clean.length % 4 === 1 ? 1 : 0)));
  } else if (encoding === "quoted-printable") {
    text = body.replace(/[ \t]+$/gm, "").replace(/=\n/g, "").replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
  let decoder;
  try { decoder = new TextDecoder(charset || "utf-8"); } catch { decoder = new TextDecoder(); }
  return decoder.decode(toBytes(text)).replace(/\r\n?/g, "\n");
}

/** Text sent as format=flowed, with its wrapped lines joined again (RFC 3676). */
function unflowed(text, joinWords) {
  const out = [];
  let open = false, depth = 0;
  for (const line of text.split("\n")) {
    const quote = line.match(/^>*/)[0].length;
    const words = line.slice(quote).replace(/^ /, "");
    const signature = words === "-- ";
    if (open && quote === depth && !signature) out[out.length - 1] += words;
    else out.push((quote ? `${">".repeat(quote)} ` : "") + words);
    open = !signature && words.endsWith(" ");
    if (open && joinWords) out[out.length - 1] = out.at(-1).slice(0, -1);
    depth = quote;
  }
  return out.join("\n");
}

function walk(part, found, depth = 0, related = false) {
  if (depth > MAX_DEPTH || ++found.parts > MAX_PARTS) return;
  const { type, params } = contentType(part.headers);
  if (type.startsWith("multipart/")) {
    if (!params.boundary) return;
    const [, ...pieces] = `\n${part.body}`.split(`\n--${params.boundary}`);
    for (const piece of pieces) {
      if (piece.startsWith("--")) break;
      const start = piece.indexOf("\n");
      if (start >= 0) walk(split(piece.slice(start + 1)), found, depth + 1, related || type === "multipart/related");
    }
    return;
  }
  const attached = /^attachment\b/i.test(first(part.headers, "content-disposition"));
  if (type === "text/plain" && !attached) {
    const text = decoded(part, params.charset);
    found.texts.push(params.format?.toLowerCase() === "flowed" ? unflowed(text, params.delsp?.toLowerCase() === "yes") : text);
  } else if (attached || (type !== "text/html" && !related)) found.files++;
}

/** A raw email's headers, its plain text (null when it has none) and how many files came with it, leaving
 *  out pictures its HTML draws. */
export function readEmail(bytes) {
  const message = split(latin1(bytes).replace(/\r\n/g, "\n"));
  const found = { texts: [], files: 0, parts: 0 };
  walk(message, found);
  return { headers: message.headers, text: found.texts.length ? found.texts.join("\n") : null, files: found.files };
}

const QUOTED = /^\s*>/;
const YOKE_ADDRESS = /[<[](mailto:)?[^\s<>@]+@yoke\.is[>\]]/i;
const isIntro = (s) => /:$/.test(s) && /\d{4}|\d{1,2}[:.]\d\d/.test(s) && /@|\bYoke\b/.test(s);

const SENDER = String.raw`"?Yoke"?\s*<\s*[^\s<>@]+@yoke\.is(?:<mailto:[^\s<>]+>)?>`;
/** The whole introduction as mail apps write it in French, German, and Norwegian or Danish. Only these are
 *  known without a marked line below: a typed line can have a date, a time and Yoke's address too. */
const FOREIGN = new RegExp(String.raw`^(?:Le \D{0,9}\d.*, ${SENDER}\s+a écrit\s?|Am \D{0,9}\d.* schrieb ${SENDER}|Den \D{0,9}\d.* skrev ${SENDER}):$`);

/** How many lines ending at `end` are the "On …, Yoke wrote:" that introduces a quote, or 0. */
function introAt(lines, end, known = isIntro) {
  for (let n = 1, text = ""; n <= 3 && lines[end - n + 1]?.trim(); n++) {
    text = `${lines[end - n + 1].trim()} ${text}`.trim();
    if (known(text)) return n;
  }
  return 0;
}

/** Whether a line reads as a header in some language: "Gesendet: Sonntag". */
const labelled = (l) => /^\W*\p{L}[^:：@]{0,24}(?::\s|：)/u.test(l);

const RULE = /^\s*[-_]{5,}\s*$/;

/** Where the quote headed by line `i` starts: at the rule over it, which may have an empty line below. */
function withRule(lines, i) {
  const above = lines[i - 1] ?? "";
  if (RULE.test(above)) return i - 1;
  return !above.trim() && RULE.test(lines[i - 2] ?? "") ? i - 2 : i;
}

/** Where a quote starts that no line of marks with ">", as Outlook writes it, or the end. */
function unmarkedQuote(lines) {
  const lastQuoted = lines.findLastIndex((l) => QUOTED.test(l));
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*-{2,}\s*Original Message\s*-{2,}\s*$/i.test(lines[i])) return i;
    const next = lines.slice(i + 1, i + 6);
    if (/^\W*From:\W/i.test(lines[i]) && next.some((l) => /^\W*(Sent|Date):\W/i.test(l)) && next.some((l) => /^\W*(To|Subject):\W/i.test(l))) {
      return withRule(lines, i);
    }
    // The same block in any language: three labelled lines, below a rule or first giving a yoke.is address
    // as a mail header does, <hello@yoke.is>.
    if ([0, 1, 2].every((n) => labelled(lines[i + n] ?? ""))) {
      const above = lines[i - 1] ?? "";
      if (/^_{10,}\s*$/.test(above) || YOKE_ADDRESS.test(lines[i])) return /^-{3,}[^-].*-{3,}\s*$/.test(above) ? i - 1 : withRule(lines, i);
    }
    if (i >= lastQuoted && /:$/.test(lines[i].trim())) {
      const n = introAt(lines, i, /\bwrote:$/.test(lines[i].trim()) ? isIntro : (s) => FOREIGN.test(s));
      if (n) return i - n + 1;
    }
  }
  return lines.length;
}

/** What the person typed: the text without what it quotes and without their signature. Words typed between
 *  or below quoted lines stay. */
export function typedWords(text) {
  let lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/\u00a0/g, " "));
  lines = lines.slice(0, unmarkedQuote(lines));
  const keep = lines.map((l) => !QUOTED.test(l));
  for (let i = 0; i < lines.length; i++) {
    if (keep[i] || (i && !keep[i - 1])) continue;
    let end = i - 1;
    while (end >= 0 && !lines[end].trim()) end--;
    for (let n = introAt(lines, end); n > 0; n--) keep[end - n + 1] = false;
  }
  for (let i = 0; i < lines.length; i++) {
    if (!keep[i] || !/^-- ?$/.test(lines[i])) continue;
    while (i < lines.length && !QUOTED.test(lines[i])) keep[i++] = false;
  }
  const words = lines.filter((_, i) => keep[i]).map((l) => l.trimEnd()).join("\n").trim();
  return words.replace(/(^|\n)(Sent from my [^\n]{1,40}|Sent from Mail for Windows(?: \d+)?|Get Outlook for \w+[^\n]{0,60}|Envoyé à partir de Outlook pour (?:iOS|Android)<https:\/\/aka\.ms\/\w+>)$/i, "").replace(/\n{3,}/g, "\n\n").trim();
}
