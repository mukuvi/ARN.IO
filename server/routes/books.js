import express from "express";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { fileURLToPath } from "url";
import pool from "../database.js";
import { authenticateToken } from "../middleware/auth.js";
import multer from "multer";
import mammoth from "mammoth";
import {
  storageConfigured,
  createUploadUrl,
  getObjectStream,
  putObject,
  deleteObject,
} from "../storage.js";
import {
  cleanExtractedText,
  detectBookMetadata,
  extractTextForSummary,
  formatFallbackChapterContent,
  formatSummaryMarkdown,
} from "../textUtils.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.join(__dirname, "..", "uploads");
const IS_SERVERLESS = Boolean(process.env.VERCEL);

if (!IS_SERVERLESS && !fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "doc",
  "txt",
  "md",
  "html",
  "rtf",
  "odt",
]);

function extensionOf(name, fallback = "") {
  const ext = (name || "").split(".").pop()?.toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext) ? ext : fallback;
}

function isR2Key(filePath) {
  return typeof filePath === "string" && filePath.startsWith("uploads/");
}

async function extractTextFromBuffer(buffer, ext, mime = "") {
  if (ext === "pdf" || mime === "application/pdf") {
    const result = await pdfParse(buffer);
    return result.text;
  }

  if (
    ext === "docx" ||
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  if (ext === "doc" || mime === "application/msword") {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return result.value;
    } catch {
      return buffer.toString("utf-8").replace(/[^\x20-\x7E\n\r\t]/g, " ");
    }
  }

  if (ext === "rtf" || mime === "application/rtf") {
    return buffer
      .toString("utf-8")
      .replace(/\{\\[^{}]*\}/g, "")
      .replace(/\\[a-z]+\d*\s?/gi, "")
      .replace(/[{}]/g, "")
      .trim();
  }

  return buffer.toString("utf-8");
}

async function extractInspectPreview(buffer, ext, mime = "") {
  if (ext === "pdf" || mime === "application/pdf") {
    const result = await pdfParse(buffer, { max: 4 });
    return { text: result.text || "", info: result.info || null };
  }

  if (
    ext === "docx" ||
    ext === "doc" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword"
  ) {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return { text: (result.value || "").slice(0, 20000), info: null };
    } catch {
      return { text: buffer.toString("utf-8").slice(0, 20000), info: null };
    }
  }

  if (ext === "rtf" || mime === "application/rtf") {
    const text = buffer
      .toString("utf-8")
      .replace(/\{\\[^{}]*\}/g, "")
      .replace(/\\[a-z]+\d*\s?/gi, "")
      .replace(/[{}]/g, "");
    return { text: text.slice(0, 20000), info: null };
  }

  return { text: buffer.toString("utf-8").slice(0, 20000), info: null };
}

router.post("/upload-url", authenticateToken, async (req, res) => {
  try {
    if (!storageConfigured) {
      return res
        .status(503)
        .json({ error: "Object storage is not configured", storage: "local" });
    }

    const { filename, contentType, size } = req.body || {};
    const ext = extensionOf(filename);
    if (!filename || !ext) {
      return res.status(400).json({
        error: "Unsupported file type. Use PDF, DOCX, DOC, TXT, MD, HTML, RTF or ODT.",
      });
    }
    if (Number(size) > 50 * 1024 * 1024) {
      return res.status(413).json({ error: "File is larger than 50 MB" });
    }

    const key = `uploads/${req.user.id}/${randomUUID()}.${ext}`;
    const uploadUrl = await createUploadUrl(
      key,
      contentType || "application/octet-stream",
    );

    res.json({ uploadUrl, key, expiresIn: 600 });
  } catch (e) {
    console.error("Create upload URL:", e);
    res
      .status(e.status || 500)
      .json({ error: e.message || "Failed to prepare upload" });
  }
});

