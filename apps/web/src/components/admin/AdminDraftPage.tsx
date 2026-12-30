import { useEffect, useState } from "react";
import { slugFromSearch } from "../../lib/adminDishHref";
import { getAdminDish, publishDish } from "../../lib/api";
import { AdminDishEditorLoader } from "./AdminDishEditorLoader";
import { AdminIllustrationEditor } from "./AdminIllustrationEditor";

/**
 * The editor for a dish that has no page of its own: a draft, an archived
 * dish, or one whose slug was just changed. See `lib/adminDishHref.ts`.
 *
 * The order on the page is the order of the work: the text, then the
 * picture, then "Publish".
 */
export function AdminDraftPage() {
  // null: not read yet. The server render has no address to read.
  const [slug, setSlug] = useState<string | null>(null);
  const [read, setRead] = useState(false);

  useEffect(() => {
    setSlug(slugFromSearch(window.location.search));
    setRead(true);
  }, []);

  if (!read) {
    return (
      <div className="a-empty" role="status" aria-live="polite">
        <p>Loading the dish editor…</p>
      </div>
    );
  }

  if (!slug) {
    return (
      <div className="a-empty a-empty--error">
        <h3>No dish was named</h3>
        <p>Open a draft from the dish list.</p>
        <a className="a-btn a-btn--accent" href="/admin/dishes">
          Go to the dish list
        </a>
      </div>
    );
  }

  return (
    <div className="a-draft">
      <AdminDishEditorLoader slug={slug} apiBase="" />
      <AdminIllustrationEditor slug={slug} />
      <PublishPanel slug={slug} />
    </div>
  );
}

type Step = "idle" | "asking" | "sending" | "done";

function PublishPanel({ slug }: { slug: string }) {
  const [dish, setDish] = useState<{ name: string; status: string } | null>(
    null,
  );
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getAdminDish(slug, { credentials: "include" }).then(
      (d) => {
        if (!cancelled) setDish({ name: d.canonicalName, status: d.status });
      },
      () => {
        // The editor above already says why the dish could not be read.
        // Without it there is nothing to publish, so there is no panel.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (!dish) return null;

  if (step === "done" || dish.status === "published") {
    return (
      <section className="a-publish" aria-labelledby="a-publish-title">
        <h2 id="a-publish-title">Published</h2>
        <p role="status">
          {dish.name} appears on the site with the next rebuild, usually within
          half an hour:{" "}
          <a href={`/dishes/${slug}/`}>gustale.com/dishes/{slug}</a>
        </p>
      </section>
    );
  }

  if (dish.status !== "draft") return null;

  async function publish() {
    setStep("sending");
    setError("");
    try {
      await publishDish(slug, "Published from the admin draft page");
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStep("idle");
    }
  }

  return (
    <section className="a-publish" aria-labelledby="a-publish-title">
      <h2 id="a-publish-title">Publish {dish.name}</h2>
      <p>
        This dish is a draft, so readers cannot see it. Add the picture first,
        so that text and picture go live together.
      </p>
      {error && (
        <p className="a-publish__error" role="alert">
          It was not published: {error}
        </p>
      )}
      {step === "idle" ? (
        <button
          type="button"
          className="a-btn a-btn--accent"
          onClick={() => setStep("asking")}
        >
          Publish this dish
        </button>
      ) : (
        <div className="a-publish__ask">
          <p>Put {dish.name} on the public site?</p>
          <button
            type="button"
            className="a-btn a-btn--accent"
            disabled={step === "sending"}
            onClick={publish}
          >
            {step === "sending" ? "Publishing…" : "Yes, publish"}
          </button>
          <button
            type="button"
            className="a-btn a-btn--ghost"
            disabled={step === "sending"}
            onClick={() => setStep("idle")}
          >
            Not yet
          </button>
        </div>
      )}
    </section>
  );
}
