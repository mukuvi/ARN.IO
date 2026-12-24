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

function handleSessionExpired(message) {
  localStorage.removeItem("arn_token");
  localStorage.removeItem("arn_user");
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

async function request(path, options = {}) {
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

export const register = (name, email, password) =>
  request("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
export const login = (email, password) =>
  request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
export const getMe = () => request("/auth/me");
export const updateProfile = (data) =>
  request("/auth/profile", { method: "PUT", body: JSON.stringify(data) });
export const changePassword = (currentPassword, newPassword) =>
  request("/auth/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
export const deleteAccount = (password) =>
  request("/auth/account", {
    method: "DELETE",
    body: JSON.stringify({ password }),
  });
export const getStats = () => request("/auth/stats");
export const getAiSettings = () => request("/auth/ai-settings");
export const saveAiSettings = (data) =>
  request("/auth/ai-settings", { method: "PUT", body: JSON.stringify(data) });
export const deleteAiSettings = () =>
  request("/auth/ai-settings", { method: "DELETE" });

export const getBooks = () => request("/books");
export const getBook = (id) => request(`/books/${id}`);
export const getChapter = (bookId, chapterNum) =>
  request(`/books/${bookId}/chapters/${chapterNum}`);
export const getFullText = (bookId) => request(`/books/${bookId}/full-text`);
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
export const deleteBook = (bookId) =>
  request(`/books/${bookId}`, { method: "DELETE" });
export const searchBooksOnline = (query) =>
  request(`/books/search-online/${encodeURIComponent(query)}`);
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

export async function uploadDocument({ title, author, genre, content, file }) {
  const token = localStorage.getItem("arn_token");

  if (file) {
    const upload = await createUpload(file);
    if (upload) {
      let put;
      try {
        put = await fetch(upload.uploadUrl, {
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
        throw new ApiError("The file could not be uploaded. Please try again.", put.status);
      }

      return request("/books/upload", {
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
  return data;
}

export const getProgress = () => request("/progress");
export const getStreak = () => request("/progress/streak");
export const updateProgress = (bookId, data) =>
  request(`/progress/${bookId}`, { method: "PUT", body: JSON.stringify(data) });
export const removeFromList = (bookId) =>
  request(`/progress/${bookId}`, { method: "DELETE" });

export const createNote = (bookId, chapterNumber, content, noteType) =>
  request("/notes", {
    method: "POST",
    body: JSON.stringify({ bookId, chapterNumber, content, noteType }),
  });
export const getBookNotes = (bookId) => request(`/notes/book/${bookId}`);
export const deleteNote = (id) => request(`/notes/${id}`, { method: "DELETE" });

export const aiChat = (bookId, message) =>
  request("/ai/chat", { method: "POST", body: JSON.stringify({ bookId, message }) });
export const getAiHistory = (bookId) => request(`/ai/history/${bookId}`);
export const clearAiHistory = (bookId) =>
  request(`/ai/history/${bookId}`, { method: "DELETE" });

export const adminGetStats = () => request("/admin/stats");
export const adminGetUsers = () => request("/admin/users");
export const adminUpdateRole = (userId, role) =>
  request(`/admin/users/${userId}/role`, {
    method: "PUT",
    body: JSON.stringify({ role }),
  });
export const adminDeleteUser = (userId) =>
  request(`/admin/users/${userId}`, { method: "DELETE" });
export const adminBlacklistUser = (userId, blacklisted, reason) =>
  request(`/admin/users/${userId}/blacklist`, {
    method: "PUT",
    body: JSON.stringify({ blacklisted, reason }),
  });
export const adminGetBooks = () => request("/admin/books");
export const adminCreateBook = (data) =>
  request("/admin/books", { method: "POST", body: JSON.stringify(data) });
export const adminUpdateBook = (id, data) =>
  request(`/admin/books/${id}`, { method: "PUT", body: JSON.stringify(data) });
export const adminDeleteBook = (id) =>
  request(`/admin/books/${id}`, { method: "DELETE" });
export const adminAddChapter = (bookId, data) =>
  request(`/admin/books/${bookId}/chapters`, {
    method: "POST",
    body: JSON.stringify(data),
  });
