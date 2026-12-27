const API = (import.meta.env.VITE_API_URL || "http://localhost:3001/api").replace(/\/+$/, "");

const CONNECTION_ERROR =
  "Unable to connect to ARN.IO. Check your connection and try again.";
const SERVER_ERROR =
  "ARN.IO is having trouble right now. Please try again in a moment.";

const SESSION_ERROR_CODES = new Set([
  "TOKEN_EXPIRED",
  "TOKEN_INVALID",
  "TOKEN_MISSING",
  "ACCOUNT_MISSING",
  "ACCOUNT_SUSPENDED",
]);

let redirectingToLogin = false;

export class ApiError extends Error {
  constructor(message, status = 0, code = "") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const CACHE_PREFIX = "arn_api_cache_v1:";
const DEFAULT_CACHE_TTL = 5 * 60 * 1000;
const memoryCache = new Map();

function getStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readCacheEntry(path) {
  if (memoryCache.has(path)) return memoryCache.get(path);
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(CACHE_PREFIX + path);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry.ts !== "number" || !("data" in entry)) {
      return null;
    }
    memoryCache.set(path, entry);
    return entry;
  } catch {
    return null;
  }
}

function writeCacheEntry(path, data) {
  const entry = { data, ts: Date.now() };
  memoryCache.set(path, entry);
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(CACHE_PREFIX + path, JSON.stringify(entry));
  } catch {
    // Storage can be full or unavailable; the in-memory cache still works.
  }
}

export function getCached(path) {
  const entry = readCacheEntry(path);
  return entry ? entry.data : undefined;
}

export function clearApiCache() {
  memoryCache.clear();
  const storage = getStorage();
  if (!storage) return;
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => storage.removeItem(key));
  } catch {
    // Ignore storage access errors.
  }
}

function matchesPrefix(path, prefixes) {
  return prefixes.some(
    (prefix) =>
      path === prefix ||
      path.startsWith(`${prefix}/`) ||
      path.startsWith(`${prefix}?`),
  );
}

function invalidateCache(prefixes) {
  const matches = (path) => matchesPrefix(path, prefixes);

  for (const key of Array.from(memoryCache.keys())) {
    if (matches(key)) memoryCache.delete(key);
  }

  const storage = getStorage();
  if (!storage) return;
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key?.startsWith(CACHE_PREFIX)) continue;
      const path = key.slice(CACHE_PREFIX.length);
      if (matches(path)) keys.push(key);
    }
    keys.forEach((key) => storage.removeItem(key));
  } catch {
    // Ignore storage access errors.
  }
}

function markCacheStale(prefixes) {
  const matches = (path) => matchesPrefix(path, prefixes);

  for (const [key, entry] of memoryCache.entries()) {
    if (matches(key)) memoryCache.set(key, { ...entry, ts: 0 });
  }

  const storage = getStorage();
  if (!storage) return;
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key?.startsWith(CACHE_PREFIX)) continue;
      const path = key.slice(CACHE_PREFIX.length);
      if (!matches(path)) continue;
      const raw = storage.getItem(key);
      if (!raw) continue;
      const entry = JSON.parse(raw);
      storage.setItem(key, JSON.stringify({ ...entry, ts: 0 }));
    }
  } catch {
    // Ignore storage access errors.
  }
}

function handleSessionExpired(message) {
  localStorage.removeItem("arn_token");
  localStorage.removeItem("arn_user");
  clearApiCache();
  if (typeof window === "undefined") return;
  if (message) {
    sessionStorage.setItem("arn_login_notice", message);
  }
  if (redirectingToLogin) return;
  if (window.location.pathname === "/login") return;
  redirectingToLogin = true;
  window.location.assign("/login?expired=1");
}

function isSessionError(status, data) {
  if (data?.code && SESSION_ERROR_CODES.has(data.code)) return true;
  if (status !== 401 && status !== 403) return false;
  const message = String(data?.error || "");
  return /invalid or expired token|access token required|account no longer exists/i.test(
    message,
  );
}

function headers() {
  const h = { "Content-Type": "application/json" };
  const token = localStorage.getItem("arn_token");
  if (token) h["Authorization"] = `Bearer ${token}`;
  return h;
}

