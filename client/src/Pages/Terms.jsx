import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import Header from "../Components/Header";

export default function Terms() {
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
          Terms of Service
        </h1>
        <p className="mt-4 text-sm text-gray-400">
          Last updated: December 27, 2026
        </p>

        <div className="mt-10 space-y-10 text-sm leading-relaxed text-gray-600 sm:text-base">
          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Using ARN.IO
            </h2>
            <p className="mt-3">
              ARN.IO is a digital library and reading companion. By creating an
              account or using the service you agree to use it lawfully and to
              keep your login details secure. You are responsible for activity
              that happens under your account.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Your content
            </h2>
            <p className="mt-3">
              You keep ownership of the books, documents, notes and other
              content you upload. By uploading a file you confirm that you have
              the right to store and process it. You grant ARN.IO the limited
              permission needed to store, extract text from and display that
              content so the service can work.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Acceptable use
            </h2>
            <p className="mt-3">
              Do not upload malicious files, attempt to access other users'
              data, disrupt the service, abuse the assistant or use ARN.IO to
              break the law. Accounts that violate these rules may be suspended
              or removed by an administrator.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              AI-generated content
            </h2>
            <p className="mt-3">
              Chapter summaries, chat replies and book suggestions are produced
              automatically and may contain mistakes or omissions. Treat them as
              helpful notes rather than professional advice, and check important
              information against the original book.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Availability and changes
            </h2>
            <p className="mt-3">
              The service is provided as is and may change, pause or be
              unavailable at any time. Features and limits, including upload
              retention, may be updated. Continued use after changes means you
              accept the updated terms.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Termination
            </h2>
            <p className="mt-3">
              You can stop using ARN.IO and delete your account at any time. We
              may suspend or close accounts that break these terms or put the
              service or its users at risk.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900">
              Limitation of liability
            </h2>
            <p className="mt-3">
              ARN.IO is not responsible for lost data, lost profits or damages
              arising from use of the service. Keep your own copies of important
              files and notes.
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
