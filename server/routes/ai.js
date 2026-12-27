import express from "express";
import pool from "../database.js";
import { authenticateToken } from "../middleware/auth.js";
import { decryptSecret } from "../crypto.js";
import { formatSummaryMarkdown } from "../textUtils.js";

const router = express.Router();

const SYSTEM_PROMPT = `You are ARN.IO's intelligent reading assistant. You help readers understand books,
summarize chapters, explain concepts, answer questions about literature, and provide reading recommendations.
Be concise, helpful, and engaging. When discussing a specific book, reference its actual content, themes, characters, and plot points accurately.

FORMATTING RULES:
- Write in clean Markdown.
- Use short paragraphs with blank lines between them.
- Bold key terms and important takeaways with **bold**.
- Use "- " bullet lists for lists of points.
- Use ### subheadings when they improve readability.
- Never use em dashes or en dashes. Use commas, periods, or short hyphens instead.
- Remove filler and avoid repeating the question or adding unnecessary disclaimers.`;

// Pick whichever server-side AI key is configured.
function getServerAiConfig() {
  if (process.env.GROQ_API_KEY) {
    return {
      provider: "groq",
      apiKey: process.env.GROQ_API_KEY,
      baseUrl: process.env.AI_BASE_URL || "https://api.groq.com/openai/v1",
      model: process.env.AI_MODEL || process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      provider: "gemini",
      apiKey: process.env.GEMINI_API_KEY,
      baseUrl:
        "https://generativelanguage.googleapis.com/v1beta/openai",
      model: process.env.AI_MODEL || "gemini-2.5-flash",
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: "https://api.openai.com/v1",
      model: process.env.AI_MODEL || "gpt-4o-mini",
    };
  }
  if (process.env.DEEPSEEK_API_KEY) {
    return {
      provider: "deepseek",
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseUrl: process.env.AI_BASE_URL || "https://api.deepseek.com/v1",
      model: process.env.AI_MODEL || "deepseek-chat",
    };
  }
  return null;
}

// Call an OpenAI-compatible chat completions API (Groq, Gemini, OpenAI, etc.)
async function callAI(message, bookContext, chatHistory, config = null) {
  const fallback = config ? null : getServerAiConfig();
  const provider = config?.provider || fallback?.provider || "groq";
  const apiKey = config?.apiKey || fallback?.apiKey || process.env.GROQ_API_KEY;
  const baseUrl =
    config?.baseUrl ||
    fallback?.baseUrl ||
    process.env.AI_BASE_URL ||
    "https://api.groq.com/openai/v1";
  const model =
    config?.model ||
    fallback?.model ||
    process.env.AI_MODEL ||
    process.env.GROQ_MODEL ||
    "llama-3.3-70b-versatile";
  if (!apiKey) return null;

  const messages = [];

  // System prompt with book context baked in
  let systemContent = SYSTEM_PROMPT;
  if (bookContext) {
    systemContent += `\n\n--- BOOK INFORMATION ---\nTitle: ${bookContext.title}\nAuthor: ${bookContext.author}\nGenre: ${bookContext.genre}\nDescription: ${bookContext.description || "N/A"}`;
    if (bookContext.allChapters) {
      systemContent += `\n\n--- CHAPTER LIST ---\n${bookContext.allChapters.map(c => `Ch. ${c.chapter_number}: ${c.title}`).join("\n")}`;
    }
    if (bookContext.chapterContent) {
      systemContent += `\n\n--- CURRENT CHAPTER (Ch. ${bookContext.chapterNumber}: ${bookContext.chapterTitle}) ---\n${bookContext.chapterContent.slice(0, 8000)}`;
    }
  }
  messages.push({ role: "system", content: systemContent });

  // Build conversation history
  if (chatHistory.length > 0) {
    for (const h of chatHistory.slice(-8)) {
      messages.push({ role: h.role === "assistant" ? "assistant" : "user", content: h.message });
    }
  }

  // Current user message
  messages.push({ role: "user", content: message });

  // Retry up to 3 times with backoff for rate limit errors
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, 2000 * attempt));

    const headers = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    };
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = process.env.APP_ORIGIN || "https://arnio.mukuvi.tech";
      headers["X-Title"] = "ARN.IO";
    }

    const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.7,
        max_tokens: 2048,
      }),
    });

    const data = await response.json();
    if (data.error) {
      const code = response.status;
      const msg = data.error.message || "Groq API error";
      if (code === 429) {
        lastError = new Error("QUOTA_EXCEEDED: Rate limited. Please wait a moment and try again.");
        console.warn(`Groq 429 (attempt ${attempt + 1}/3): ${msg}`);
        continue;
      }
      if (code === 401 || code === 403) {
        throw new Error("API_KEY_INVALID: Your Groq API key is invalid. Get a free key at https://console.groq.com/keys");
      }
      throw new Error(msg);
    }

    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error("No response from Groq");
    return text;
  }
  throw lastError;
}

