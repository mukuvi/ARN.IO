import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Header from "../Components/Header";
import { useToast } from "../Components/Toast";
import hero1 from "../assets/hero-1.jpg";
import hero2 from "../assets/hero-2.jpg";
import hero3 from "../assets/hero-3.jpg";
import hero4 from "../assets/hero-4.jpg";
import hero5 from "../assets/hero-5.jpg";

const slides = [hero1, hero2, hero3, hero4, hero5];

const features = [
  {
    title: "Upload & Read Books",
    desc: "Upload PDFs, DOCX or text files and read them chapter-by-chapter in a clean, distraction-free interface.",
  },
  {
    title: "AI Reading Assistant",
    desc: "Chat with an AI powered by Gemini that actually reads your books and gives real answers, summaries and recommendations.",
  },
  {
    title: "Track Your Progress",
    desc: "Monitor your reading streaks, chapter progress and completion stats across all your uploaded books.",
  },
  {
    title: "Notes & Highlights",
    desc: "Save your thoughts and key passages while reading. Never lose an insight.",
  },
  {
    title: "Smart Search",
    desc: "Search your uploaded books and discover new ones from Google Books - all in one place.",
  },
  {
    title: "Real Reading Stats",
    desc: "See chapters read, reading days, favorite genres and your daily streak - all based on your real activity.",
  },
];

const marqueeItems = [
  "Chapter summaries",
  "Reading streaks",
  "Notes & highlights",
  "Smart search",
  "Full book reader",
  "AI reading assistant",
];

