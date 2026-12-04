/**
 * Context-aware HTML/XML whitespace & comment minifier.
 * Preserves whitespace inside <pre>, <code>, <textarea>, <script>, <style>, and CDATA blocks.
 */
const PROTECTED = ["pre", "code", "textarea", "script", "style"];

export function minifyMarkup(src: string): string {
  const tokens: string[] = [];
  let i = 0;
  const n = src.length;

  while (i < n) {
    // CDATA
    if (src.startsWith("<![CDATA[", i)) {
      const end = src.indexOf("]]>", i + 9);
      const stop = end === -1 ? n : end + 3;
      tokens.push(src.slice(i, stop));
      i = stop;
      continue;
    }

    // HTML/XML comment (preserve IE conditional comments <!--[if ... )
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      const stop = end === -1 ? n : end + 3;
      const body = src.slice(i, stop);
      if (body.startsWith("<!--[if")) tokens.push(body);
      i = stop;
      continue;
    }

    // Protected tag block
    if (src[i] === "<") {
      const rest = src.slice(i);
      const openMatch = rest.match(/^<([a-zA-Z0-9:-]+)(?=[\s/>])/);
      if (openMatch) {
        const tag = openMatch[1].toLowerCase();
        if (PROTECTED.includes(tag)) {
          const closeRe = new RegExp(`</${tag}\\s*>`, "i");
          const openEnd = src.indexOf(">", i);
          if (openEnd !== -1) {
            const afterOpen = src.slice(openEnd + 1);
            const closeMatch = closeRe.exec(afterOpen);
            if (closeMatch) {
              const stop = openEnd + 1 + closeMatch.index + closeMatch[0].length;
              tokens.push(src.slice(i, stop));
              i = stop;
              continue;
            }
          }
        }
      }

      const tagEnd = src.indexOf(">", i);
      if (tagEnd !== -1) {
        const rawTag = src.slice(i, tagEnd + 1).replace(/\s+/g, " ").replace(/\s+>/g, ">");
        tokens.push(rawTag);
        i = tagEnd + 1;
        continue;
      }
    }

    // Text node outside protected blocks
    const nextTag = src.indexOf("<", i);
    const stop = nextTag === -1 ? n : nextTag;
    const chunk = src.slice(i, stop);
    const prevWasTag = tokens.length > 0 && tokens[tokens.length - 1].endsWith(">");
    const nextIsTag = stop < n && src[stop] === "<";
    if (prevWasTag && nextIsTag && /^\s+$/.test(chunk)) {
      // Collapse pure inter-tag whitespace
    } else {
      const collapsed = chunk.replace(/\s+/g, " ");
      if (collapsed) tokens.push(collapsed);
    }
    i = stop;
  }

  return tokens.join("").trim();
}
