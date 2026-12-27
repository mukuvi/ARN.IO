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

const GENRE_RULES = [
  {
    genre: "Cybersecurity",
    terms: ["hacking", "hacker", "vulnerability", "exploit", "penetration testing", "malware", "xss", "csrf", "sql injection", "firewall", "authentication", "session attack", "burp suite", "nmap", "web security"],
  },
  {
    genre: "Technology",
    terms: ["software", "programming", "computer", "web application", "http", "server", "database", "algorithm", "javascript", "python", "linux", "api", "cloud", "developer", "engineering"],
  },
  {
    genre: "Science Fiction",
    terms: ["spaceship", "android", "galaxy", "space station", "time travel", "dystopian", "artificial intelligence", "mars", "robot", "alien"],
  },
  {
    genre: "Fantasy",
    terms: ["magic", "dragon", "kingdom", "wizard", "sword", "spell", "elf", "prophecy", "sorcerer"],
  },
  {
    genre: "Mystery",
    terms: ["detective", "murder", "mystery", "investigation", "clue", "suspect", "crime scene", "thriller"],
  },
  {
    genre: "Romance",
    terms: ["romance", "romantic", "love story", "wedding", "heart", "kiss", "lovers"],
  },
  {
    genre: "History",
    terms: ["history", "historical", "war", "century", "empire", "revolution", "ancient", "medieval", "civilization"],
  },
  {
    genre: "Business",
    terms: ["business", "market", "startup", "finance", "management", "marketing", "entrepreneur", "investment", "strategy", "leadership"],
  },
  {
    genre: "Self-Help",
    terms: ["habit", "productivity", "mindset", "motivation", "self-help", "goals", "personal growth", "discipline"],
  },
  {
    genre: "Biography",
    terms: ["biography", "memoir", "autobiography", "life story", "born in"],
  },
  {
    genre: "Philosophy",
    terms: ["philosophy", "ethics", "logic", "metaphysics", "existence", "morality"],
  },
  {
    genre: "Science",
    terms: ["physics", "chemistry", "biology", "genetics", "astronomy", "evolution", "scientific", "molecule", "ecosystem"],
  },
  {
    genre: "Education",
    terms: ["textbook", "student", "learning", "teaching", "education", "lesson", "exam", "curriculum"],
  },
  {
    genre: "Fiction",
    terms: ["novel", "fiction", "protagonist", "narrator", "story", "character"],
  },
];

function cleanTitleFromFilename(filename = "") {
  const base = String(filename)
    .replace(/\.[^.]+$/, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const dashMatch = base.match(
    /^(.+?)\s+[-\u2013]\s+([A-Z][A-Za-z.'’\-]+(?:\s+[A-Z][A-Za-z.'’\-]+){0,3})$/,
  );
  if (dashMatch) {
    return { title: dashMatch[1].trim(), author: dashMatch[2].trim() };
  }

  const byMatch = base.match(
    /^(.+?)\s+by\s+([A-Z][A-Za-z.'’\-]+(?:\s+[A-Z][A-Za-z.'’\-]+){0,3})$/i,
  );
  if (byMatch) {
    return { title: byMatch[1].trim(), author: byMatch[2].trim() };
  }

  return { title: base, author: "" };
}

function cleanAuthorName(name = "") {
  return String(name)
    .replace(/\s+/g, " ")
    .replace(/^by\s+/i, "")
    .replace(/\s*,?\s*(?:technical editor|editor|illustrator|foreword by|introduction by).*$/i, "")
    .replace(/[;,].*$/, "")
    .trim()
    .slice(0, 80);
}