router.post("/inspect", authenticateToken, async (req, res) => {
  try {
    const { objectKey, originalName, contentType, title } = req.body || {};
    if (
      !objectKey ||
      !isR2Key(objectKey) ||
      !objectKey.startsWith(`uploads/${req.user.id}/`)
    ) {
      return res.status(400).json({ error: "Invalid upload key" });
    }
    if (!storageConfigured) {
      return res.status(503).json({ error: "Object storage is not configured" });
    }

    const object = await getObjectStream(objectKey);
    const chunks = [];
    for await (const chunk of object.Body) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    const filename = originalName || objectKey.split("/").pop() || "";
    const ext = extensionOf(filename, extensionOf(objectKey));
    const mime = contentType || object.ContentType || "";
    const preview = await extractInspectPreview(buffer, ext, mime);
    const metadata = detectBookMetadata({
      text: preview.text,
      filename,
      title,
      pdfInfo: preview.info,
    });

    return res.json({
      title: metadata.title,
      author: metadata.author,
      genre: metadata.genre || "General",
    });
  } catch (e) {
    console.error("Inspect upload:", e);
    return res.status(500).json({ error: "Could not inspect the file" });
  }
});

// Get all books (user's own uploads + admin-uploaded books for everyone)
router.get("/", authenticateToken, async (req, res) => {
  try {
    const books = (
      await pool.query(
        `
      SELECT b.id, b.title, b.author, b.genre, b.cover_url, b.description, 
             b.pages, b.published_year, b.rating, b.uploaded_by,
             (SELECT COUNT(*) FROM chapters c WHERE c.book_id = b.id) as total_chapters
      FROM books b
      WHERE b.uploaded_by = $1
         OR b.uploaded_by IN (SELECT id FROM users WHERE role = 'admin')
      ORDER BY b.title
    `,
        [req.user.id],
      )
    ).rows;
    res.json({ books });
  } catch (e) {
    console.error("Get books:", e);
    res.status(500).json({ error: "Failed to fetch books" });
  }
});

// Get single book (must belong to user or be admin-uploaded)
router.get("/:id", authenticateToken, async (req, res) => {
  try {
    const book = (
      await pool.query(
        "SELECT * FROM books WHERE id=$1 AND (uploaded_by=$2 OR uploaded_by IN (SELECT id FROM users WHERE role='admin'))",
        [req.params.id, req.user.id],
      )
    ).rows[0];
    if (!book) return res.status(404).json({ error: "Book not found" });
    const chapters = (
      await pool.query(
        "SELECT chapter_number,title FROM chapters WHERE book_id=$1 ORDER BY chapter_number",
        [book.id],
      )
    ).rows;
    res.json({ book, chapters });
  } catch (e) {
    console.error("Get book:", e);
    res.status(500).json({ error: "Failed to fetch book" });
  }
});

// Get chapter content
router.get("/:id/chapters/:num", authenticateToken, async (req, res) => {
  try {
    const chapter = (
      await pool.query(
        `SELECT c.* FROM chapters c
         JOIN books b ON b.id = c.book_id
         WHERE c.book_id=$1 AND c.chapter_number=$2
           AND (b.uploaded_by=$3 OR b.uploaded_by IN (SELECT id FROM users WHERE role='admin'))`,
        [req.params.id, req.params.num, req.user.id],
      )
    ).rows[0];
    if (!chapter) return res.status(404).json({ error: "Chapter not found" });
    res.json({ chapter });
  } catch (e) {
    console.error("Get chapter:", e);
    res.status(500).json({ error: "Failed to fetch chapter" });
  }
});

// Get full book text (for "Read Full Book" mode)
router.get("/:id/full-text", authenticateToken, async (req, res) => {
  try {
    const book = (
      await pool.query(
        "SELECT id, title, full_text FROM books WHERE id=$1 AND (uploaded_by=$2 OR uploaded_by IN (SELECT id FROM users WHERE role='admin'))",
        [req.params.id, req.user.id],
      )
    ).rows[0];
    if (!book) return res.status(404).json({ error: "Book not found" });
    if (!book.full_text)
      return res
        .status(404)
        .json({ error: "Full text not available for this book" });
    res.json({ fullText: book.full_text });
  } catch (e) {
    console.error("Get full text:", e);
    res.status(500).json({ error: "Failed to fetch full text" });
  }
});