async function parseBody(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function throwIfNotOk(res, data, fallbackMessage) {
  if (res.ok) return;
  if (isSessionError(res.status, data)) {
    const message =
      data?.code === "ACCOUNT_SUSPENDED" ? data.error : undefined;
    handleSessionExpired(message);
    throw new ApiError(
      data?.error || "Your session expired. Please sign in again.",
      res.status,
      data?.code || "TOKEN_INVALID",
    );
  }
  if (res.status >= 500) {
    throw new ApiError(SERVER_ERROR, res.status, data?.code);
  }
  throw new ApiError(
    data?.error || fallbackMessage || "Something went wrong. Please try again.",
    res.status,
    data?.code,
  );
}

async function fetchAndParse(path, options = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, { ...options, headers: headers() });
  } catch {
    throw new ApiError(CONNECTION_ERROR);
  }

  const data = await parseBody(res);
  throwIfNotOk(res, data, "Something went wrong. Please try again.");
  return data;
}

function revalidateCache(path, options) {
  fetchAndParse(path, options)
    .then((data) => writeCacheEntry(path, data))
    .catch(() => {
      // Keep showing cached data if a background refresh fails.
    });
}

async function request(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const {
    cache = true,
    cacheTtl = DEFAULT_CACHE_TTL,
    ...fetchOptions
  } = options;
  const shouldCache = method === "GET" && cache !== false;

  if (shouldCache) {
    const entry = readCacheEntry(path);
    if (entry) {
      if (Date.now() - entry.ts > cacheTtl) {
        revalidateCache(path, fetchOptions);
      }
      return entry.data;
    }
  }

  const data = await fetchAndParse(path, fetchOptions);
  if (shouldCache) writeCacheEntry(path, data);
  return data;
}

