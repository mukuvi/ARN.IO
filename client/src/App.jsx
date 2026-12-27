import "./App.css";
import { useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import Home from "./Pages/Home";
import Authenticate from "./Pages/Authenticate";
import Dashboard from "./Pages/Dashboard";
import Profile from "./Pages/Profile";
import Admin from "./Pages/Admin";
import NotFound from "./Pages/NotFound";
import Privacy from "./Pages/Privacy";
import Terms from "./Pages/Terms";
import { ToastProvider } from "./Components/Toast";

const SITE_URL = "https://arnio.mukuvi.tech";
const DEFAULT_TITLE =
  "ARN.IO | AI Reading Assistant, Digital Library & Book Summarizer";
const DEFAULT_DESCRIPTION =
  "ARN.IO (ARNIO) is an AI-powered digital library and reading assistant. Upload PDF, DOCX or TXT books, track progress, take notes and chat with AI about what you read.";

const SEO_ROUTES = {
  "/": {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  "/login": {
    title: "Sign In | ARN.IO",
    description:
      "Sign in to ARN.IO to open your digital library, read AI-powered chapter summaries, track progress and chat with your AI reading assistant.",
  },
  "/privacy": {
    title: "Privacy Policy | ARN.IO",
    description:
      "Read the ARN.IO privacy policy to learn how book uploads, reading progress, notes and account data are handled.",
  },
  "/terms": {
    title: "Terms of Service | ARN.IO",
    description:
      "Read the terms of service for using ARN.IO, the AI reading assistant and digital library.",
  },
  "/dashboard": {
    title: "Dashboard | ARN.IO",
    description: "Your ARN.IO reading dashboard and personal library.",
    noindex: true,
  },
  "/profile": {
    title: "Profile | ARN.IO",
    description: "Manage your ARN.IO profile and AI assistant settings.",
    noindex: true,
  },
  "/mukuvi": {
    title: "Admin | ARN.IO",
    description: "ARN.IO administration area.",
    noindex: true,
  },
};

function setMeta(attribute, key, content) {
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

function setCanonical(href) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

function SeoManager() {
  const location = useLocation();

  useEffect(() => {
    const path = location.pathname;
    const seo = SEO_ROUTES[path] || {
      title: path.startsWith("/projects/")
        ? "Project | ARN.IO"
        : "Page Not Found | ARN.IO",
      description: DEFAULT_DESCRIPTION,
      noindex: true,
    };
    const url = `${SITE_URL}${path === "/" ? "/" : path}`;

    document.title = seo.title;
    setMeta("name", "description", seo.description);
    setMeta(
      "name",
      "robots",
      seo.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large",
    );

    setMeta("property", "og:title", seo.title);
    setMeta("property", "og:description", seo.description);
    setMeta("property", "og:url", url);
    setMeta("name", "twitter:title", seo.title);
    setMeta("name", "twitter:description", seo.description);
    setCanonical(url);
  }, [location.pathname]);

  return null;
}

export default function App() {
  return (
    <ToastProvider>
      <SeoManager />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Authenticate />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/mukuvi" element={<Admin />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ToastProvider>
  );
}