// Serve original uploaded file (PDF, DOCX, etc.) for in-browser viewing
router.get("/:id/file", authenticateToken, async (req, res) => {
  try {
    const book = (
      await pool.query(
        "SELECT id, file_path FROM books WHERE id=$1 AND (uploaded_by=$2 OR uploaded_by IN (SELECT id FROM users WHERE role='admin'))",
        [req.params.id, req.user.id],
      )
    ).rows[0];
    if (!book || !book.file_path)
      return res.status(404).json({ error: "Original file not available" });

    if (isR2Key(book.file_path)) {
      const object = await getObjectStream(book.file_path);
      res.setHeader(
        "Content-Type",
        object.ContentType || "application/octet-stream",
      );
      res.setHeader("Content-Disposition", "inline");
      if (object.ContentLength) {
        res.setHeader("Content-Length", object.ContentLength);
      }
      object.Body.pipe(res);
      return;
    }

    const filePath = path.join(UPLOADS_DIR, book.file_path);
    if (!fs.existsSync(filePath))
      return res.status(404).json({ error: "File not found on disk" });

    const ext = path.extname(book.file_path).toLowerCase();
    const mimeMap = {
      ".pdf": "application/pdf",
      ".docx":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".doc": "application/msword",
      ".txt": "text/plain",
      ".html": "text/html",
      ".md": "text/markdown",
      ".rtf": "application/rtf",
    };
    const contentType = mimeMap[ext] || "application/octet-stream";

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", "inline");
    fs.createReadStream(filePath).pipe(res);
  } catch (e) {
    console.error("Serve file:", e);
    res.status(500).json({ error: "Failed to serve file" });
  }
});

// Search books (local, user's own and admin-uploaded)
router.get("/search/:query", authenticateToken, async (req, res) => {
  try {
    const q = `%${req.params.query}%`;
    const books = (
      await pool.query(
        `
      SELECT b.id, b.title, b.author, b.genre, b.cover_url, b.description,
             b.pages, b.published_year, b.rating,
             (SELECT COUNT(*) FROM chapters c WHERE c.book_id = b.id) as total_chapters
      FROM books b
      WHERE (b.uploaded_by = $1 OR b.uploaded_by IN (SELECT id FROM users WHERE role = 'admin'))
        AND (b.title ILIKE $2 OR b.author ILIKE $3 OR b.genre ILIKE $4)
      ORDER BY b.title
    `,
        [req.user.id, q, q, q],
      )
    ).rows;
    res.json({ books });
  } catch (e) {
    console.error("Search:", e);
    res.status(500).json({ error: "Search failed" });
  }
});

// Search books online via Google Books API
router.get("/search-online/:query", authenticateToken, async (req, res) => {
  try {
    const rawQuery = (req.params.query || "").trim();
    const query = encodeURIComponent(rawQuery);

    async function searchGoogleBooks() {
      const key = process.env.GOOGLE_BOOKS_API_KEY;
      const keyPart = key ? `&key=${encodeURIComponent(key)}` : "";
      const url = `https://www.googleapis.com/books/v1/volumes?q=${query}&maxResults=12&printType=books${keyPart}`;

      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || data?.error) {
        const status = response.status;
        const message =
          data?.error?.message || response.statusText || "Google Books error";
        const err = new Error(message);
        err.status = status;
        throw err;
      }

      const books = (data.items || []).map((item) => {
        const info = item.volumeInfo || {};
        const title = info.title || "Unknown Title";
        return {
          id: `google_${item.id}`,
          googleId: item.id,
          title,
          author: (info.authors || []).join(", ") || "Unknown Author",
          genre: (info.categories || []).join(", ") || "General",
          cover_url:
            info.imageLinks?.thumbnail?.replace("http:", "https:") ||
            `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(title)}&backgroundColor=f97316,ef4444,8b5cf6,3b82f6,10b981,f59e0b&size=200`,
          description: info.description || "",
          pages: info.pageCount || 0,
          published_year: info.publishedDate ? parseInt(info.publishedDate) : 0,
          rating: info.averageRating || 0,
          previewLink: info.previewLink || null,
          infoLink: info.infoLink || null,
          isOnline: true,
          source: "google",
        };
      });

      return books;
    }

    async function searchOpenLibrary() {
      const url = `https://openlibrary.org/search.json?q=${query}&limit=12&fields=key,title,author_name,first_publish_year,cover_i,subject`;
      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const data = await response.json();
      const books = (data?.docs || []).map((doc) => {
        const title = doc.title || "Unknown Title";
        const author = Array.isArray(doc.author_name)
          ? doc.author_name.slice(0, 2).join(", ")
          : "Unknown Author";
        const genre = Array.isArray(doc.subject)
          ? doc.subject.slice(0, 2).join(", ")
          : "General";
        const cover_url = doc.cover_i
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
          : `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(title)}&backgroundColor=f97316,ef4444,8b5cf6,3b82f6,10b981,f59e0b&size=200`;
        const workKey = typeof doc.key === "string" ? doc.key : null;
        const infoLink = workKey ? `https://openlibrary.org${workKey}` : null;
        return {
          id: `openlibrary_${workKey || encodeURIComponent(title)}`,
          title,
          author: author || "Unknown Author",
          genre: genre || "General",
          cover_url,
          description: "",
          pages: 0,
          published_year: doc.first_publish_year || 0,
          rating: 0,
          previewLink: infoLink,
          infoLink,
          isOnline: true,
          source: "openlibrary",
        };
      });
      return books;
    }

    let books = [];
    try {
      books = await searchGoogleBooks();
    } catch (err) {
      // Google Books unauthenticated requests can be rate-limited (429). Fall back to Open Library.
      console.warn(
        `Google Books search failed (${err.status || "?"}): ${err.message}`,
      );
      books = await searchOpenLibrary();
    }

    res.json({ books });
  } catch (e) {
    console.error("Online search:", e);
    res.status(500).json({ error: "Online search failed" });
  }
});