export async function register(name, email, password) {
  const data = await request("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
  clearApiCache();
  return data;
}
export async function login(email, password) {
  const data = await request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  clearApiCache();
  return data;
}
export const getMe = () => request("/auth/me");
export async function updateProfile(data) {
  const res = await request("/auth/profile", {
    method: "PUT",
    body: JSON.stringify(data),
  });
  invalidateCache(["/auth/me", "/auth/stats"]);
  return res;
}
export const changePassword = (currentPassword, newPassword) =>
  request("/auth/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
export async function deleteAccount(password) {
  const res = await request("/auth/account", {
    method: "DELETE",
    body: JSON.stringify({ password }),
  });
  clearApiCache();
  return res;
}
export const getStats = () => request("/auth/stats");
export const getAiSettings = () => request("/auth/ai-settings");
export async function saveAiSettings(data) {
  const res = await request("/auth/ai-settings", {
    method: "PUT",
    body: JSON.stringify(data),
  });
  invalidateCache(["/auth/ai-settings"]);
  return res;
}
export async function deleteAiSettings() {
  const res = await request("/auth/ai-settings", { method: "DELETE" });
  invalidateCache(["/auth/ai-settings"]);
  return res;
}

export const getBooks = () => request("/books");
export const getBook = (id) => request(`/books/${id}`);
export const getChapter = (bookId, chapterNum) =>
  request(`/books/${bookId}/chapters/${chapterNum}`);
export const getFullText = (bookId) =>
  request(`/books/${bookId}/full-text`, { cache: false });
export async function getBookFile(bookId) {
  const token = localStorage.getItem("arn_token");
  let res;
  try {
    res = await fetch(`${API}/books/${bookId}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new ApiError(
      "The book file could not be loaded. Check your connection and try again.",
    );
  }
  if (!res.ok) {
    const data = await parseBody(res);
    throwIfNotOk(
      res,
      data,
      "The book file is not available right now.",
    );
  }
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), type: blob.type };
}
export const searchBooks = (query) =>
  request(`/books/search/${encodeURIComponent(query)}`);
export async function deleteBook(bookId) {
  const res = await request(`/books/${bookId}`, { method: "DELETE" });
  invalidateCache(["/books", "/progress", "/auth/stats"]);
  return res;
}
export const searchBooksOnline = (query) =>
  request(`/books/search-online/${encodeURIComponent(query)}`, {
    cache: false,
  });
async function createUpload(file) {
  let res;
  try {
    res = await fetch(`${API}/books/upload-url`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type,
        size: file.size,
      }),
    });
  } catch {
    throw new ApiError(CONNECTION_ERROR);
  }
  const data = await parseBody(res);
  if (res.status === 503) return null;
  throwIfNotOk(res, data, "The upload could not be started. Try again.");
  return data;
}

async function putFileToStorage(uploadUrl, file) {
  let put;
  try {
    put = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });
  } catch {
    throw new ApiError(
      "The file could not be uploaded. Check your connection and try again.",
    );
  }
  if (!put.ok) {
    throw new ApiError(
      "The file could not be uploaded. Please try again.",
      put.status,
    );
  }
}

export async function prepareUpload(file) {
  const upload = await createUpload(file);
  if (!upload) return null;
  await putFileToStorage(upload.uploadUrl, file);
  return {
    key: upload.key,
    originalName: file.name,
    contentType: file.type,
    size: file.size,
  };
}

export async function inspectBook({
  objectKey,
  originalName,
  contentType,
  size,
  title,
}) {
  return request("/books/inspect", {
    method: "POST",
    cache: false,
    body: JSON.stringify({
      objectKey,
      originalName,
      contentType,
      size,
      title,
    }),
  });
}

export async function enhanceBook(bookId) {
  const res = await request(`/books/${bookId}/enhance`, {
    method: "POST",
    cache: false,
    keepalive: true,
  });
  invalidateCache(["/books", "/progress"]);
  markCacheStale(["/auth/stats"]);
  return res;
}

export async function uploadDocument({
  title,
  author,
  genre,
  content,
  file,
  objectKey,
  originalName,
  contentType,
  size,
}) {
  const token = localStorage.getItem("arn_token");

  if (objectKey) {
    const result = await request("/books/upload", {
      method: "POST",
      body: JSON.stringify({
        title,
        author,
        genre,
        content: content && !content.startsWith("[") ? content : undefined,
        objectKey,
        originalName,
        contentType,
        size,
      }),
    });
    invalidateCache(["/books", "/progress", "/auth/stats"]);
    return result;
  }

  if (file) {
    const upload = await createUpload(file);
    if (upload) {
      await putFileToStorage(upload.uploadUrl, file);

      const result = await request("/books/upload", {
        method: "POST",
        body: JSON.stringify({
          title,
          author,
          genre,
          content: content && !content.startsWith("[") ? content : undefined,
          objectKey: upload.key,
          originalName: file.name,
          contentType: file.type,
          size: file.size,
        }),
      });
      invalidateCache(["/books", "/progress", "/auth/stats"]);
      return result;
    }
  }

  const h = {};
  if (token) h["Authorization"] = `Bearer ${token}`;

  let body;
  if (file) {
    body = new FormData();
    body.append("file", file);
    if (title) body.append("title", title);
    if (author) body.append("author", author);
    if (genre) body.append("genre", genre);
    if (content) body.append("content", content);
  } else {
    h["Content-Type"] = "application/json";
    body = JSON.stringify({ title, author, genre, content });
  }

  let res;
  try {
    res = await fetch(`${API}/books/upload`, { method: "POST", headers: h, body });
  } catch {
    throw new ApiError(CONNECTION_ERROR);
  }
  const data = await parseBody(res);
  throwIfNotOk(
    res,
    data,
    "The document could not be uploaded. Please try again.",
  );
  invalidateCache(["/books", "/progress", "/auth/stats"]);
  return data;
}

export const getProgress = () => request("/progress");
export const getStreak = () => request("/progress/streak");
export async function updateProgress(bookId, data) {
  const res = await request(`/progress/${bookId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });

  const cached = getCached("/progress");
  if (cached && res.progress) {
    const rest = (cached.progress || []).filter(
      (item) => Number(item.book_id) !== Number(bookId),
    );
    writeCacheEntry("/progress", {
      ...cached,
      progress: [res.progress, ...rest],
      streak: res.streak || cached.streak,
    });
  }
  markCacheStale(["/auth/stats"]);
  return res;
}
export async function removeFromList(bookId) {
  const res = await request(`/progress/${bookId}`, { method: "DELETE" });
  const cached = getCached("/progress");
  if (cached) {
    writeCacheEntry("/progress", {
      ...cached,
      progress: (cached.progress || []).filter(
        (item) => Number(item.book_id) !== Number(bookId),
      ),
    });
  }
  markCacheStale(["/auth/stats"]);
  return res;
}

export async function createNote(bookId, chapterNumber, content, noteType) {
  const res = await request("/notes", {
    method: "POST",
    body: JSON.stringify({ bookId, chapterNumber, content, noteType }),
  });
  if (res.note) {
    const notesPath = `/notes/book/${bookId}`;
    const cached = getCached(notesPath);
    if (cached) {
      writeCacheEntry(notesPath, {
        ...cached,
        notes: [res.note, ...(cached.notes || [])],
      });
    }
  }
  markCacheStale(["/auth/stats"]);
  return res;
}
export const getBookNotes = (bookId) => request(`/notes/book/${bookId}`);
export async function deleteNote(id) {
  const res = await request(`/notes/${id}`, { method: "DELETE" });
  invalidateCache(["/notes"]);
  markCacheStale(["/auth/stats"]);
  return res;
}

export async function aiChat(bookId, message) {
  const res = await request("/ai/chat", {
    method: "POST",
    body: JSON.stringify({ bookId, message }),
  });
  if (bookId) {
    const historyPath = `/ai/history/${bookId}`;
    const cached = getCached(historyPath);
    if (cached) {
      writeCacheEntry(historyPath, {
        ...cached,
        chats: [
          ...(cached.chats || []),
          {
            id: res.userMessageId,
            role: "user",
            message,
            created_at: new Date().toISOString(),
          },
          {
            id: res.assistantMessageId,
            role: "assistant",
            message: res.reply,
            created_at: new Date().toISOString(),
          },
        ],
      });
    }
  }
  markCacheStale(["/auth/stats"]);
  return res;
}
export const getAiHistory = (bookId) => request(`/ai/history/${bookId}`);
export async function deleteAiMessage(bookId, messageId) {
  const res = await request(`/ai/history/${bookId}/messages/${messageId}`, {
    method: "DELETE",
  });
  const historyPath = `/ai/history/${bookId}`;
  const cached = getCached(historyPath);
  if (cached) {
    writeCacheEntry(historyPath, {
      ...cached,
      chats: (cached.chats || []).filter(
        (item) => String(item.id) !== String(messageId),
      ),
    });
  }
  markCacheStale(["/auth/stats"]);
  return res;
}
export async function clearAiHistory(bookId) {
  const res = await request(`/ai/history/${bookId}`, { method: "DELETE" });
  writeCacheEntry(`/ai/history/${bookId}`, { chats: [] });
  markCacheStale(["/auth/stats"]);
  return res;
}

export const adminGetStats = () => request("/admin/stats");
export const adminGetUsers = () => request("/admin/users");
export async function adminUpdateRole(userId, role) {
  const res = await request(`/admin/users/${userId}/role`, {
    method: "PUT",
    body: JSON.stringify({ role }),
  });
  invalidateCache(["/admin"]);
  return res;
}
export async function adminDeleteUser(userId) {
  const res = await request(`/admin/users/${userId}`, { method: "DELETE" });
  invalidateCache(["/admin"]);
  return res;
}
export async function adminBlacklistUser(userId, blacklisted, reason) {
  const res = await request(`/admin/users/${userId}/blacklist`, {
    method: "PUT",
    body: JSON.stringify({ blacklisted, reason }),
  });
  invalidateCache(["/admin"]);
  return res;
}
export const adminGetBooks = () => request("/admin/books");
export async function adminCreateBook(data) {
  const res = await request("/admin/books", {
    method: "POST",
    body: JSON.stringify(data),
  });
  invalidateCache(["/admin", "/books", "/progress", "/auth/stats"]);
  return res;
}
export async function adminUpdateBook(id, data) {
  const res = await request(`/admin/books/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  invalidateCache(["/admin", "/books", "/progress", "/auth/stats"]);
  return res;
}
export async function adminDeleteBook(id) {
  const res = await request(`/admin/books/${id}`, { method: "DELETE" });
  invalidateCache(["/admin", "/books", "/progress", "/auth/stats"]);
  return res;
}
export async function adminAddChapter(bookId, data) {
  const res = await request(`/admin/books/${bookId}/chapters`, {
    method: "POST",
    body: JSON.stringify(data),
  });
  invalidateCache(["/admin", "/books", "/progress", "/auth/stats"]);
  return res;
}
