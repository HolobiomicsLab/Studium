// packages/moodle-client/src/html-text.ts
//
// Moodle hands out HTML (a Page's content, a Label's or an Assignment's intro, a section summary).
// Studium passes plain text to the assistant: tags dropped, link text kept and its href dropped (an
// address in course content is data, not something to follow), one line per block, list items as
// "- ". Regular expressions are enough here: the text is read, never rendered or trusted.

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", Eacute: "É", Egrave: "È", Ecirc: "Ê", Euml: "Ë",
  agrave: "à", aacute: "á", acirc: "â", auml: "ä", atilde: "ã", aring: "å", Agrave: "À", Aacute: "Á", Acirc: "Â", Auml: "Ä",
  igrave: "ì", iacute: "í", icirc: "î", iuml: "ï", Icirc: "Î", Iuml: "Ï",
  ograve: "ò", oacute: "ó", ocirc: "ô", ouml: "ö", otilde: "õ", oslash: "ø", Ocirc: "Ô", Ouml: "Ö",
  ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü", Ugrave: "Ù", Ucirc: "Û", Uuml: "Ü",
  ccedil: "ç", Ccedil: "Ç", ntilde: "ñ", Ntilde: "Ñ", yuml: "ÿ", szlig: "ß", aelig: "æ", AElig: "Æ", oelig: "œ", OElig: "Œ",
  hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„",
  laquo: "«", raquo: "»", bull: "•", middot: "·", deg: "°", times: "×", divide: "÷", plusmn: "±", micro: "µ",
  copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", cent: "¢", yen: "¥", sect: "§", para: "¶",
  le: "≤", ge: "≥", ne: "≠", minus: "−", rarr: "→", larr: "←", alpha: "α", beta: "β", gamma: "γ", delta: "δ",
  mu: "μ", pi: "π", sigma: "σ", lambda: "λ", theta: "θ", omega: "ω", shy: "",
};

const BLOCK = "address|article|aside|blockquote|dd|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|main|nav|ol|p|pre|section|table|tbody|thead|tfoot|tr|ul|li";
// A block boundary, written as a control character no HTML text holds: several in a row are one line break.
const SOFT = "\x01";

function codePoint(cp: number): string {
  if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return "\u{fffd}";
  return String.fromCodePoint(cp);
}

/** The HTML entities of a text decoded; nothing else changed. Moodle's format_string escapes an ampersand in a name. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g, (whole, body: string) => {
    if (body[0] === "#") {
      const hex = body[1] === "x" || body[1] === "X";
      return codePoint(parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    return NAMED[body] ?? whole;
  });
}

export function htmlToText(html: string): string {
  let s = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|head|title|noscript|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, `${SOFT}- `)
    .replace(new RegExp(`</?(?:${BLOCK})\\b[^>]*>`, "gi"), SOFT)
    .replace(/<\/(?:td|th)\s*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/<[A-Za-z/!?][^>]*$/, "");
  s = s.replace(new RegExp(`[ ${SOFT}]*${SOFT}[ ${SOFT}]*`, "g"), "\n");
  s = decodeEntities(s).replace(/\xa0/g, " ");
  return s
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