// ---- Book Cover Finder ----
function fallbackCoverUrl(title) {
  const seed = encodeURIComponent(title || "Untitled");
  return `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}&backgroundColor=f97316,ef4444,8b5cf6,3b82f6,10b981,f59e0b&size=200`;
}

async function findBookCover(title, author) {
  // Try Open Library search for a real cover
  try {
    const q = encodeURIComponent(`${title} ${author || ""}`.trim());
    const res = await fetch(
      `https://openlibrary.org/search.json?q=${q}&limit=1&fields=cover_i`,
      { signal: AbortSignal.timeout(4000) },
    );
    const data = await res.json();
    const coverId = data?.docs?.[0]?.cover_i;
    if (coverId) {
      return `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`;
    }
  } catch {}

  return fallbackCoverUrl(title);
}

// ---- AI Metadata Detection (author + genre) ----
async function detectMetadataWithAI(text, title) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return {};

  const excerpt = cleanExtractedText(text).slice(0, 10000);

  try {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            {
              role: "system",
              content:
                'You identify book metadata. Respond with ONLY valid JSON in this exact shape: {"author":"Author Name or Unknown","genre":"Short genre label such as Fiction, Cybersecurity, History, Business, Science Fiction"}',
            },
            {
              role: "user",
              content: `Identify the author and genre of this book.\n\nTitle: "${title}"\n\n--- BOOK TEXT (first pages) ---\n${excerpt}`,
            },
          ],
          temperature: 0.1,
          max_tokens: 120,
        }),
      },
    );

    const data = await response.json();
    let content = data?.choices?.[0]?.message?.content?.trim() || "";
    content = content
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(content);
    const author =
      parsed?.author && String(parsed.author).toLowerCase() !== "unknown"
        ? String(parsed.author).trim().slice(0, 80)
        : "";
    const genre =
      parsed?.genre &&
      !/^(unknown|general|other)$/i.test(String(parsed.genre).trim())
        ? String(parsed.genre).trim().slice(0, 60)
        : "";
    return { author, genre };
  } catch (e) {
    console.error("AI metadata detection failed:", e.message);
    return {};
  }
}

// ---- AI Author Detection ----
async function detectAuthor(text, title) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  // Use start of text where author info is most likely
  const excerpt = text.slice(0, 5000);

  try {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            {
              role: "system",
              content:
                "You detect book authors. Respond with ONLY the author's name - nothing else. If you cannot determine the author, respond with exactly: Unknown",
            },
            {
              role: "user",
              content: `Who is the author of this book?\n\nTitle: "${title}"\n\n--- BOOK TEXT (first pages) ---\n${excerpt}`,
            },
          ],
          temperature: 0.1,
          max_tokens: 100,
        }),
      },
    );

    const data = await response.json();
    const name = data?.choices?.[0]?.message?.content?.trim();
    if (name && name.toLowerCase() !== "unknown" && name.length < 100) {
      console.log(`AI detected author: "${name}" for "${title}"`);
      return name;
    }
    return null;
  } catch (e) {
    console.error("Author detection failed:", e.message);
    return null;
  }
}

