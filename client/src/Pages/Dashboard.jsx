import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import Header from "../Components/Header";
import {
  DashboardSkeleton,
  ChapterSkeleton,
  ChatSkeleton,
  Skeleton,
} from "../Components/Skeleton";
import FormattedBookText from "../Components/FormattedBookText";
import {
  cleanSummaryMarkdown,
  detectBookMetadata,
  looksLikeMarkdown,
} from "../lib/formatContent";
import * as api from "../api";

const EMPTY_UPLOAD = {
  title: "",
  author: "",
  genre: "",
  content: "",
  file: null,
  objectKey: null,
  originalName: "",
  contentType: "",
  size: 0,
  fileStatus: "",
};

export default function Dashboard() {
  const navigate = useNavigate();
  const cachedMe = api.getCached("/auth/me");
  const cachedBooks = api.getCached("/books");
  const cachedProgress = api.getCached("/progress");
  const cachedStats = api.getCached("/auth/stats");

  const [user, setUser] = useState(() => cachedMe?.user || null);
  const [books, setBooks] = useState(() => cachedBooks?.books || []);
  const [progress, setProgress] = useState(
    () => cachedProgress?.progress || [],
  );
  const [stats, setStats] = useState(() => cachedStats?.stats || null);
  const [selectedBook, setSelectedBook] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [currentChapter, setCurrentChapter] = useState(null);
  const [tab, setTab] = useState("library");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(
    () => !(localStorage.getItem("arn_token") && cachedMe && cachedBooks),
  );
  const [chapterLoading, setChapterLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatClearing, setChatClearing] = useState(false);
  const chatEndRef = useRef(null);

  const [notes, setNotes] = useState([]);
  const [noteInput, setNoteInput] = useState("");

  const [suggestions, setSuggestions] = useState(null);
  const [suggestLoading, setSuggestLoading] = useState(false);

  const [onlineResults, setOnlineResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [streak, setStreak] = useState(
    () =>
      cachedProgress?.streak || { current: 0, longest: 0, totalDays: 0 },
  );

  const [showUpload, setShowUpload] = useState(false);
  const [uploadData, setUploadData] = useState(EMPTY_UPLOAD);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [preparingFile, setPreparingFile] = useState(false);
  const prepareIdRef = useRef(0);
  const mountedRef = useRef(true);
  const [readingMode, setReadingMode] = useState("summary"); // "summary" or "full"
  const [fullText, setFullText] = useState(null);
  const [fullTextLoading, setFullTextLoading] = useState(false);
  const [bookFileUrl, setBookFileUrl] = useState(null);
  const [readerFullscreen, setReaderFullscreen] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("arn_token");
    if (!token) { navigate("/login"); return; }
    loadData();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  async function loadData() {
    try {
      const [meRes, booksRes, progRes] = await Promise.all([
        api.getMe(),
        api.getBooks(),
        api.getProgress(),
      ]);
      if (meRes.token) localStorage.setItem("arn_token", meRes.token);
      setUser(meRes.user);
      setBooks(booksRes.books);
      setProgress(progRes.progress);
      if (progRes.streak) setStreak(progRes.streak);
      localStorage.setItem("arn_user", JSON.stringify(meRes.user));
      setLoading(false);
      api
        .getStats()
        .then((statsRes) => setStats(statsRes.stats))
        .catch((statsError) => console.error("Stats load error:", statsError));
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        // api.js clears the stale session and sends the user to /login.
        return;
      }
      console.error("Dashboard load error:", err);
      try {
        const cachedUser = JSON.parse(localStorage.getItem("arn_user"));
        setUser(cachedUser);
      } catch {
        setUser(null);
      }
      setLoading(false);
    }
  }

  function applyProgressUpdate(res) {
    if (res?.progress) {
      setProgress((prev) => [
        res.progress,
        ...prev.filter(
          (item) => Number(item.book_id) !== Number(res.progress.book_id),
        ),
      ]);
    }
    if (res?.streak) setStreak(res.streak);
  }

  function isOwnedBook(book) {
    return Number(book?.uploaded_by) === Number(user?.id);
  }

  async function handleDeleteBook(book) {
    if (!book || !isOwnedBook(book)) return;
    if (!confirm(`Delete "${book.title}"? This cannot be undone.`)) return;

    try {
      await api.deleteBook(book.id);
      setBooks((prev) => prev.filter((item) => item.id !== book.id));
      setProgress((prev) =>
        prev.filter((item) => Number(item.book_id) !== Number(book.id)),
      );
      if (selectedBook?.id === book.id) {
        setSelectedBook(null);
        setChapters([]);
        setCurrentChapter(null);
        setNotes([]);
        setChatMessages([]);
        setFullText(null);
        if (bookFileUrl) {
          URL.revokeObjectURL(bookFileUrl);
          setBookFileUrl(null);
        }
      }
      api
        .getStats()
        .then((statsRes) => {
          if (mountedRef.current) setStats(statsRes.stats);
        })
        .catch(() => {});
    } catch (error) {
      alert(error.message || "Could not delete this book.");
    }
  }

  async function openBook(book) {
    setSelectedBook(book);
    setTab("reading");
    setSidebarOpen(false);
    setChapterLoading(true);
    setReadingMode("summary");
    setFullText(null);
    if (bookFileUrl) { URL.revokeObjectURL(bookFileUrl); setBookFileUrl(null); }
    const prog = progress.find((p) => p.book_id === book.id);
    const chapNum = prog?.current_chapter || 1;
    try {
      const [res, chapRes, notesRes, chatRes] = await Promise.all([
        api.getBook(book.id),
        api.getChapter(book.id, chapNum),
        api.getBookNotes(book.id).catch(() => ({ notes: [] })),
        api.getAiHistory(book.id).catch(() => ({ chats: [] })),
      ]);
      const chapterList = res.chapters || [];
      setChapters(chapterList);
      setCurrentChapter(chapRes.chapter);
      setNotes(notesRes.notes || []);
      setChatMessages(chatRes.chats || []);
      setChapterLoading(false);

      const totalChapters = chapterList.length || Number(book.total_chapters) || 1;
      const pct = prog?.progress_percent ?? Math.round((chapNum / totalChapters) * 100);
      api
        .updateProgress(book.id, { currentChapter: chapNum, progressPercent: pct })
        .then(applyProgressUpdate)
        .catch((err) => console.error("Progress update error:", err));

      if (chapNum < totalChapters) {
        api.getChapter(book.id, chapNum + 1).catch(() => {});
      }
    } catch (e) {
      console.error(e);
      setChapterLoading(false);
    }
  }

  async function goToChapter(num) {
    if (!selectedBook) return;
    setChapterLoading(true);
    try {
      const res = await api.getChapter(selectedBook.id, num);
      setCurrentChapter(res.chapter);
      setChapterLoading(false);
      const totalChapters = chapters.length || Number(selectedBook.total_chapters) || 1;
      const pct = Math.round((num / totalChapters) * 100);
      api
        .updateProgress(selectedBook.id, { currentChapter: num, progressPercent: Math.min(pct, 100) })
        .then(applyProgressUpdate)
        .catch((err) => console.error("Progress update error:", err));

      if (num < totalChapters) {
        api.getChapter(selectedBook.id, num + 1).catch(() => {});
      }
    } catch (e) {
      console.error(e);
      setChapterLoading(false);
    }
  }

  async function sendChat() {
    if (!chatInput.trim() || chatLoading) return;
    const msg = chatInput.trim();
    const pendingId = `pending-${Date.now()}`;
    setChatInput("");
    setChatMessages((prev) => [...prev, { id: pendingId, role: "user", message: msg }]);
    setChatLoading(true);
    try {
      const res = await api.aiChat(selectedBook?.id, msg);
      setChatMessages((prev) => {
        const updated = prev.map((item) =>
          item.id === pendingId
            ? { ...item, id: res.userMessageId ?? item.id }
            : item,
        );
        return [
          ...updated,
          {
            id: res.assistantMessageId ?? `assistant-${Date.now()}`,
            role: "assistant",
            message: res.reply,
          },
        ];
      });
    } catch {
      setChatMessages((prev) => [...prev, { role: "assistant", message: "Sorry, something went wrong. Try again." }]);
    } finally {
      setChatLoading(false);
    }
  }

  async function clearChat() {
    if (!selectedBook || chatClearing) return;
    if (!confirm(`Delete all chat messages for "${selectedBook.title}"? This cannot be undone.`)) return;
    setChatClearing(true);
    try {
      await api.clearAiHistory(selectedBook.id);
      setChatMessages([]);
    } catch (e) {
      alert(e.message || "Could not clear chat history.");
    } finally {
      setChatClearing(false);
    }
  }

  async function removeChatMessage(message) {
    if (!selectedBook || !message?.id) return;
    if (String(message.id).startsWith("pending-")) return;
    if (!confirm("Delete this message?")) return;
    try {
      await api.deleteAiMessage(selectedBook.id, message.id);
      setChatMessages((prev) => prev.filter((item) => item.id !== message.id));
    } catch (e) {
      alert(e.message || "Could not delete this message.");
    }
  }

  async function saveNote() {
    if (!noteInput.trim() || !selectedBook) return;
    try {
      const res = await api.createNote(selectedBook.id, currentChapter?.chapter_number, noteInput.trim(), "note");
      setNoteInput("");
      if (res.note) {
        setNotes((prev) => [res.note, ...prev]);
      } else {
        const notesRes = await api.getBookNotes(selectedBook.id);
        setNotes(notesRes.notes || []);
      }
    } catch (e) {
      console.error(e);
    }
  }

  async function removeNote(id) {
    try {
      await api.deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (e) {
      console.error(e);
    }
  }

  const filteredBooks = books.filter(
    (b) => !search || b.title.toLowerCase().includes(search.toLowerCase()) || b.author.toLowerCase().includes(search.toLowerCase()) || b.genre.toLowerCase().includes(search.toLowerCase())
  );

  // Debounced server + online search
  useEffect(() => {
    if (!search.trim() || search.length < 2) { setOnlineResults([]); return; }
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await api.searchBooksOnline(search);
        setOnlineResults(res.books || []);
      } catch { setOnlineResults([]); }
      finally { setSearchLoading(false); }
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);

  const myBooks = progress.map((p) => ({ ...p, book: books.find((b) => b.id === p.book_id) })).filter((p) => p.book);

  async function getAiSuggestions() {
    setSuggestLoading(true);
    try {
      const genres = myBooks.map(b => b.book?.genre).filter(Boolean);
      const titles = myBooks.map(b => b.book?.title).filter(Boolean);
      const msg = genres.length > 0
        ? `Based on my reading history (genres: ${[...new Set(genres)].join(", ")}; books: ${titles.slice(0, 3).join(", ")}), suggest 3 new books I should read next. Give title, author, and a one-line reason.`
        : "Suggest 3 great books for a new reader who wants to explore different genres. Give title, author, and a one-line reason.";
      const res = await api.aiChat(null, msg);
      setSuggestions(res.reply);
    } catch {
      setSuggestions("Could not load suggestions right now. Try again later.");
    } finally {
      setSuggestLoading(false);
    }
  }

  async function handleUpload() {
    if (!uploadData.title && !uploadData.file) { setUploadMsg("Title or a file is required"); return; }
    if (!uploadData.content && !uploadData.file) { setUploadMsg("Upload a file or paste content"); return; }
    setUploading(true);
    setUploadMsg("");
    try {
      const res = await api.uploadDocument(uploadData);
      setUploadMsg(`Uploaded! ${res.chaptersCreated} chapter(s) ready. Summaries are being polished in the background.`);
      setUploadData(EMPTY_UPLOAD);
      await loadData();
      api
        .enhanceBook(res.bookId)
        .then(() => {
          if (mountedRef.current) loadData();
        })
        .catch((err) => console.warn("Background book enhancement failed:", err));
      setTimeout(() => {
        if (!mountedRef.current) return;
        setShowUpload(false);
        setUploadMsg("");
      }, 1800);
    } catch (e) {
      setUploadMsg(e.message);
    } finally {
      setUploading(false);
    }
  }

  function handleContentChange(value) {
    setUploadData((prev) => {
      const next = { ...prev, content: value };
      if (!prev.file && !prev.objectKey && value.trim()) {
        const meta = detectBookMetadata(value, "");
        if (!prev.author && meta.author) next.author = meta.author;
        if (!prev.genre && meta.genre) next.genre = meta.genre;
      }
      return next;
    });
  }

  async function handleFileRead(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const prepareId = ++prepareIdRef.current;
    const ext = file.name.split(".").pop().toLowerCase();
    const binaryTypes = ["pdf", "docx", "doc", "odt"];
    const filenameTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
    const isBinary = binaryTypes.includes(ext);

    setUploadMsg("");
    setPreparingFile(true);
    setUploadData((prev) => ({
      ...EMPTY_UPLOAD,
      title: filenameTitle || prev.title,
      file: isBinary ? file : null,
      content: isBinary ? `[${ext.toUpperCase()} file loaded]` : "",
      originalName: file.name,
      contentType: file.type,
      size: file.size,
      fileStatus: isBinary ? "Preparing upload..." : "Reading text...",
    }));

    if (isBinary) {
      try {
        const prepared = await api.prepareUpload(file);
        if (prepareId !== prepareIdRef.current) return;
        if (!prepared) {
          setUploadData((prev) => ({
            ...prev,
            file,
            fileStatus: "File ready to upload",
          }));
          return;
        }

        setUploadData((prev) => ({
          ...prev,
          objectKey: prepared.key,
          originalName: file.name,
          contentType: file.type,
          size: file.size,
          fileStatus: "Detecting author and genre...",
        }));

        try {
          const meta = await api.inspectBook({
            objectKey: prepared.key,
            originalName: file.name,
            contentType: file.type,
            size: file.size,
            title: filenameTitle,
          });
          if (prepareId !== prepareIdRef.current) return;
          setUploadData((prev) => ({
            ...prev,
            title: prev.title || meta.title || filenameTitle,
            author: prev.author || meta.author || "",
            genre: prev.genre || meta.genre || "",
            fileStatus:
              meta.author || meta.genre
                ? "Author and genre detected automatically"
                : "File ready to upload",
          }));
        } catch {
          if (prepareId !== prepareIdRef.current) return;
          setUploadData((prev) => ({
            ...prev,
            fileStatus: "File ready to upload",
          }));
        }
      } catch (err) {
        if (prepareId !== prepareIdRef.current) return;
        setUploadData((prev) => ({
          ...prev,
          file,
          fileStatus: err.message || "File ready to upload",
        }));
      } finally {
        if (prepareId === prepareIdRef.current) setPreparingFile(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (prepareId !== prepareIdRef.current) return;
      const text = String(reader.result || "");
      const isLarge = new Blob([text]).size > 3 * 1024 * 1024;
      const meta = detectBookMetadata(text, file.name);
      setUploadData((prev) => ({
        ...prev,
        file: isLarge ? file : null,
        content: isLarge ? "" : text,
        title: prev.title || meta.title || filenameTitle,
        author: prev.author || meta.author || "",
        genre: prev.genre || meta.genre || "",
        fileStatus: isLarge
          ? "Large text file ready to upload"
          : "Text loaded and details detected",
      }));
      setPreparingFile(false);
    };
    reader.onerror = () => {
      if (prepareId !== prepareIdRef.current) return;
      setUploadData((prev) => ({
        ...prev,
        file,
        fileStatus: "Could not read the file",
      }));
      setPreparingFile(false);
    };
    reader.readAsText(file);
  }

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Header user={user} />

      <div className="flex h-[calc(100vh-64px)] relative">
        {sidebarOpen && (
          <div className="fixed inset-0 bg-black/30 z-30 md:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        <aside className={`${sidebarOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0 fixed md:static z-40 w-72 h-[calc(100vh-64px)] bg-gray-50 border-r border-gray-200 flex flex-col transition-transform duration-200`}>
          <div className="p-4 border-b border-gray-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img src={user?.profilePic} alt="" className="w-10 h-10 rounded-full" />
                <div>
                  <p className="font-semibold text-sm text-gray-900">{user?.name}</p>
                  <p className="text-xs text-gray-500">{myBooks.length} books in progress</p>
                </div>
              </div>
              <button className="md:hidden text-gray-400 hover:text-gray-600 text-xl" onClick={() => setSidebarOpen(false)}>
                &times;
              </button>
            </div>
          </div>

          <div className="p-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search books..."
              className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-400"
            />
          </div>

          <div className="flex-1 overflow-y-auto">
            {myBooks.length > 0 && (
              <div className="px-3 pb-2">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-1 mb-2">Reading</p>
                {myBooks.map((p) => (
                  <button
                    key={p.book_id}
                    onClick={() => openBook(p.book)}
                    className={`w-full flex items-center gap-3 p-2 rounded-lg text-left text-sm transition-all mb-1 ${
                      selectedBook?.id === p.book_id ? "bg-white border border-gray-300 shadow-sm" : "hover:bg-white"
                    }`}
                  >
                    <img src={p.cover_url} alt="" className="w-8 h-12 rounded object-cover flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">{p.title}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex-1 h-1 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full bg-orange-500 rounded-full" style={{ width: `${p.progress_percent}%` }}></div>
                        </div>
                        <span className="text-xs text-gray-400">{p.progress_percent}%</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className="px-3 pb-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-1 mb-2">Library</p>
              {filteredBooks.map((b) => (
                <div
                  key={b.id}
                  className={`group w-full flex items-center gap-3 p-2 rounded-lg text-left text-sm transition-all mb-1 cursor-pointer ${
                    selectedBook?.id === b.id ? "bg-white border border-gray-300 shadow-sm" : "hover:bg-white"
                  }`}
                  onClick={() => openBook(b)}
                >
                  <img src={b.cover_url} alt="" className="w-8 h-12 rounded object-cover flex-shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-900 truncate">{b.title}</p>
                    <p className="text-xs text-gray-500 truncate">{b.author}</p>
                  </div>
                  {isOwnedBook(b) && (
                    <button
                      type="button"
                      title="Delete book"
                      aria-label={`Delete ${b.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteBook(b);
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  )}
                </div>
              ))}
              {filteredBooks.length === 0 && !search && (
                <p className="text-xs text-gray-400 px-1">No books yet. Upload one to get started!</p>
              )}
            </div>

            {search.trim().length >= 2 && (
              <div className="px-3 pb-4">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-1 mb-2">
                  {searchLoading ? "Searching online..." : "Online Results"}
                </p>
                {searchLoading &&
                  [0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 p-2 mb-1">
                      <Skeleton className="h-12 w-8 flex-shrink-0 rounded" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-3 w-4/5" />
                        <Skeleton className="h-2.5 w-1/2" />
                      </div>
                    </div>
                  ))}
                {!searchLoading &&
                  onlineResults.map((b) => (
                    <a
                      key={b.googleId}
                      href={b.previewLink || b.infoLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center gap-3 p-2 rounded-lg text-left text-sm transition-all mb-1 hover:bg-white"
                    >
                      <img src={b.cover_url} alt="" className="w-8 h-12 rounded object-cover flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 truncate">{b.title}</p>
                        <p className="text-xs text-gray-500 truncate">{b.author}</p>
                        <p className="text-xs text-orange-500">Google Books</p>
                      </div>
                    </a>
                  ))}
                {!searchLoading && onlineResults.length === 0 && (
                  <p className="text-xs text-gray-400 px-1">No online results found</p>
                )}
              </div>
            )}
          </div>
        </aside>

        <main className="flex-1 flex flex-col overflow-hidden">
          {selectedBook ? (
            <>
              <div className="border-b border-gray-200 bg-white">
                <div className="flex items-center gap-3 px-4 sm:px-6 py-3">
                  <button className="md:hidden text-gray-500 hover:text-orange-500" onClick={() => setSidebarOpen(true)}>
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
                  </button>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-gray-900 truncate">{selectedBook.title}</h2>
                    <p className="text-xs sm:text-sm text-gray-500 truncate">by {selectedBook.author}</p>
                  </div>
                  <div className="text-sm text-gray-500 hidden sm:block">{selectedBook.genre}</div>
                  {isOwnedBook(selectedBook) && (
                    <button
                      type="button"
                      onClick={() => handleDeleteBook(selectedBook)}
                      title="Delete uploaded book"
                      aria-label={`Delete ${selectedBook.title}`}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      <span className="hidden sm:inline">Delete</span>
                    </button>
                  )}
                </div>
                <div className="flex px-4 sm:px-6 gap-1 overflow-x-auto">
                  {[
                    ["reading", "Read"],
                    ["chat", "Chat"],
                    ["notes", "Notes"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setTab(key)}
                      className={`px-3 sm:px-4 py-2 text-sm font-medium rounded-t-lg transition-colors whitespace-nowrap ${
                        tab === key ? "bg-gray-50 text-orange-500 border-t-2 border-orange-500" : "text-gray-500 hover:text-orange-500"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-hidden">
                {tab === "reading" && (
                  <div className="h-full flex flex-col">
                    {/* Reading Mode Toggle */}
                    <div className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-white border-b border-gray-200">
                      <button
                        onClick={() => setReadingMode("summary")}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                          readingMode === "summary"
                            ? "bg-orange-500 text-white"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                      >
                        📚 Summary Chapters
                      </button>
                      <button
                        onClick={async () => {
                          setReadingMode("full");
                          if (!bookFileUrl && !fullText && selectedBook) {
                            setFullTextLoading(true);
                            try {
                              // Try to load the original file first (PDF with images)
                              const file = await api.getBookFile(selectedBook.id);
                              setBookFileUrl(file.url);
                            } catch {
                              // Fall back to plain text
                              try {
                                const res = await api.getFullText(selectedBook.id);
                                setFullText(res.fullText);
                              } catch {
                                setFullText(null);
                              }
                            } finally {
                              setFullTextLoading(false);
                            }
                          }
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                          readingMode === "full"
                            ? "bg-orange-500 text-white"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                      >
                        📖 Read Full Book
                      </button>
                      <span className="ml-auto text-xs text-gray-400">
                        {readingMode === "summary" ? "AI-generated summaries" : "Original document"}
                      </span>
                      {readingMode === "full" && (bookFileUrl || fullText) && (
                        <button
                          onClick={() => setReaderFullscreen(!readerFullscreen)}
                          title={readerFullscreen ? "Exit fullscreen" : "Maximize reader"}
                          className="p-1.5 rounded-lg text-gray-500 hover:text-orange-500 hover:bg-orange-50 transition-colors"
                        >
                          {readerFullscreen ? (
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9L4 4m0 0v5m0-5h5m6 6l5 5m0 0v-5m0 5h-5M9 15l-5 5m0 0h5m-5 0v-5m11-6l5-5m0 0h-5m5 0v5" /></svg>
                          ) : (
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" /></svg>
                          )}
                        </button>
                      )}
                    </div>

                    {readingMode === "summary" ? (
                      /* Summary chapters mode */
                      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
                        <div className="hidden md:block w-52 bg-gray-50 border-r border-gray-200 overflow-y-auto">
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide p-3">Summary Chapters</p>
                          {chapters.map((c) => (
                            <button
                              key={c.chapter_number}
                              onClick={() => goToChapter(c.chapter_number)}
                              className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                                currentChapter?.chapter_number === c.chapter_number
                                  ? "bg-white text-orange-500 font-medium border-r-2 border-orange-500"
                                  : "text-gray-500 hover:text-orange-500 hover:bg-white"
                              }`}
                            >
                              {c.chapter_number}. {c.title}
                            </button>
                          ))}
                        </div>

                        <div className="md:hidden flex overflow-x-auto gap-1 px-3 py-2 bg-gray-50 border-b border-gray-200">
                          {chapters.map((c) => (
                            <button
                              key={c.chapter_number}
                              onClick={() => goToChapter(c.chapter_number)}
                              className={`px-3 py-1.5 text-xs rounded-lg whitespace-nowrap transition-colors ${
                                currentChapter?.chapter_number === c.chapter_number
                                  ? "bg-orange-500 text-white"
                                  : "bg-white text-gray-500 border border-gray-200"
                              }`}
                            >
                              Ch. {c.chapter_number}
                            </button>
                          ))}
                        </div>

                        <div className="flex-1 overflow-y-auto bg-white">
                          {chapterLoading ? (
                            <ChapterSkeleton />
                          ) : currentChapter ? (
                            <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="px-2 py-0.5 bg-orange-100 text-orange-600 text-xs font-medium rounded-full">Summary</span>
                              </div>
                              <h3 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">{cleanSummaryMarkdown(currentChapter.title)}</h3>
                              <div className="h-px bg-gray-200 mb-6 sm:mb-8"></div>
                              {looksLikeMarkdown(currentChapter.content) ? (
                                <div className="prose prose-sm sm:prose-base max-w-none text-gray-700 leading-8 prose-headings:border-b prose-headings:border-gray-100 prose-headings:pb-2 prose-headings:font-bold prose-headings:text-gray-900 prose-h2:text-xl prose-h2:mt-7 prose-h2:mb-3 prose-h3:text-lg prose-h3:mt-6 prose-h3:mb-3 prose-p:my-3 prose-ul:my-3 prose-ol:my-3 prose-li:my-1.5 prose-strong:font-bold prose-strong:text-gray-900 prose-a:text-orange-600">
                                  <ReactMarkdown>{cleanSummaryMarkdown(currentChapter.content)}</ReactMarkdown>
                                </div>
                              ) : (
                                <div className="mx-auto max-w-3xl rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8">
                                  <FormattedBookText text={currentChapter.content} />
                                </div>
                              )}
                              <div className="flex items-center justify-between mt-8 sm:mt-12 pt-6 border-t border-gray-200">
                                <button
                                  onClick={() => goToChapter(currentChapter.chapter_number - 1)}
                                  disabled={currentChapter.chapter_number <= 1}
                                  className="px-3 sm:px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm disabled:opacity-30 hover:bg-gray-200 transition-colors"
                                >
                                  Previous
                                </button>
                                <span className="text-xs sm:text-sm text-gray-400">
                                  {currentChapter.chapter_number} of {chapters.length}
                                </span>
                                <button
                                  onClick={() => goToChapter(currentChapter.chapter_number + 1)}
                                  disabled={currentChapter.chapter_number >= chapters.length}
                                  className="px-3 sm:px-4 py-2 rounded-lg bg-orange-500 text-white text-sm disabled:opacity-30 hover:bg-orange-600 transition-colors"
                                >
                                  Next
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center h-full text-gray-400">
                              Select a chapter to start reading
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Full book reading mode */
                      <div className={`${
                        readerFullscreen
                          ? "fixed inset-0 z-50 bg-white flex flex-col"
                          : "flex-1 overflow-hidden bg-white flex flex-col"
                      }`}>
                        {readerFullscreen && (
                          <div className="flex items-center justify-between px-4 py-2 bg-gray-50 border-b border-gray-200 flex-shrink-0">
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-gray-900 truncate">{selectedBook?.title}</h3>
                              <p className="text-xs text-gray-500 truncate">by {selectedBook?.author}</p>
                            </div>
                            <button
                              onClick={() => setReaderFullscreen(false)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 text-xs font-medium transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9L4 4m0 0v5m0-5h5m6 6l5 5m0 0v-5m0 5h-5M9 15l-5 5m0 0h5m-5 0v-5m11-6l5-5m0 0h-5m5 0v5" /></svg>
                              Exit Fullscreen
                            </button>
                          </div>
                        )}
                        <div className="flex-1 overflow-hidden">
                        {fullTextLoading ? (
                          <div className="h-full overflow-y-auto">
                            <ChapterSkeleton />
                          </div>
                        ) : bookFileUrl ? (
                          /* Display actual document (PDF with images, formatting) */
                          <iframe
                            src={bookFileUrl}
                            title={selectedBook?.title || "Book"}
                            className="w-full h-full border-0"
                            style={{ minHeight: "calc(100vh - 200px)" }}
                          />
                        ) : fullText ? (
                          <div className="h-full overflow-y-auto">
                            <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="px-2 py-0.5 bg-blue-100 text-blue-600 text-xs font-medium rounded-full">Full Text</span>
                              </div>
                              <h3 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">{selectedBook?.title}</h3>
                              <p className="text-sm text-gray-500 mb-1">by {selectedBook?.author}</p>
                              <div className="h-px bg-gray-200 mb-6 sm:mb-8"></div>
                              <div className="mx-auto max-w-3xl rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8">
                                <FormattedBookText text={fullText} />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                            <p className="text-lg mb-2">📖</p>
                            <p className="text-sm">Full text is not available for this book</p>
                            <p className="text-xs mt-1">Only uploaded documents have the full text saved</p>
                          </div>
                        )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tab === "chat" && (
                  <div className="h-full flex flex-col bg-gray-50">
                    <div className="flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-2.5 sm:px-6">
                      <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                        Chat history
                      </span>
                      {chatMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={clearChat}
                          disabled={chatClearing}
                          className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                        >
                          {chatClearing ? "Clearing..." : "Clear chat"}
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                      {chatMessages.length === 0 && (
                        <div className="text-center text-gray-400 py-8 sm:py-12">
                          <p className="font-semibold text-gray-600 text-lg mb-2">Reading Assistant</p>
                          <p className="text-sm">Ask me anything about "{selectedBook.title}"</p>
                          <div className="flex flex-wrap justify-center gap-2 mt-4">
                            {["Summarize this book", "What are the main themes?", "Tell me about the characters"].map((q) => (
                              <button
                                key={q}
                                onClick={() => { setChatInput(q); }}
                                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-200 rounded-lg text-xs text-gray-600 transition-colors"
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {chatMessages.map((m, i) => (
                        <div key={m.id || i} className={`group flex items-start gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                          {m.role === "user" && m.id && !String(m.id).startsWith("pending-") && (
                            <button
                              type="button"
                              onClick={() => removeChatMessage(m)}
                              title="Delete message"
                              aria-label="Delete message"
                              className="mt-2 shrink-0 rounded-lg p-1.5 text-gray-300 opacity-100 transition-colors hover:bg-red-50 hover:text-red-500 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                          )}
                          <div className={`max-w-[90%] sm:max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                            m.role === "user"
                              ? "bg-orange-500 text-white rounded-br-sm"
                              : "bg-white border border-gray-200 text-gray-700 rounded-bl-sm"
                          }`}>
                            {m.role === "assistant" ? (
                              <div className="prose prose-sm sm:prose-base max-w-none text-gray-700 leading-7 prose-headings:font-bold prose-headings:text-gray-900 prose-headings:mt-5 prose-headings:mb-2 prose-p:my-2.5 prose-ul:my-2.5 prose-ol:my-2.5 prose-li:my-1 prose-strong:font-bold prose-strong:text-gray-900 prose-a:text-orange-600">
                                <ReactMarkdown>{cleanSummaryMarkdown(m.message)}</ReactMarkdown>
                              </div>
                            ) : (
                              <div className="whitespace-pre-line break-words">{m.message}</div>
                            )}
                          </div>
                          {m.role === "assistant" && m.id && (
                            <button
                              type="button"
                              onClick={() => removeChatMessage(m)}
                              title="Delete message"
                              aria-label="Delete message"
                              className="mt-2 shrink-0 rounded-lg p-1.5 text-gray-300 opacity-100 transition-colors hover:bg-red-50 hover:text-red-500 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                          )}
                        </div>
                      ))}
                      {chatLoading && <ChatSkeleton />}
                      <div ref={chatEndRef} />
                    </div>
                    <div className="p-3 sm:p-4 border-t border-gray-200 bg-white">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && sendChat()}
                          placeholder="Ask about this book..."
                          className="flex-1 px-3 sm:px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-400"
                        />
                        <button
                          onClick={sendChat}
                          disabled={chatLoading || !chatInput.trim()}
                          className="px-4 sm:px-5 py-3 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white rounded-xl font-medium text-sm transition-colors"
                        >
                          Send
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {tab === "notes" && (
                  <div className="h-full flex flex-col bg-gray-50">
                    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                      {notes.length === 0 ? (
                        <div className="text-center text-gray-400 py-8 sm:py-12">
                          <p className="font-semibold text-gray-600 text-lg mb-2">No notes yet</p>
                          <p className="text-sm">Start taking notes while reading "{selectedBook.title}"</p>
                        </div>
                      ) : (
                        <div className="space-y-3 max-w-2xl mx-auto">
                          {notes.map((n) => (
                            <div key={n.id} className="bg-white border border-gray-200 rounded-xl p-4 group">
                              <div className="flex items-start justify-between">
                                <div>
                                  {n.chapter_number && (
                                    <span className="text-xs text-gray-500 font-medium">Chapter {n.chapter_number}</span>
                                  )}
                                  <p className="text-sm text-gray-700 mt-1 whitespace-pre-line">{n.content}</p>
                                </div>
                                <button
                                  onClick={() => removeNote(n.id)}
                                  className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all text-lg ml-2"
                                >
                                  x
                                </button>
                              </div>
                              <p className="text-xs text-gray-400 mt-2">{new Date(n.created_at).toLocaleDateString()}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="p-3 sm:p-4 border-t border-gray-200 bg-white">
                      <div className="flex gap-2 max-w-2xl mx-auto">
                        <input
                          type="text"
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && saveNote()}
                          placeholder={`Add a note${currentChapter ? ` for Chapter ${currentChapter.chapter_number}` : ""}...`}
                          className="flex-1 px-3 sm:px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-400"
                        />
                        <button
                          onClick={saveNote}
                          disabled={!noteInput.trim()}
                          className="px-4 sm:px-5 py-3 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white rounded-xl font-medium text-sm transition-colors"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-gray-50">
              <div className="max-w-5xl mx-auto">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <button className="text-gray-500 hover:text-orange-500 md:hidden" onClick={() => setSidebarOpen(true)}>
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
                    </button>
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-gray-900">Welcome back, {user?.name?.split(" ")[0]}</h2>
                      <p className="text-sm text-gray-500">Here is your reading overview</p>
                    </div>
                  </div>
                  <button onClick={() => setShowUpload(true)} className="flex items-center gap-2 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-medium transition-colors">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                    <span className="hidden sm:inline">Upload</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                  <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <p className="text-2xl font-bold text-gray-900">{stats?.booksInProgress || myBooks.length}</p>
                    <p className="text-xs text-gray-500 mt-1">Reading</p>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <p className="text-2xl font-bold text-gray-900">{stats?.completedBooks || 0}</p>
                    <p className="text-xs text-gray-500 mt-1">Completed</p>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <p className="text-2xl font-bold text-orange-500">{streak.current ?? stats?.maxStreak ?? 0}</p>
                    <p className="text-xs text-gray-500 mt-1">Day Streak</p>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <p className="text-2xl font-bold text-gray-900">{stats?.totalNotes || 0}</p>
                    <p className="text-xs text-gray-500 mt-1">Notes</p>
                  </div>
                </div>

                {stats && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-6">
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-xs font-medium text-gray-500 mb-2">Average Progress</p>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2.5 bg-gray-100 rounded-full">
                          <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${stats.avgProgress}%` }}></div>
                        </div>
                        <span className="text-sm font-bold text-gray-900">{stats.avgProgress}%</span>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-xs font-medium text-gray-500 mb-1">Reading Days</p>
                      <p className="text-lg font-bold text-gray-900">{stats.totalReadingDays || streak.totalDays || 0}</p>
                    </div>
                  </div>
                )}

                {myBooks.length > 0 && (
                  <div className="mb-6">
                    <h3 className="text-base font-semibold text-gray-900 mb-3">Continue Reading</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {myBooks.slice(0, 3).map((p) => (
                        <button
                          key={p.book_id}
                          onClick={() => openBook(p.book)}
                          className="flex gap-4 p-4 bg-white border border-gray-200 rounded-xl hover:border-orange-400 transition-all text-left"
                        >
                          <img src={p.cover_url} alt="" className="w-14 h-20 rounded-lg object-cover" />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-sm text-gray-900 truncate">{p.title}</p>
                            <p className="text-xs text-gray-500">{p.author}</p>
                            <div className="mt-2">
                              <div className="flex justify-between text-xs text-gray-400 mb-1">
                                <span>Ch. {p.current_chapter}</span>
                                <span>{p.progress_percent}%</span>
                              </div>
                              <div className="h-1.5 bg-gray-200 rounded-full">
                                <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${p.progress_percent}%` }}></div>
                              </div>
                            </div>
                            {streak.current > 0 && (
                              <p className="text-xs text-orange-500 mt-1 font-medium">🔥 {streak.current} day streak</p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-6 mb-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-base font-semibold text-gray-900">Reading Suggestions</h3>
                    <button onClick={getAiSuggestions} disabled={suggestLoading}
                      className="px-3 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white rounded-lg text-xs font-medium transition-colors">
                      {suggestLoading ? "Thinking..." : suggestions ? "Refresh" : "Get Suggestions"}
                    </button>
                  </div>
                  {suggestions ? (
                    <div className="prose prose-sm sm:prose-base max-w-none text-gray-700 leading-8 prose-headings:border-b prose-headings:border-gray-100 prose-headings:pb-2 prose-headings:font-bold prose-headings:text-gray-900 prose-headings:mt-6 prose-headings:mb-3 prose-p:my-3 prose-ul:my-3 prose-ol:my-3 prose-li:my-1.5 prose-strong:font-bold prose-strong:text-gray-900">
                      <ReactMarkdown>{cleanSummaryMarkdown(suggestions)}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400">Click the button to get personalized book suggestions based on your reading history</p>
                  )}
                </div>

                {stats?.recentActivity?.length > 0 && (
                  <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-6 mb-6">
                    <h3 className="text-base font-semibold text-gray-900 mb-3">Recent Activity</h3>
                    <div className="space-y-2">
                      {stats.recentActivity.map((a, i) => (
                        <div key={i} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                          <span className="text-sm text-gray-700">{a.title}</span>
                          <span className="text-xs text-gray-400">{a.last_read ? new Date(a.last_read).toLocaleDateString() : ""}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <h3 className="text-base font-semibold text-gray-900 mb-3">Browse Library</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {filteredBooks.map((b) => (
                    <button key={b.id} onClick={() => openBook(b)} className="group text-left">
                      <div className="aspect-[2/3] rounded-xl overflow-hidden mb-2 border border-gray-200 group-hover:border-orange-400 transition-all">
                        <img src={b.cover_url} alt={b.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                      </div>
                      <p className="font-medium text-xs sm:text-sm text-gray-900 truncate group-hover:text-orange-500 transition-colors">{b.title}</p>
                      <p className="text-xs text-gray-500 truncate">{b.author}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {showUpload && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setShowUpload(false)}>
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">Upload Document</h3>
              <button onClick={() => setShowUpload(false)} className="text-gray-400 hover:text-gray-600 text-xl">&times;</button>
            </div>
            <div className="p-4 space-y-4">
              {uploadMsg && <div className={`px-4 py-2 rounded-lg text-sm ${uploadMsg.includes("Uploaded") ? "bg-green-50 text-green-600" : "bg-red-50 text-red-600"}`}>{uploadMsg}</div>}
              <div>
                <label className="block text-sm text-gray-600 mb-1">Title *</label>
                <input type="text" value={uploadData.title} onChange={e => setUploadData(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-orange-400" placeholder="Document title" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">Author</label>
                  <input type="text" value={uploadData.author} onChange={e => setUploadData(prev => ({ ...prev, author: e.target.value }))}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-orange-400" placeholder="Author name" />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">Genre</label>
                  <input type="text" value={uploadData.genre} onChange={e => setUploadData(prev => ({ ...prev, genre: e.target.value }))}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-orange-400" placeholder="e.g. Fiction" />
                </div>
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">Upload a file or paste content *</label>
                <label className="flex items-center justify-center gap-2 px-4 py-3 bg-gray-50 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-orange-400 transition-colors mb-2">
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                  <span className="text-sm text-gray-500">
                    {preparingFile
                      ? uploadData.fileStatus || "Reading file..."
                      : uploadData.fileStatus ||
                        (uploadData.content || uploadData.file || uploadData.objectKey
                          ? "File loaded - change file"
                          : "Choose a file (.pdf, .docx, .doc, .txt, .md, .html, .rtf)")}
                  </span>
                  <input type="file" accept=".pdf,.docx,.doc,.txt,.md,.html,.rtf,.odt,.text" onChange={handleFileRead} className="hidden" />
                </label>
                {preparingFile && (
                  <div className="mb-2 flex items-center gap-2 text-xs text-orange-600">
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Uploading and reading the file details...
                  </div>
                )}
                <textarea value={uploadData.content} onChange={e => handleContentChange(e.target.value)}
                  rows={6} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-orange-400 resize-none font-mono"
                  placeholder="Or paste your text content here..." />
                <p className="mt-2 text-xs text-gray-400">Title, author and genre are filled automatically when they can be detected. You can edit them before uploading.</p>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setShowUpload(false)} className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-sm font-medium transition-colors">Cancel</button>
                <button onClick={handleUpload} disabled={uploading || preparingFile || !uploadData.title || (!uploadData.content && !uploadData.file && !uploadData.objectKey)}
                  className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white rounded-xl text-sm font-medium transition-colors">
                  {uploading ? "Uploading..." : preparingFile ? "Preparing..." : "Upload Document"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
