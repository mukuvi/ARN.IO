import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import Header from "../Components/Header";

export default function Privacy() {
  const [user, setUser] = useState(null);

  useEffect(() => {
    window.scrollTo(0, 0);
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

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Header user={user} />

      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-500">
          Legal
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
          Privacy Policy
        </h1>
        <p className="mt-4 text-sm text-gray-400">
          Last updated: December 27, 2026
        </p>

        <div className="mt-10 space-y-10 text-sm leading-relaxed text-gray-600 sm:text-base">
          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              What we collect
            </h2>
            <p className="mt-3">
              When you create an account we store your name, email address, a
              hashed password, an optional profile picture and bio. While using
              ARN.IO we store the books and documents you upload, the chapters
              created from them, your reading progress, reading sessions,
              streaks, notes and assistant chat history.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              AI settings and API keys
            </h2>
            <p className="mt-3">
              If you connect your own AI provider, the API key you enter is
              encrypted before it is stored and is only used to send your chat
              requests to the provider you selected. You can remove these
              settings at any time from your profile. If no personal key is
              saved, chats may be processed using the server's configured AI
              provider.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Uploaded files and retention
            </h2>
            <p className="mt-3">
              Uploaded originals are stored on our server or in object storage
              and are available only to you and to administrators. Uploads from
              non-admin accounts may be removed automatically after the
              retention period along with their chapters, notes and progress.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Third-party services
            </h2>
            <p className="mt-3">
              Search results may come from Google Books or Open Library, and
              book covers may be loaded from those services. Your AI provider
              receives the messages and book context needed to answer your
              requests. We do not sell your personal information.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Your choices
            </h2>
            <p className="mt-3">
              You can update or delete individual books and notes, clear chat
              history, change your profile details or delete your account from
              your profile page. Deleting your account removes your personal
              reading data from the active database.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Security
            </h2>
            <p className="mt-3">
              Passwords are hashed and access to the API is protected by signed
              session tokens. No system is perfectly secure, so keep your
              password private and use a unique one for this service.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Contact
            </h2>
            <p className="mt-3">
              Questions about this policy or your data can be sent to the site
              administrator through the contact details on your account page.
            </p>
          </section>
        </div>

        <div className="mt-12 border-t border-gray-200 pt-6">
          <Link
            to="/"
            className="text-sm font-medium text-orange-500 transition-colors hover:text-orange-600"
          >
            Back to Home
          </Link>
        </div>
      </main>
    </div>
  );
}