// ---- AI Chapter Summarization ----
async function summarizeIntoChapters(text, title, author) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    // Fallback: simple grouping if no API key
    console.warn("No GROQ_API_KEY - using basic chapter grouping");
    return basicChapterGrouping(text);
  }

  // Truncate text for the AI context window, keeping the beginning and end.
  const truncatedText = extractTextForSummary(text, 100000);
  const wordCount = text.split(/\s+/).length;
  const chapterCount = Math.max(3, Math.min(15, Math.ceil(wordCount / 3000)));

  const prompt = `You are a book analysis assistant. Analyze the following book text and create ${chapterCount} chapter summaries.

Book: "${title}" by ${author || "Unknown"}
Total words: ~${wordCount}

INSTRUCTIONS:
- SKIP any table of contents, index, bibliography, acknowledgments, copyright notices, dedications, cover text, page headers/footers, or other front/back matter. Do NOT summarize or mention those.
- Focus ONLY on the actual substantive content: the core ideas, arguments, narrative sections, and meaningful information.
- Divide that real content into ${chapterCount} logical chapters based on topic flow, themes, or narrative structure.
- For each chapter, provide a clear title and a detailed summary (180-320 words).
- Summaries should capture the important information: key insights, arguments, data, characters, events, concepts, and takeaways.
- Do not add filler, introductions, disclaimers, or repetitive conclusions.
- Make summaries comprehensive enough that a reader gets the essential knowledge from each section.

FORMATTING RULES:
- Write in clean Markdown.
- Use short paragraphs separated by blank lines.
- Bold key terms and important takeaways using **bold**.
- Use bullet lists starting with "- " for key points and lists.
- Use ### Subheadings only when they improve readability.
- Never use em dashes or en dashes. Use commas, periods, or short hyphens instead.
- Keep the formatting consistent and easy to read.

RESPOND IN EXACTLY THIS JSON FORMAT (no extra text):
[
  {"title": "Chapter Title Here", "summary": "Markdown-formatted summary..."},
  {"title": "Another Chapter Title", "summary": "Markdown-formatted summary..."}
]

--- BOOK TEXT ---
${truncatedText}
${text.length > truncatedText.length ? "\n[... text continues beyond this excerpt ...]" : ""}`;

  try {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            {
              role: "system",
              content:
                "You are a precise book analysis assistant. Always respond with valid JSON arrays only. No markdown, no backticks, no extra text.",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
          max_tokens: 4096,
        }),
      },
    );

    const data = await response.json();
    if (data.error) {
      console.error("AI summarization error:", data.error.message);
      return basicChapterGrouping(text);
    }

    let aiText = data?.choices?.[0]?.message?.content?.trim();
    if (!aiText) return basicChapterGrouping(text);

    // Strip markdown code fences if the AI wrapped it
    aiText = aiText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const chapters = JSON.parse(aiText);
    if (!Array.isArray(chapters) || chapters.length === 0)
      return basicChapterGrouping(text);

    return chapters.map((ch, i) => ({
      title: formatSummaryMarkdown(ch.title || `Chapter ${i + 1}`),
      content: formatSummaryMarkdown(
        ch.summary || ch.content || "Summary not available.",
      ),
    }));
  } catch (e) {
    console.error("AI summarization failed:", e.message);
    return basicChapterGrouping(text);
  }
}

// Basic fallback: group text into chapters by word count
function basicChapterGrouping(text) {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim());
  if (paragraphs.length <= 1)
    return [{ title: "Full Text", content: text.trim() }];

  const TARGET_WORDS = 5000;
  const chapters = [];
  let currentContent = "";
  let currentWords = 0;

  for (const para of paragraphs) {
    const paraWords = para.trim().split(/\s+/).length;
    if (currentWords > 0 && currentWords + paraWords > TARGET_WORDS) {
      chapters.push({
        title: `Chapter ${chapters.length + 1}`,
        content: formatFallbackChapterContent(currentContent),
      });
      currentContent = para;
      currentWords = paraWords;
    } else {
      currentContent += (currentContent ? "\n\n" : "") + para;
      currentWords += paraWords;
    }
  }
  if (currentContent.trim()) {
    chapters.push({
      title: `Chapter ${chapters.length + 1}`,
      content: formatFallbackChapterContent(currentContent),
    });
  }
  return chapters.length > 0
    ? chapters
    : [
        {
          title: "Full Text",
          content: formatFallbackChapterContent(text),
        },
      ];
}