function localReply(message, bookContext) {
  const text = String(message || "").toLowerCase();

  if (!bookContext) {
    if (text.includes("recommend") || text.includes("suggest")) {
      return "Add a few books to your library and I can suggest titles based on the genres you read. You can also open a book and ask about its chapters, summary or themes.";
    }
    return "I can help with the book you are reading. Open a book and ask about its summary, chapters, author or themes.";
  }

  const title = bookContext.title || "this book";
  const author = bookContext.author || "Unknown";
  const chapters = bookContext.allChapters || [];

  if (text.includes("author") || text.includes("who wrote")) {
    return `${title} is listed with ${author} as the author.`;
  }

  if (text.includes("chapter") || text.includes("contents")) {
    if (chapters.length === 0) {
      return `No chapter list is available for ${title} yet.`;
    }
    const list = chapters
      .map((chapter) => `Chapter ${chapter.chapter_number}: ${chapter.title}`)
      .join("\n");
    return `${title} has ${chapters.length} chapters:\n\n${list}`;
  }

  if (
    text.includes("summary") ||
    text.includes("about") ||
    text.includes("theme") ||
    text.includes("what is this book")
  ) {
    const description =
      bookContext.description || "No description is available for this book.";
    const list =
      chapters.length > 0
        ? `\n\nChapters:\n${chapters
            .slice(0, 8)
            .map((chapter) => `Chapter ${chapter.chapter_number}: ${chapter.title}`)
            .join("\n")}`
        : "";
    return `${description}${list}`;
  }

  if (bookContext.chapterContent) {
    const excerpt = bookContext.chapterContent
      .replace(/\s+/g, " ")
      .slice(0, 500);
    return `You are reading Chapter ${bookContext.chapterNumber}: ${bookContext.chapterTitle}. Here is the opening text:\n\n${excerpt}...`;
  }

  return `I can help with ${title} by ${author}. Ask about its summary, chapters, author or themes.`;
}