export function detectAuthorHeuristic(text = "") {
  const sample = cleanExtractedText(text).slice(0, 16000);

  const patterns = [
    /\b(?:author|written[ \t]+by)[ \t]*[:-][ \t]*([A-Z][A-Za-z.'’-]+(?:[ \t]+[A-Z][A-Za-z.'’-]+){0,4})/i,
    /(?:^|\n)[ \t]*by[ \t]+([A-Z][A-Za-z.'’-]+(?:[ \t]+[A-Z][A-Za-z.'’-]+){0,4})[ \t]*(?:\n|$)/,
    /©[^\n]{0,80}\bby[ \t]+([A-Z][A-Za-z.'’-]+(?:[ \t]+[A-Z][A-Za-z.'’-]+){0,4})/i,
  ];

  for (const pattern of patterns) {
    const match = sample.match(pattern);
    if (!match) continue;
    const candidate = cleanAuthorName(match[1]);
    if (
      candidate.length >= 3 &&
      candidate.length <= 80 &&
      !/^(unknown|author|editor|publisher|company|press|books?)$/i.test(candidate)
    ) {
      return candidate;
    }
  }

  return "";
}

export function guessGenre(text = "", filename = "") {
  const sample = `${filename} ${String(text).slice(0, 18000)}`.toLowerCase();
  if (!sample.trim()) return "";

  let bestGenre = "";
  let bestScore = 0;

  for (const rule of GENRE_RULES) {
    let score = 0;
    for (const term of rule.terms) {
      if (!sample.includes(term)) continue;
      const matches = sample.split(term).length - 1;
      score += Math.min(matches, 6);
    }
    if (score > bestScore) {
      bestScore = score;
      bestGenre = rule.genre;
    }
  }

  return bestScore >= 2 ? bestGenre : "";
}

export function detectBookMetadata({
  text = "",
  filename = "",
  title = "",
  author = "",
  genre = "",
  pdfInfo = null,
} = {}) {
  const fromFilename = cleanTitleFromFilename(filename);
  const detectedAuthor =
    cleanAuthorName(author) ||
    cleanAuthorName(pdfInfo?.Author || pdfInfo?.author || "") ||
    cleanAuthorName(fromFilename.author) ||
    detectAuthorHeuristic(text);
  const detectedGenre =
    (genre && !/^(general|personal)$/i.test(genre) ? genre : "") ||
    guessGenre(text, [filename, title].filter(Boolean).join(" ")) ||
    "";
  const detectedTitle =
    String(title || "").trim() || fromFilename.title || "Untitled";

  return {
    title: detectedTitle,
    author: detectedAuthor,
    genre: detectedGenre,
  };
}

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

export function cleanExtractedText(input = "") {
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

export function extractTextForSummary(input = "", maxChars = 100000) {
  const cleaned = cleanExtractedText(input);
  if (cleaned.length <= maxChars) return cleaned;

  const headSize = Math.floor(maxChars * 0.65);
  const tailSize = maxChars - headSize;
  return `${cleaned.slice(0, headSize)}\n\n[... middle section omitted ...]\n\n${cleaned.slice(-tailSize)}`;
}

export function formatSummaryMarkdown(input = "") {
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

function isLikelyHeading(line) {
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

export function formatFallbackChapterContent(input = "") {
  const cleaned = cleanExtractedText(input);
  const lines = cleaned.split("\n");
  const blocks = [];
  let paragraph = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push(paragraph.join(" ").replace(/\s+/g, " ").trim());
    paragraph = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const bullet = line.match(/^(?:■|•|▪|◦|‣|·|-|\*)\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      const content = bullet[1].trim();
      const colonIndex = content.indexOf(":");
      if (colonIndex > 0 && colonIndex < 80) {
        const label = content.slice(0, colonIndex).trim();
        const rest = content.slice(colonIndex + 1).trim();
        blocks.push(`- **${label}:** ${rest}`);
      } else {
        blocks.push(`- ${content}`);
      }
      continue;
    }

    if (paragraph.length === 0 && isLikelyHeading(line)) {
      blocks.push(`### ${line}`);
      continue;
    }

    paragraph.push(line);
  }

  flushParagraph();
  return blocks.join("\n\n");
}