router.post(
  "/upload",
  authenticateToken,
  upload.single("file"),
  async (req, res) => {
    try {
      let {
        title,
        author,
        genre,
        content,
        objectKey,
        originalName,
        contentType,
      } = req.body || {};
      const file = req.file;
      let buffer = file?.buffer || null;
      let storedKey = null;

      if (objectKey) {
        if (
          !isR2Key(objectKey) ||
          !objectKey.startsWith(`uploads/${req.user.id}/`)
        ) {
          return res.status(403).json({ error: "Invalid upload key" });
        }
        if (!storageConfigured) {
          return res
            .status(503)
            .json({ error: "Object storage is not configured" });
        }

        const object = await getObjectStream(objectKey);
        const chunks = [];
        for await (const chunk of object.Body) chunks.push(chunk);
        buffer = Buffer.concat(chunks);
        storedKey = objectKey;
        if (!originalName) originalName = objectKey.split("/").pop();
        if (!contentType && object.ContentType) {
          contentType = object.ContentType;
        }
      }

      if (!originalName && file) originalName = file.originalname;

      if (buffer) {
        const ext = extensionOf(originalName, extensionOf(objectKey));
        content = await extractTextFromBuffer(
          buffer,
          ext,
          contentType || file?.mimetype || "",
        );
      }

      if (!title && originalName) {
        title = originalName.replace(/\.[^.]+$/, "");
      }

      if (!title || !content || !String(content).trim()) {
        return res
          .status(400)
          .json({ error: "Title and content are required" });
      }

      if (IS_SERVERLESS && !storageConfigured) {
        return res
          .status(503)
          .json({ error: "Object storage is not configured" });
      }

      if (/<[^>]+>/.test(content)) {
        content = content
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<\/p>/gi, "\n\n")
          .replace(/<[^>]+>/g, "")
          .trim();
      }

      content = cleanExtractedText(content);

      const metadata = detectBookMetadata({
        text: content.slice(0, 20000),
        filename: originalName || "",
        title,
        author,
        genre,
      });
      title = metadata.title || title;
      author = metadata.author || "";
      genre = metadata.genre || "";

      const wordCount = content.split(/\s+/).length;
      const estimatedPages = Math.max(1, Math.round(wordCount / 250));

      // Use an instant placeholder cover. The background enhancement updates it
      // with a real cover if one is available.
      const coverUrl = fallbackCoverUrl(title);

      const result = await pool.query(
        "INSERT INTO books (title, author, genre, cover_url, description, pages, published_year, rating, uploaded_by, full_text) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
        [
          title,
          author || "Unknown",
          genre || "General",
          coverUrl,
          `~${estimatedPages} pages, ~${wordCount} words`,
          estimatedPages,
          new Date().getFullYear(),
          0,
          req.user.id,
          content,
        ],
      );

      const bookId = result.rows[0].id;

      if (buffer) {
        const ext = extensionOf(originalName, extensionOf(objectKey));
        if (!storedKey && storageConfigured) {
          storedKey = `uploads/${req.user.id}/${randomUUID()}.${ext}`;
          await putObject(
            storedKey,
            buffer,
            contentType || file?.mimetype || "application/octet-stream",
          );
        }
        if (!storedKey) {
          const fileName = `${bookId}.${ext}`;
          fs.writeFileSync(path.join(UPLOADS_DIR, fileName), buffer);
          storedKey = fileName;
        }
        await pool.query("UPDATE books SET file_path=$1 WHERE id=$2", [
          storedKey,
          bookId,
        ]);
      }

      // Return immediately with fast local chapters. AI summaries and cover
      // metadata are generated in the background by /:id/enhance.
      const chapters = basicChapterGrouping(content);

      await Promise.all(
        chapters.map((chapter, index) =>
          pool.query(
            "INSERT INTO chapters (book_id, chapter_number, title, content) VALUES ($1,$2,$3,$4)",
            [bookId, index + 1, chapter.title, chapter.content],
          ),
        ),
      );

      await pool.query(
        "INSERT INTO reading_progress (user_id, book_id, current_chapter, progress_percent, streak_days) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        [req.user.id, bookId, 1, 0, 0],
      );

      res.status(201).json({
        message: "Document uploaded",
        bookId,
        chaptersCreated: chapters.length,
        title,
        author: author || "Unknown",
        genre: genre || "General",
        coverUrl,
        processing: true,
      });
    } catch (e) {
      console.error("Upload document:", e);
      res.status(500).json({ error: "Upload failed" });
    }
  },
);

