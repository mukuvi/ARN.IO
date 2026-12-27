const LIGATURES = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};

const SMALL_TITLE_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "from",
  "in",
  "into",
  "nor",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

export function removeLongDashes(value = "") {
  return String(value)
    .replace(/\s*[\u2014\u2013]\s*/g, ", ")
    .replace(/,\s*([,.;:!?])/g, "$1")
    .replace(/^\s*,\s*/gm, "")
    .replace(/[ \t]{2,}/g, " ");
}

function stripRepeatedLines(text) {
  const lines = text.split("\n");
  const counts = new Map();

  for (const raw of lines) {
    const line = raw.trim();
    if (line.length < 6 || line.length > 120) continue;
    if (/^(?:[-*•■▪◦‣·]|\d+[.)])\s+/.test(line)) continue;
    counts.set(line, (counts.get(line) || 0) + 1);
  }

  const repeated = new Set(
    [...counts.entries()]
      .filter(([, count]) => count >= 4)
      .map(([line]) => line),
  );

  if (repeated.size === 0) return text;
  return lines.filter((raw) => !repeated.has(raw.trim())).join("\n");
}

export function cleanBookText(input = "") {
  let text = String(input)
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00AD/g, "")
    .replace(/[\uFB00-\uFB06]/g, (char) => LIGATURES[char] || char)
    .replace(/Ĵ/g, "tt")
    .replace(/\u00A0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n");

  text = text
    .replace(/\bI\s+[’'](?=(?:m|d|ll|ve|s)\b)/g, "I’")
    .replace(/\bI\s+t’s\b/g, "It’s")
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .replace(/^\s*\d{1,4}\s*$/gm, "");

  text = stripRepeatedLines(text);
  text = removeLongDashes(text);

  return text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cleanSummaryMarkdown(input = "") {
  const text = String(input)
    .replace(/\r\n?/g, "\n")
    .replace(/[\uFB00-\uFB06]/g, (char) => LIGATURES[char] || char)
    .replace(/Ĵ/g, "tt")
    .replace(/\u00AD/g, "")
    .replace(/\u00A0/g, " ");

  return removeLongDashes(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function looksLikeMarkdown(input = "") {
  const text = String(input);
  return (
    /(^|\n)#{1,6}\s+\S/.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /(^|\n)\s*[-*]\s+\S/.test(text) ||
    /(^|\n)\s*\d+\.\s+\S/.test(text) ||
    /(^|\n)>\s+\S/.test(text)
  );
}

export function isLikelyHeading(line) {
  const words = line.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 12 || line.length > 90) {
    return false;
  }
  if (/[.!?;:,]$/.test(line)) return false;
  if (/^(?:https?:|www\.)/i.test(line)) return false;

  const letters = line.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3) return false;

  if (/^[A-Z0-9"'(]/.test(line) && line === line.toUpperCase()) {
    return true;
  }

  const significant = words.filter(
    (word) => !SMALL_TITLE_WORDS.has(word.toLowerCase()),
  );
  if (significant.length === 0) return false;

  const capitalized = significant.filter((word) =>
    /^[A-Z0-9][A-Za-z0-9'’.-]*$/.test(word),
  );
  return capitalized.length / significant.length >= 0.7;
}

export function parseBookTextBlocks(input = "") {
  const cleaned = cleanBookText(input);
  const lines = cleaned.split("\n");
  const blocks = [];
  let paragraph = [];
  let list = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
    if (text) blocks.push({ type: "paragraph", text });
    paragraph = [];
  };

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push({ type: "list", items: list });
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trim();

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const bullet = line.match(/^(?:■|•|▪|◦|‣|·|-|\*)\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      const content = bullet[1].trim();
      const colonIndex = content.indexOf(":");
      if (colonIndex > 0 && colonIndex < 80) {
        list.push({
          label: content.slice(0, colonIndex).trim(),
          text: content.slice(colonIndex + 1).trim(),
        });
      } else {
        list.push({ label: "", text: content });
      }
      continue;
    }

    if (paragraph.length === 0 && list.length === 0 && isLikelyHeading(line)) {
      blocks.push({ type: "heading", text: line });
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}