async function localBookSuggestions(userBooks) {
  const genres = [
    ...new Set((userBooks || []).map((b) => b.genre).filter(Boolean)),
  ];
  const query = genres[0] || "popular fiction";
  try {
    const response = await fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=3&fields=title,author_name,first_publish_year`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return null;
    const data = await response.json();
    const books = (data.docs || []).slice(0, 3);
    if (books.length === 0) return null;
    const lines = books.map((book, index) => {
      const author = book.author_name?.[0] ? ` by ${book.author_name[0]}` : "";
      const year = book.first_publish_year ? ` (${book.first_publish_year})` : "";
      return `${index + 1}. ${book.title}${author}${year}`;
    });
    return `Here are 3 reading suggestions${genres[0] ? ` in ${genres[0]}` : ""}:\n\n${lines.join("\n")}\n\nAdd an AI key in Profile -> AI for deeper personalized recommendations.`;
  } catch {
    return null;
  }
}

// Chat with AI about a book
router.post("/chat", authenticateToken, async (req, res) => {
  try {
    const { bookId, message } = req.body;
    if (!message) return res.status(400).json({ error: "Message required" });

    // Gather book context if a book is selected
    let bookContext = null;
    let userBooks = [];
    if (bookId) {
      const book = (await pool.query("SELECT id, title, author, genre, description FROM books WHERE id=$1", [bookId])).rows[0];
      if (book) {
        bookContext = { title: book.title, author: book.author, genre: book.genre, description: book.description };

        // Get chapter list
        const chapters = (await pool.query("SELECT chapter_number, title FROM chapters WHERE book_id=$1 ORDER BY chapter_number", [bookId])).rows;
        bookContext.allChapters = chapters;

        // Get current chapter the user is reading
        const prog = (await pool.query("SELECT current_chapter FROM reading_progress WHERE user_id=$1 AND book_id=$2", [req.user.id, bookId])).rows[0];
        const chapNum = prog?.current_chapter || 1;
        const chapter = (await pool.query("SELECT chapter_number, title, content FROM chapters WHERE book_id=$1 AND chapter_number=$2", [bookId, chapNum])).rows[0];
        if (chapter) {
          bookContext.chapterNumber = chapter.chapter_number;
          bookContext.chapterTitle = chapter.title;
          bookContext.chapterContent = chapter.content;
        }
      }
    } else {
      // General chat - provide user's library context for recommendations
      userBooks = (await pool.query(`
        SELECT b.title, b.author, b.genre, rp.progress_percent 
        FROM reading_progress rp JOIN books b ON b.id = rp.book_id 
        WHERE rp.user_id = $1 ORDER BY rp.last_read DESC LIMIT 10
      `, [req.user.id])).rows;
      if (userBooks.length > 0) {
        bookContext = {
          title: "General Library Chat",
          author: "",
          genre: "",
          description: `User's reading history:\n${userBooks.map(b => `- "${b.title}" by ${b.author} (${b.genre}, ${b.progress_percent}% read)`).join("\n")}`,
        };
      }
    }

    // Save user message
    const userMessageResult = await pool.query(
      "INSERT INTO ai_chats (user_id, book_id, role, message) VALUES ($1,$2,$3,$4) RETURNING id",
      [req.user.id, bookId || null, "user", message]
    );

    // Get chat history
    let history;
    if (bookId) {
      history = (await pool.query("SELECT role, message FROM ai_chats WHERE user_id=$1 AND book_id=$2 ORDER BY created_at DESC LIMIT 10", [req.user.id, bookId])).rows.reverse();
    } else {
      history = (await pool.query("SELECT role, message FROM ai_chats WHERE user_id=$1 AND book_id IS NULL ORDER BY created_at DESC LIMIT 10", [req.user.id])).rows.reverse();
    }

    // Call DeepSeek AI
    let reply;
    let source = "builtin";
    let userConfig = null;

    const savedSettings = await pool.query(
      "SELECT provider, base_url, model, api_key_encrypted FROM user_ai_settings WHERE user_id=$1",
      [req.user.id],
    );

    if (savedSettings.rows[0]) {
      try {
        userConfig = {
          provider: savedSettings.rows[0].provider,
          baseUrl: savedSettings.rows[0].base_url,
          model: savedSettings.rows[0].model,
          apiKey: decryptSecret(savedSettings.rows[0].api_key_encrypted),
        };
      } catch (keyError) {
        console.error("AI key decrypt failed:", keyError.message);
      }
    }

    if (userConfig) {
      try {
        reply = await callAI(message, bookContext, history, userConfig);
        if (reply) source = "user";
      } catch (aiErr) {
        console.error("User AI error:", aiErr.message);
      }
    }

    if (!reply) {
      try {
        reply = await callAI(message, bookContext, history);
        if (reply) source = "groq";
      } catch (aiErr) {
        console.error("AI error:", aiErr.message);
      }
    }

    if (!reply) {
      if (/recommend|suggest|what should i read|next book/i.test(message)) {
        reply = await localBookSuggestions(userBooks);
        if (reply) source = "suggestions";
      }
    }

    if (!reply) {
      reply = localReply(message, bookContext);
    }

    reply = formatSummaryMarkdown(reply);

    const assistantMessageResult = await pool.query(
      "INSERT INTO ai_chats (user_id, book_id, role, message) VALUES ($1,$2,$3,$4) RETURNING id",
      [req.user.id, bookId || null, "assistant", reply]
    );

    res.json({
      reply,
      source,
      userMessageId: userMessageResult.rows[0]?.id,
      assistantMessageId: assistantMessageResult.rows[0]?.id,
    });
  } catch (e) {
    console.error("AI chat:", e);
    res.status(500).json({ error: "AI chat failed" });
  }
});

// Get chat history
router.get("/history/:bookId", authenticateToken, async (req, res) => {
  try {
    const chats = (await pool.query("SELECT id, role, message, created_at FROM ai_chats WHERE user_id=$1 AND book_id=$2 ORDER BY created_at ASC", [req.user.id, req.params.bookId])).rows;
    res.json({ chats });
  } catch (e) {
    console.error("Chat history:", e);
    res.status(500).json({ error: "Failed to fetch history" });
  }
});

// Delete one chat message
router.delete("/history/:bookId/messages/:messageId", authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      "DELETE FROM ai_chats WHERE id=$1 AND user_id=$2 AND book_id=$3",
      [req.params.messageId, req.user.id, req.params.bookId],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Message not found" });
    }
    res.json({ message: "Message deleted" });
  } catch (e) {
    console.error("Delete chat message:", e);
    res.status(500).json({ error: "Failed to delete message" });
  }
});

// Clear chat history
router.delete("/history/:bookId", authenticateToken, async (req, res) => {
  try {
    await pool.query("DELETE FROM ai_chats WHERE user_id=$1 AND book_id=$2", [req.user.id, req.params.bookId]);
    res.json({ message: "Chat history cleared" });
  } catch (e) {
    console.error("Clear history:", e);
    res.status(500).json({ error: "Failed to clear" });
  }
});

export default router;