export default function Home() {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("arn_token");
    const u = localStorage.getItem("arn_user");
    if (token && u) {
      try {
        setUser(JSON.parse(u));
      } catch {
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setSlide((current) => (current + 1) % slides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  function handleStart() {
    if (user) {
      navigate("/dashboard");
      return;
    }
    toast?.showToast("Sign in to open your library.", "info");
    navigate("/login");
  }

  async function copyLink() {
    const url = `${window.location.origin}/`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement("textarea");
        input.value = url;
        input.setAttribute("readonly", "");
        input.style.position = "absolute";
        input.style.left = "-9999px";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      toast?.showToast("Link copied to clipboard.");
    } catch {
      toast?.showToast("The link could not be copied.", "error");
    }
  }

  const fadeUp = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 18 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.3 },
        transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
      };

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Header user={user} />

      <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-white">
        <div className="absolute inset-0">
          <AnimatePresence initial={false} mode="sync">
            <motion.div
              key={slide}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.01 : 1.6, ease: "easeInOut" }}
              className="absolute inset-0"
            >
              <motion.img
                src={slides[slide]}
                alt=""
                initial={{ scale: reduceMotion ? 1 : 1.08 }}
                animate={{ scale: 1 }}
                transition={{ duration: reduceMotion ? 0.01 : 6.5, ease: "linear" }}
                className="h-full w-full object-cover"
              />
            </motion.div>
          </AnimatePresence>
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/95 to-white/55 sm:via-white/80 sm:to-white/10" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/70 via-transparent to-white" />
        </div>

        <div className="relative mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col justify-center px-4 py-20 sm:px-6 sm:py-24">
          <motion.div
            initial={reduceMotion ? false : "hidden"}
            animate="show"
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
            }}
            className="max-w-2xl"
          >
            <motion.h1
              variants={{
                hidden: { opacity: 0, y: 18 },
                show: { opacity: 1, y: 0, transition: { duration: 0.65, ease: [0.22, 1, 0.36, 1] } },
              }}
              className="text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl md:text-7xl"
            >
              Read Smarter with
              <br />
              <span className="text-orange-500">ARN.IO</span>
            </motion.h1>

            <motion.p
              variants={{
                hidden: { opacity: 0, y: 16 },
                show: { opacity: 1, y: 0, transition: { duration: 0.6 } },
              }}
              className="mt-6 max-w-xl text-base leading-relaxed text-gray-600 sm:text-lg"
            >
              Upload your books, read them in a clean interface, chat with an AI
              that actually understands your content, track your progress and
              discover new reads - all in one place.
            </motion.p>

            <motion.div
              variants={{
                hidden: { opacity: 0, y: 14 },
                show: { opacity: 1, y: 0, transition: { duration: 0.55 } },
              }}
              className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center"
            >
              <motion.button
                onClick={handleStart}
                whileHover={reduceMotion ? {} : { scale: 1.03 }}
                whileTap={reduceMotion ? {} : { scale: 0.98 }}
                className="rounded-xl bg-orange-500 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-orange-500/20 transition-colors hover:bg-orange-600"
              >
                {user ? "Go to Dashboard" : "Get Started Free"}
              </motion.button>
              {user ? (
                <a
                  href="#features"
                  className="rounded-xl border border-gray-200 bg-white/80 px-7 py-3.5 text-center text-base font-semibold text-gray-700 transition-colors hover:border-orange-400 hover:text-orange-500"
                >
                  Explore Features
                </a>
              ) : (
                <Link
                  to="/login"
                  className="rounded-xl border border-gray-200 bg-white/80 px-7 py-3.5 text-center text-base font-semibold text-gray-700 transition-colors hover:border-orange-400 hover:text-orange-500"
                >
                  Sign In
                </Link>
              )}
            </motion.div>

            <motion.p
              variants={{
                hidden: { opacity: 0 },
                show: { opacity: 1, transition: { duration: 0.6 } },
              }}
              className="mt-6 text-sm text-gray-400"
            >
              PDF, DOCX, TXT, Markdown, HTML and RTF. Your library, notes and
              progress in one place.
            </motion.p>
          </motion.div>

          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6, duration: 0.6 }}
            className="mt-14 flex items-center gap-2 sm:mt-16"
          >
            {slides.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Show background image ${index + 1}`}
                onClick={() => setSlide(index)}
                className={`h-1 rounded-full transition-all duration-500 ${
                  index === slide
                    ? "w-10 bg-orange-500"
                    : "w-5 bg-gray-300 hover:bg-gray-400"
                }`}
              />
            ))}
          </motion.div>
        </div>
      </section>

      <div className="relative overflow-hidden border-y border-gray-200 bg-white py-4">
        <div className="flex w-max animate-[marquee_38s_linear_infinite] items-center hover:[animation-play-state:paused] motion-reduce:animate-none">
          {[0, 1].map((copy) => (
            <div
              key={copy}
              className="flex items-center"
              aria-hidden={copy === 1}
            >
              {marqueeItems.map((item) => (
                <span
                  key={`${copy}-${item}`}
                  className="px-8 text-xs font-medium uppercase tracking-[0.2em] text-gray-400 sm:text-sm"
                >
                  {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section id="features" className="scroll-mt-20 bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <motion.div {...fadeUp} className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-500">
              Features
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
              Everything You Need to Read Better
            </h2>
            <p className="mt-4 text-base leading-relaxed text-gray-500">
              From the first upload to the last chapter, every part of your
              reading life lives in one focused space.
            </p>
          </motion.div>

          <div className="mt-12 grid grid-cols-1 gap-4 sm:mt-16 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {features.map((feature, index) => (
              <motion.article
                key={feature.title}
                {...fadeUp}
                transition={{
                  duration: 0.6,
                  ease: [0.22, 1, 0.36, 1],
                  delay: reduceMotion ? 0 : index * 0.06,
                }}
                whileHover={reduceMotion ? {} : { y: -6 }}
                className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-6 transition-colors duration-300 hover:border-orange-400 sm:p-8"
              >
                <span className="text-4xl font-bold tracking-tight text-gray-100 transition-colors duration-300 group-hover:text-orange-100">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-6 text-lg font-semibold text-gray-900 transition-colors duration-300 group-hover:text-orange-500">
                  {feature.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-gray-500">
                  {feature.desc}
                </p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white px-4 pb-20 sm:px-6 sm:pb-28">
        <motion.div
          {...fadeUp}
          className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-gray-200 bg-gray-50"
        >
          <img
            src={hero4}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-15"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/95 to-white/70" />
          <div className="relative px-6 py-14 text-center sm:px-12 sm:py-20">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-500">
              Start reading
            </p>
            <h2 className="mx-auto mt-4 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
              Your next chapter starts here.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-gray-500">
              Bring your books, notes and reading goals together. Upload a file,
              open a chapter and keep your progress moving.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <motion.button
                onClick={handleStart}
                whileHover={reduceMotion ? {} : { scale: 1.03 }}
                whileTap={reduceMotion ? {} : { scale: 0.98 }}
                className="rounded-xl bg-orange-500 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-orange-500/20 transition-colors hover:bg-orange-600"
              >
                {user ? "Go to Dashboard" : "Get Started Free"}
              </motion.button>
              <button
                type="button"
                onClick={copyLink}
                className="rounded-xl border border-gray-200 bg-white px-7 py-3.5 text-base font-semibold text-gray-700 transition-colors hover:border-orange-400 hover:text-orange-500"
              >
                Copy Link
              </button>
            </div>
          </div>
        </motion.div>
      </section>

      <footer className="border-t border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-gray-400 sm:flex-row sm:px-6">
          <p>&copy; {new Date().getFullYear()} ARN.IO. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="#features" className="transition-colors hover:text-orange-500">
              Features
            </a>
            <Link
              to={user ? "/dashboard" : "/login"}
              className="transition-colors hover:text-orange-500"
            >
              {user ? "Dashboard" : "Sign In"}
            </Link>
            <button
              type="button"
              onClick={copyLink}
              className="transition-colors hover:text-orange-500"
            >
              Copy Link
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