// Background enhancement: AI metadata, real cover and AI chapter summaries.
router.post("/:id/enhance", authenticateToken, async (req, res) => {
  try {
    const book = (
      await pool.query(
        "SELECT * FROM books WHERE id=$1 AND uploaded_by=$2",
        [req.params.id, req.user.id],
      )
    ).rows[0];
    if (!book) return res.status(404).json({ error: "Book not found" });

    const content = book.full_text || "";
    const local = detectBookMetadata({
      text: content.slice(0, 20000),
      filename: book.file_path || "",
      title: book.title,
      author: book.author,
      genre: book.genre,
    });

    let author =
      book.author && book.author !== "Unknown"
        ? book.author
        : local.author || "";
    let genre =
      book.genre && !/^(general|personal|unknown)$/i.test(book.genre)
        ? book.genre
        : local.genre || "";

    const needsAiMetadata = !author || !genre;
    const [aiMeta, cover] = await Promise.all([
      needsAiMetadata
        ? detectMetadataWithAI(content, book.title)
        : Promise.resolve({}),
      findBookCover(book.title, author || local.author || ""),
    ]);

    if (aiMeta.author && (!author || author === "Unknown")) {
      author = aiMeta.author;
    }
    if (aiMeta.genre && (!genre || genre === "General")) {
      genre = aiMeta.genre;
    }

    const finalAuthor = author || "Unknown";
    const finalGenre = genre || "General";
    const finalCover = cover || book.cover_url || fallbackCoverUrl(book.title);

    const chapters = await summarizeIntoChapters(
      content,
      book.title,
      finalAuthor,
    );

    await pool.query(
      "UPDATE books SET author=$1, genre=$2, cover_url=$3 WHERE id=$4",
      [finalAuthor, finalGenre, finalCover, book.id],
    );
    await pool.query("DELETE FROM chapters WHERE book_id=$1", [book.id]);
    await Promise.all(
      chapters.map((chapter, index) =>
        pool.query(
          "INSERT INTO chapters (book_id, chapter_number, title, content) VALUES ($1,$2,$3,$4)",
          [book.id, index + 1, chapter.title, chapter.content],
        ),
      ),
    );

    res.json({
      message: "Book enhanced",
      author: finalAuthor,
      genre: finalGenre,
      coverUrl: finalCover,
      chaptersCreated: chapters.length,
    });
  } catch (e) {
    console.error("Enhance book:", e);
    res.status(500).json({ error: "Could not finish processing the book" });
  }
});

// User deletes their own uploaded book
router.delete("/:id", authenticateToken, async (req, res) => {
  try {
    const book = (
      await pool.query(
        "SELECT id, file_path, uploaded_by FROM books WHERE id=$1",
        [req.params.id],
      )
    ).rows[0];
    if (!book) return res.status(404).json({ error: "Book not found" });
    if (Number(book.uploaded_by) !== Number(req.user.id))
      return res
        .status(403)
        .json({ error: "You can only delete your own books" });

    if (book.file_path) {
      try {
        if (isR2Key(book.file_path)) {
          await deleteObject(book.file_path);
        } else {
          fs.unlinkSync(path.join(UPLOADS_DIR, book.file_path));
        }
      } catch (storageError) {
        console.warn("Could not remove book file:", storageError?.message || storageError);
      }
    }

    // Delete related data, then the book itself.
    await Promise.all([
      pool.query("DELETE FROM ai_chats WHERE book_id=$1", [req.params.id]),
      pool.query("DELETE FROM notes WHERE book_id=$1", [req.params.id]),
      pool.query("DELETE FROM reading_sessions WHERE book_id=$1", [
        req.params.id,
      ]),
      pool.query("DELETE FROM reading_progress WHERE book_id=$1", [
        req.params.id,
      ]),
      pool.query("DELETE FROM chapters WHERE book_id=$1", [req.params.id]),
    ]);
    await pool.query("DELETE FROM books WHERE id=$1", [req.params.id]);

    res.json({ message: "Book deleted" });
  } catch (e) {
    console.error("Delete book:", e);
    res.status(500).json({ error: "Failed to delete book" });
  }
});

export default router;
