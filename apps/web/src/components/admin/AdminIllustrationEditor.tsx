import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  resolveApprovalAltText,
  resolveApprovalCaption,
} from "../../lib/adminIllustrationUpload";
import {
  clickToPercent,
  conflictingPairs,
  type EditorAnnotation,
  findSeparationWarnings,
  invalidatedAnnotations,
  placeAnnotation,
  removeAnnotation,
  renumberAnnotations,
  updateAnnotation,
  warningWidths,
} from "../../lib/annotationEditor";
import {
  type AdminIllustrationJob,
  type AdminIllustrationsResponse,
  ApiError,
  type ApprovedIllustration,
  approveAdminIllustration,
  autoAnnotateAdminIllustration,
  generateAdminIllustration,
  getAdminIllustrationAnnotations,
  getAdminIllustrations,
  type IllustrationBrief,
  rejectAdminIllustration,
  rollbackAdminIllustration,
  saveAdminIllustrationAnnotations,
  updateAdminIllustrationText,
  uploadAdminIllustration,
} from "../../lib/api";
import { computeImageBox } from "../../lib/fieldGuide";

/**
 * THE MESSAGE THE EDITOR SHOWS WHEN A GENERATION FAILS.
 *
 * The API's error body carries a MESSAGE that says what to do next --
 * for a brief whose prompt is over MiniMax's 1500-character limit it
 * says how many characters the prompt is and what the maximum is. The
 * client library's own message is only "POST ... failed (400)", which
 * tells the editor nothing.
 *
 * So the body's message is preferred, and the client's is the
 * fallback. This is the same pattern `EditDishForm` and `PlaceDishes`
 * already use.
 */
function editorErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { message?: string; error?: string } | null;
    if (body?.message) return body.message;
    return `The illustration service refused the request (${err.status}).`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * AdminIllustrationEditor — the AI ILLUSTRATION panel for a dish.
 *
 * It is the editor's side of Phase C:
 *
 *   1. write a brief,
 *   2. generate the illustration,
 *   3. LOOK at it, full size,
 *   4. approve it, reject it, regenerate it, or roll back to the
 *      previous one,
 *   5. click on the picture to place the numbered markers.
 *
 * WHY THE EDITING IS A SEPARATE PANEL
 * ----------------------------------
 * The dish editor already has a lot in it, and the illustration work is
 * a different activity: it is about a picture, not about the record's
 * text. So this is its own island, loaded from the same page.
 *
 * WHY THE MARKERS ARE HTML, NOT PIXELS
 * ------------------------------------
 * The markers are positioned OVER the image, as percentages of the
 * image's natural bounds. They are never drawn into the image itself,
 * because a marker drawn into the pixels would be fixed to one width
 * and would be unreadable at every other width.
 *
 * WHY THE EDITOR WARNS ABOUT THE PHONE
 * -------------------------------------
 * An editor placing markers on a wide desktop is not placing them for
 * the desktop. The reader will have the phone, and the phone is where
 * two markers end up too close together to tap. So the warning is
 * computed at 320px and 390px, and at the width the editor happens to
 * be looking at.
 *
 * WHY A REPLACED PICTURE FLAGS ITS MARKERS
 * ------------------------------------------
 * When a new picture is approved, the markers that were measured
 * against the OLD picture are flagged `needs_review`. They stay on the
 * picture -- the editor can see them and move them -- but they are
 * marked, and the editor is told to re-confirm them. A coordinate
 * that was measured against a different picture is a coordinate that
 * cannot be trusted, and it must not silently look confirmed.
 */

type Phase = "loading" | "ready" | "error";

interface Props {
  slug: string;
}

/** The brief, as the editor's form holds it. */
const EMPTY_BRIEF: IllustrationBrief = {
  preparation: "",
  servingMoment: "",
  vessel: "",
  angle: "directly overhead",
  visibleComponents: [],
  exclusions: [],
  scopeCaption: "",
  aspectRatio: "1:1",
};

/** The image's own aspect ratio, for the stage's height. */
function aspectRatioOf(media: ApprovedIllustration | null): number {
  if (!media?.width || !media.height) return 1;
  return media.width / media.height;
}

export function AdminIllustrationEditor({ slug }: Props) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<AdminIllustrationsResponse | null>(null);

  // The brief form.
  const [preparationKey, setPreparationKey] = useState("default");
  const [brief, setBrief] = useState<IllustrationBrief>(EMPTY_BRIEF);
  const [componentText, setComponentText] = useState("");
  const [exclusionText, setExclusionText] = useState("");

  // The generation state.
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<"ok" | "error">("ok");

  // ── the finished-plate upload ───────────────────────────────────────
  //
  // The flagship plates are drawn OUTSIDE MiniMax, so they arrive as
  // a finished file. These are the editor's inputs for that path, and
  // they are DELIBERATELY SEPARATE from the brief's state: the brief
  // is the MiniMax path's input, and the two paths never share one.
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [uploadProvider, setUploadProvider] = useState("antigravity");
  const [uploadModel, setUploadModel] = useState("nano-banana");
  const [uploadIsAi, setUploadIsAi] = useState(true);
  const [uploadScopeCaption, setUploadScopeCaption] = useState("");
  const [uploadAltText, setUploadAltText] = useState("");
  const [approvalAltTextByJobId, setApprovalAltTextByJobId] = useState<
    Record<string, string>
  >({});
  const [uploadPrompt, setUploadPrompt] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);

  // Editing the caption and alt text of the currently approved picture.
  const [approvedScopeCaption, setApprovedScopeCaption] = useState("");
  const [approvedAltText, setApprovedAltText] = useState("");
  const [captionBusy, setCaptionBusy] = useState(false);

  // The annotations.
  const [annotations, setAnnotations] = useState<EditorAnnotation[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [autoAnnotateBusy, setAutoAnnotateBusy] = useState(false);
  const [stageWidth, setStageWidth] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  // ── the load ────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    try {
      const data = await getAdminIllustrations(slug);
      setPanel(data);
      setPhase("ready");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("error");
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  // ── the upload's local preview ──────────────────────────────────────
  //
  // The preview is a LOCAL object URL: it never leaves the browser, so
  // the editor sees the plate they picked before they send it.
  //
  // The URL MUST BE REVOKED when it is replaced. An object URL pins its
  // blob for as long as the document lives, and an editor who picks
  // twenty revisions would pin twenty blobs -- the leak grows with
  // every pick and nothing ever frees it.
  useEffect(() => {
    if (!uploadFile) {
      setUploadPreview(null);
      return;
    }
    const url = URL.createObjectURL(uploadFile);
    setUploadPreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [uploadFile]);

  // ── the stage's width, measured ─────────────────────────────────────
  //
  // The separation warning is in CSS pixels, so it needs the stage's
  // real width. A ResizeObserver is the honest way to get it: the
  // editor's window can be resized, and the warning has to follow.
  // A CALLBACK REF, so the observer is attached to the stage WHENEVER
  // the stage changes -- which is when the approved picture changes --
  // and there is no dependency array to get wrong.
  const attachStage = useCallback((node: HTMLDivElement | null) => {
    stageRef.current = node;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      setStageWidth(width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // ── the annotations of the currently approved picture ───────────────
  const approvedMediaId = panel?.approved?.mediaId ?? null;

  useEffect(() => {
    setApprovedScopeCaption(panel?.approved?.scopeCaption ?? "");
    setApprovedAltText(panel?.approved?.altText ?? "");
  }, [
    panel?.approved?.mediaId,
    panel?.approved?.scopeCaption,
    panel?.approved?.altText,
  ]);

  const loadAnnotations = useCallback(async () => {
    if (!approvedMediaId) {
      setAnnotations([]);
      return;
    }
    try {
      const data = await getAdminIllustrationAnnotations(slug, approvedMediaId);
      setAnnotations(
        data.annotations.map((a) => ({
          number: a.number,
          xPct: Number(a.xPct),
          yPct: Number(a.yPct),
          label: a.label,
          labelZh: a.labelZh,
          whatItDoes: a.whatItDoes,
          componentRef: a.componentRef,
          citationId: a.citationId,
          reviewState: a.reviewState,
        })),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      setMessageKind("error");
    }
  }, [slug, approvedMediaId]);

  useEffect(() => {
    void loadAnnotations();
  }, [loadAnnotations]);

  // ── the warnings ────────────────────────────────────────────────────
  const aspect = aspectRatioOf(panel?.approved ?? null);

  const warnings = useMemo(
    () =>
      findSeparationWarnings(
        annotations,
        stageWidth || 640,
        aspect,
        warningWidths(stageWidth || 640),
      ),
    [annotations, stageWidth, aspect],
  );

  const conflicting = useMemo(() => conflictingPairs(warnings), [warnings]);

  const invalidated = useMemo(
    () => invalidatedAnnotations(annotations),
    [annotations],
  );

  /** Whether a marker is in a conflicting pair. */
  const isConflicting = useCallback(
    (number: number) =>
      conflicting.some(([a, b]) => a === number || b === number),
    [conflicting],
  );

  // ── the actions ─────────────────────────────────────────────────────
  function say(text: string, kind: "ok" | "error" = "ok") {
    setMessage(text);
    setMessageKind(kind);
  }

  async function generate() {
    setBusy(true);
    try {
      const nextBrief: IllustrationBrief = {
        ...brief,
        visibleComponents: splitList(componentText),
        exclusions: splitList(exclusionText),
      };
      const result = await generateAdminIllustration(
        slug,
        preparationKey,
        nextBrief,
      );
      setBrief(nextBrief);
      if (result.deduplicated) {
        say(
          "That brief has already been generated — nothing was charged and no new image was made.",
        );
      } else {
        say("Generated. Look at it below before you approve it.");
      }
      await load();
    } catch (err) {
      say(editorErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  /**
   * SEND THE FINISHED PLATE.
   *
   * The plate goes in as multipart/form-data. The `FormData` body is
   * built here and handed to the API client UNTOUCHED: the API client
   * must not set a content-type, because the browser's own multipart
   * header carries the boundary and a hand-written one breaks it.
   *
   * After a successful upload the job list is RELOADED, so the plate
   * appears in the review list immediately, ready for Approve.
   */
  async function upload() {
    if (!uploadFile) {
      say("Choose a finished plate to upload first.", "error");
      return;
    }
    setUploadBusy(true);
    try {
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("preparationKey", preparationKey || "default");
      form.append("provider", uploadProvider);
      form.append("model", uploadModel);
      form.append("isAiIllustration", uploadIsAi ? "true" : "false");
      if (uploadScopeCaption.trim().length > 0) {
        form.append("scopeCaption", uploadScopeCaption.trim());
      }
      if (uploadAltText.trim().length > 0) {
        form.append("altText", uploadAltText.trim());
      }
      if (uploadPrompt.trim().length > 0) {
        form.append("prompt", uploadPrompt.trim());
      }

      const result = await uploadAdminIllustration(slug, form);
      if (result.deduplicated) {
        // THE MESSAGE NAMES THE PLATE'S ACTUAL STATE.
        //
        // "Already in the pipeline" would be a lie for a plate that was
        // REJECTED: it is not waiting for review, and the editor needs
        // to know that before they go looking for an Approve button
        // that will never appear.
        say(
          result.job.status === "succeeded"
            ? "That exact plate is already in the pipeline — nothing was stored again."
            : `That exact plate was already uploaded, and its job is ${result.job.status}. Nothing was stored again.`,
        );
      } else {
        say("Uploaded. Look at it below before you approve it.");
      }
      // RELOAD, so the uploaded plate appears in the review list.
      await load();
    } catch (err) {
      say(editorErrorMessage(err), "error");
    } finally {
      setUploadBusy(false);
    }
  }

  /**
   * APPROVE A JOB.
   *
   * THE CAPTION IS RESOLVED, NOT GUESSED.
   *
   * The caption sent here becomes the reader's scope caption AND the
   * image's alt text, so it has to be the caption that belongs to THIS
   * picture. A job carries its own caption on its brief row, and for
   * an uploaded plate that is the caption the editor typed into the
   * upload panel -- which the old code never read. It read only the
   * MiniMax brief form, so approving an uploaded plate published "An
   * illustration of this dish." and threw the editor's own caption
   * away.
   *
   * The resolution order and the reasons for it live in
   * `resolveApprovalCaption()`; it is a pure function, and it is
   * proved in `adminIllustrationUpload.test.ts`.
   */
  async function approve(job: AdminIllustrationJob) {
    setBusy(true);
    try {
      const jobBrief = job.brief as {
        scopeCaption?: unknown;
        altText?: unknown;
      } | null;
      const jobScopeCaption =
        jobBrief && typeof jobBrief.scopeCaption === "string"
          ? jobBrief.scopeCaption
          : undefined;
      const jobBriefAltText =
        jobBrief && typeof jobBrief.altText === "string"
          ? jobBrief.altText
          : undefined;

      const caption = resolveApprovalCaption({
        jobBriefScopeCaption: jobScopeCaption,
        uploadScopeCaption,
        briefScopeCaption: brief.scopeCaption,
        preparation: brief.preparation,
        slug,
      });

      const altText = resolveApprovalAltText({
        jobApprovalAltText: approvalAltTextByJobId[job.id],
        jobBriefAltText,
        fallbackCaption: caption,
      });

      const result = await approveAdminIllustration(
        slug,
        job.id,
        caption,
        altText,
      );
      say(
        result.invalidatedPartCount > 0
          ? `Approved. ${result.invalidatedPartCount} marker(s) on the previous picture now need re-confirming.`
          : "Approved. This is now the picture the reader sees.",
      );
      await load();
      await loadAnnotations();
    } catch (err) {
      say(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function reject(jobId: string) {
    setBusy(true);
    try {
      await rejectAdminIllustration(slug, jobId, "Rejected in the editor.");
      say("Rejected. The reader's picture is unchanged.");
      await load();
    } catch (err) {
      say(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function rollback() {
    setBusy(true);
    try {
      await rollbackAdminIllustration(slug);
      say(
        "Rolled back to the previous picture. Its markers are still flagged — check them before the reader sees them.",
      );
      await load();
      await loadAnnotations();
    } catch (err) {
      say(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveApprovedText() {
    if (!approvedMediaId) return;
    const nextCaption = approvedScopeCaption.trim();
    const nextAlt = approvedAltText.trim();
    if (nextCaption.length === 0 || nextAlt.length === 0) {
      say("Both caption and alt text are required.", "error");
      return;
    }
    setCaptionBusy(true);
    try {
      await updateAdminIllustrationText(
        slug,
        approvedMediaId,
        nextCaption,
        nextAlt,
      );
      say("Saved caption and alt text.");
      await load();
    } catch (err) {
      say(editorErrorMessage(err), "error");
    } finally {
      setCaptionBusy(false);
    }
  }

  function deriveComponentRef(
    componentRef: string,
    label: string | null,
    number: number,
  ): string {
    const existing = componentRef.trim();
    if (existing.length > 0) return existing;
    const fromLabel = (label ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    return fromLabel.length > 0 ? fromLabel : `part-${number}`;
  }

  function jobBadge(
    job: AdminIllustrationJob,
    liveMediaId: string | null,
  ): { label: string; bg: string; color: string; border: string } {
    const isLive =
      Boolean(liveMediaId) &&
      (job.approvedMediaId === liveMediaId || job.assetMediaId === liveMediaId);
    if (isLive) {
      return {
        label: "LIVE · APPROVED",
        bg: "#e6f4ea",
        color: "#1e5e32",
        border: "#b7dfc2",
      };
    }
    if (job.status === "rejected") {
      return {
        label: "REJECTED",
        bg: "#fce8e6",
        color: "#a50e0e",
        border: "#f5c2be",
      };
    }
    if (job.status === "failed") {
      return {
        label: "FAILED",
        bg: "#fce8e6",
        color: "#a50e0e",
        border: "#f5c2be",
      };
    }
    if (job.approvedMediaId) {
      return {
        label: "APPROVED (PREVIOUS)",
        bg: "#eef2f6",
        color: "#334155",
        border: "#cbd5e1",
      };
    }
    if (job.status === "succeeded") {
      return {
        label: "READY FOR REVIEW",
        bg: "#fef3c7",
        color: "#92400e",
        border: "#fcd34d",
      };
    }
    return {
      label: job.status.toUpperCase(),
      bg: "#f1f5f9",
      color: "#475569",
      border: "#cbd5e1",
    };
  }

  async function autoAnnotate() {
    if (!approvedMediaId) return;
    setAutoAnnotateBusy(true);
    try {
      const result = await autoAnnotateAdminIllustration(slug, approvedMediaId);
      const next: EditorAnnotation[] = result.annotations.map((a) => ({
        number: a.number,
        xPct: Number(a.xPct),
        yPct: Number(a.yPct),
        label: a.label,
        labelZh: a.labelZh,
        whatItDoes: a.whatItDoes,
        componentRef: a.componentRef,
        citationId: a.citationId,
        reviewState: null,
      }));
      setAnnotations(next);
      setSelected(next[0]?.number ?? null);
      say(
        `Auto-placed ${next.length} marker(s) with ${result.model}. Review their positions and click "Save the markers" to publish.`,
      );
    } catch (err) {
      say(editorErrorMessage(err), "error");
    } finally {
      setAutoAnnotateBusy(false);
    }
  }

  async function save() {
    if (!approvedMediaId) return;
    setBusy(true);
    try {
      const result = await saveAdminIllustrationAnnotations(
        slug,
        approvedMediaId,
        annotations.map((a) => ({
          number: a.number,
          xPct: a.xPct,
          yPct: a.yPct,
          label: a.label,
          labelZh: a.labelZh,
          whatItDoes: a.whatItDoes,
          componentRef: deriveComponentRef(a.componentRef, a.label, a.number),
          citationId: a.citationId,
        })),
      );
      say(`Saved ${result.saved} marker(s).`);
      await loadAnnotations();
    } catch (err) {
      say(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  }

  // ── the click on the picture ────────────────────────────────────────
  function onStageClick(event: React.MouseEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return;

    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width === 0 || stageRect.height === 0) return;

    const box = computeImageBox(
      image.naturalWidth || panel?.approved?.width || 1,
      image.naturalHeight || panel?.approved?.height || 1,
      stageRect.width,
      stageRect.height,
    );
    if (!box) return;

    const click = {
      x: (event.clientX - stageRect.left) / stageRect.width,
      y: (event.clientY - stageRect.top) / stageRect.height,
    };
    const percent = clickToPercent(box, click);

    // If a marker is currently selected, clicking anywhere on the plate
    // MOVES that marker instead of creating a duplicate. Deselect first
    // (or click "Done moving") to place a brand-new marker.
    if (selected !== null) {
      setAnnotations((prev) => placeAnnotation(prev, percent, selected));
      return;
    }

    // No marker selected: clicking near an existing marker selects it;
    // clicking empty space places a new marker and selects it.
    const hit = annotations.find(
      (a) =>
        Math.abs(a.xPct - percent.xPct) < 4 &&
        Math.abs(a.yPct - percent.yPct) < 4,
    );
    if (hit) {
      setSelected(hit.number);
      return;
    }

    const next = placeAnnotation(annotations, percent);
    const created = next[next.length - 1];
    setAnnotations(next);
    setSelected(created?.number ?? null);
  }

  /**
   * THE KEYBOARD PATH.
   *
   * A keyboard cannot point at a pixel, so the keyboard path places a
   * marker at the picture's CENTRE -- and then the editor moves it with
   * the marker button's fields, or with the arrow keys once it is
   * selected.
   *
   * It is not a full substitute for the mouse, and it is not claimed to
   * be one. It is a way in, so the editor is not locked out of the
   * tool by not using a mouse.
   */
  function onStageKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && selected !== null) {
      event.preventDefault();
      setSelected(null);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const box = computeImageBox(
      image.naturalWidth || panel?.approved?.width || 1,
      image.naturalHeight || panel?.approved?.height || 1,
      rect.width,
      rect.height,
    );
    if (!box) return;
    const percent = clickToPercent(box, { x: 0.5, y: 0.5 });
    setAnnotations((prev) => placeAnnotation(prev, percent));
  }

  // ── the render ──────────────────────────────────────────────────────
  if (phase === "loading") {
    return <p className="admin-note">Loading the illustration panel…</p>;
  }

  if (phase === "error") {
    return (
      <p className="admin-note" role="alert">
        {error ?? "The illustration panel could not be loaded."}
      </p>
    );
  }

  const approved = panel?.approved ?? null;
  const jobs = panel?.jobs ?? [];

  return (
    <div className="admin-illustration-editor">
      <h2>Illustration</h2>

      {!panel?.generationEnabled && (
        <p className="admin-note" role="status">
          Live generation is <strong>off</strong> on this server. You can still
          write a brief and see the existing illustrations, but Generate will
          not call the provider. Uploading a finished plate below still works —
          it does not call a provider at all.
        </p>
      )}

      {/* ── the brief ─────────────────────────────────────────────── */}
      <fieldset className="admin-fieldset">
        <legend>Brief</legend>

        <label>
          Preparation key
          <input
            type="text"
            value={preparationKey}
            onChange={(e) => setPreparationKey(e.target.value)}
            placeholder="default"
          />
        </label>

        <label>
          The preparation and its locality
          <input
            type="text"
            value={brief.preparation}
            onChange={(e) =>
              setBrief({ ...brief, preparation: e.target.value })
            }
            placeholder="Hainanese chicken rice, Singapore"
          />
        </label>

        <label>
          The serving moment
          <input
            type="text"
            value={brief.servingMoment}
            onChange={(e) =>
              setBrief({ ...brief, servingMoment: e.target.value })
            }
            placeholder="At the table, before the first spoonful"
          />
        </label>

        <label>
          The vessel
          <input
            type="text"
            value={brief.vessel}
            onChange={(e) => setBrief({ ...brief, vessel: e.target.value })}
            placeholder="A shallow white ceramic plate"
          />
        </label>

        <label>
          The viewpoint
          <input
            type="text"
            value={brief.angle}
            onChange={(e) => setBrief({ ...brief, angle: e.target.value })}
            placeholder="Directly overhead, flat lay"
          />
        </label>

        <label>
          What the reader can point at (one per line)
          <textarea
            rows={5}
            value={componentText}
            onChange={(e) => setComponentText(e.target.value)}
            placeholder={"poached chicken\nfragrant rice\nchilli"}
          />
        </label>

        <label>
          What must NOT appear (one per line)
          <textarea
            rows={3}
            value={exclusionText}
            onChange={(e) => setExclusionText(e.target.value)}
            placeholder={"chopsticks\nhands\na restaurant interior"}
          />
        </label>

        <label>
          The scope caption the reader sees
          <textarea
            rows={2}
            value={brief.scopeCaption}
            onChange={(e) =>
              setBrief({ ...brief, scopeCaption: e.target.value })
            }
            placeholder="An illustration of chicken rice as it is served in Singapore. It shows the parts of the dish, not its history."
          />
        </label>

        <label>
          Aspect ratio
          <select
            value={brief.aspectRatio}
            onChange={(e) =>
              setBrief({
                ...brief,
                aspectRatio: e.target.value as IllustrationBrief["aspectRatio"],
              })
            }
          >
            <option value="1:1">1:1</option>
            <option value="4:3">4:3</option>
            <option value="3:4">3:4</option>
            <option value="16:9">16:9</option>
          </select>
        </label>

        <button type="button" onClick={() => void generate()} disabled={busy}>
          {busy ? "Working…" : "Generate"}
        </button>
      </fieldset>

      {/* ── the finished-plate upload ──────────────────────────────── */}
      {/*
        THIS PANEL IS DELIBERATELY NOT GATED ON `generationEnabled`.

        It looks like it should be: the notice above says generation is
        off. But that notice is about the MINIMAX PATH, and this is not
        the MiniMax path. An uploaded plate is a file the editor
        already has; there is no provider to call, no key to have, and
        no live-generation flag to consult. Gating it would mean that a
        server with generation switched off could not accept a curated
        plate -- which is precisely the server that most needs to.

        So the ONLY thing that is disabled here is the Upload button,
        and only while an upload is in flight.
      */}
      <fieldset className="admin-fieldset">
        <legend>Upload a finished plate</legend>

        <p className="admin-note">
          For a plate drawn outside this site — a hand-drawn or externally
          generated Archival Monograph plate. It enters the same review queue as
          a generated one, and a reader sees nothing until you approve it.
        </p>

        <label>
          The plate (JPEG, PNG or WebP)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
          />
        </label>

        {uploadPreview && (
          <img
            src={uploadPreview}
            alt="The plate you chose, shown locally before it is uploaded."
            style={{ maxWidth: "100%", height: "auto" }}
          />
        )}

        <label>
          Made by
          <input
            type="text"
            value={uploadProvider}
            onChange={(e) => setUploadProvider(e.target.value)}
            placeholder="antigravity"
          />
        </label>

        <label>
          Model or method
          <input
            type="text"
            value={uploadModel}
            onChange={(e) => setUploadModel(e.target.value)}
            placeholder="nano-banana"
          />
        </label>

        <label>
          <input
            type="checkbox"
            checked={uploadIsAi}
            onChange={(e) => setUploadIsAi(e.target.checked)}
          />{" "}
          This plate is AI-generated (so it is disclosed to the reader)
        </label>

        <label>
          The scope caption the reader sees (optional)
          <textarea
            rows={2}
            value={uploadScopeCaption}
            onChange={(e) => setUploadScopeCaption(e.target.value)}
            placeholder="An illustration of laksa as it is served in Singapore."
          />
        </label>

        <label>
          Description for screen readers (alt text, optional)
          <textarea
            rows={2}
            maxLength={400}
            value={uploadAltText}
            onChange={(e) => setUploadAltText(e.target.value)}
            placeholder="A shallow bowl of orange saffron broth with four different pieces of poached fish…"
          />
        </label>

        <label>
          How it was made (optional)
          <textarea
            rows={2}
            value={uploadPrompt}
            onChange={(e) => setUploadPrompt(e.target.value)}
            placeholder="The prompt or brief the plate was drawn from."
          />
        </label>

        <button
          type="button"
          onClick={() => void upload()}
          disabled={uploadBusy || !uploadFile}
        >
          {uploadBusy ? "Uploading…" : "Upload plate"}
        </button>
      </fieldset>

      {message && (
        <p
          className={messageKind === "error" ? "admin-note" : "admin-note"}
          role="status"
          style={
            messageKind === "error"
              ? { color: "var(--error, #b3261e)" }
              : undefined
          }
        >
          {message}
        </p>
      )}

      {/* ── the job stream ───────────────────────────────────────── */}
      {jobs.length > 0 && (
        <fieldset className="admin-fieldset">
          <legend>Generations</legend>
          <ul
            className="admin-illustration-jobs"
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            {jobs.map((job) => {
              const badge = jobBadge(job, approvedMediaId);
              const isLive = badge.label === "LIVE · APPROVED";
              const createdLabel = job.createdAt
                ? new Date(job.createdAt).toLocaleString()
                : "";
              const jobScope =
                job.brief &&
                typeof job.brief === "object" &&
                "scopeCaption" in job.brief &&
                typeof (job.brief as { scopeCaption?: unknown })
                  .scopeCaption === "string"
                  ? (job.brief as { scopeCaption: string }).scopeCaption
                  : null;
              const jobAlt =
                job.brief &&
                typeof job.brief === "object" &&
                "altText" in job.brief &&
                typeof (job.brief as { altText?: unknown }).altText === "string"
                  ? (job.brief as { altText: string }).altText
                  : null;
              const currentJobAlt =
                approvalAltTextByJobId[job.id] ?? jobAlt ?? "";
              return (
                <li
                  key={job.id}
                  style={{
                    display: "flex",
                    gap: "0.9rem",
                    alignItems: "flex-start",
                    padding: "0.75rem",
                    border: isLive
                      ? "2px solid #1e5e32"
                      : "1px solid var(--line, rgba(0,0,0,0.14))",
                    borderRadius: "8px",
                    background: isLive ? "#f6fbf7" : "var(--card, #fbf8f1)",
                    opacity: job.status === "rejected" ? 0.72 : 1,
                  }}
                >
                  {job.previewUrl ? (
                    <a
                      href={job.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open full-size plate in new tab"
                      style={{ flexShrink: 0 }}
                    >
                      <img
                        src={job.previewUrl}
                        alt={`Plate ${job.id.slice(0, 8)} (${badge.label})`}
                        style={{
                          width: "112px",
                          height: "84px",
                          objectFit: "cover",
                          borderRadius: "6px",
                          border: "1px solid rgba(0,0,0,0.12)",
                          background: "#f6f1e7",
                          display: "block",
                        }}
                      />
                    </a>
                  ) : (
                    <div
                      style={{
                        width: "112px",
                        height: "84px",
                        borderRadius: "6px",
                        border: "1px dashed rgba(0,0,0,0.18)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.75rem",
                        color: "var(--sub, #6b6052)",
                        flexShrink: 0,
                      }}
                    >
                      No preview
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: "0.5rem",
                        marginBottom: "0.25rem",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-block",
                          padding: "0.15rem 0.5rem",
                          borderRadius: "4px",
                          fontSize: "0.72rem",
                          fontWeight: 600,
                          letterSpacing: "0.04em",
                          background: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`,
                        }}
                      >
                        {badge.label}
                      </span>
                      <span style={{ fontSize: "0.82rem" }}>
                        {job.provider} / {job.model} · {job.aspectRatio}
                      </span>
                      {createdLabel && (
                        <span
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--sub, #6b6052)",
                          }}
                        >
                          · {createdLabel}
                        </span>
                      )}
                      <code
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--sub, #6b6052)",
                        }}
                      >
                        #{job.id.slice(0, 8)}
                      </code>
                    </div>
                    {(isLive
                      ? (approved?.scopeCaption ?? jobScope)
                      : jobScope) && (
                      <p
                        style={{
                          margin: "0.2rem 0 0.4rem",
                          fontSize: "0.82rem",
                          color: "var(--sub, #6b6052)",
                        }}
                      >
                        {isLive
                          ? (approved?.scopeCaption ?? jobScope)
                          : jobScope}
                      </p>
                    )}
                    {job.errorMessage && (
                      <p
                        style={{
                          margin: "0.2rem 0 0.4rem",
                          fontSize: "0.82rem",
                          color: "var(--error, #b3261e)",
                        }}
                      >
                        {job.errorMessage}
                      </p>
                    )}
                    {job.status === "succeeded" &&
                      job.assetMediaId &&
                      !isLive && (
                        <div>
                          <label style={{ marginBottom: "0.5rem" }}>
                            Description for screen readers (alt text for #
                            {job.id.slice(0, 8)})
                            <textarea
                              rows={2}
                              maxLength={400}
                              value={currentJobAlt}
                              onChange={(e) => {
                                const value = e.target.value;
                                setApprovalAltTextByJobId((prev) => ({
                                  ...prev,
                                  [job.id]: value,
                                }));
                              }}
                              placeholder="Describe what is visually in this picture (falls back to caption if blank)."
                            />
                          </label>
                          <div style={{ display: "flex", gap: "0.5rem" }}>
                            <button
                              type="button"
                              onClick={() => void approve(job)}
                              disabled={busy}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void reject(job.id)}
                              disabled={busy}
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                </li>
              );
            })}
          </ul>
          {jobs.filter((j) => j.approvedMediaId).length > 1 && (
            <button
              type="button"
              onClick={() => void rollback()}
              disabled={busy}
            >
              Roll back to the previous picture
            </button>
          )}
        </fieldset>
      )}

      {/* ── the approved caption and alt text ────────────────────── */}
      {approved && (
        <fieldset className="admin-fieldset">
          <legend>Approved caption and alt text</legend>

          <p className="admin-note">
            Updates the reader-facing caption and screen-reader description on
            the live approved picture without changing its markers.
          </p>

          <label>
            Approved scope caption
            <textarea
              rows={2}
              maxLength={600}
              value={approvedScopeCaption}
              onChange={(e) => setApprovedScopeCaption(e.target.value)}
              placeholder="Explain what this picture shows and its scope."
            />
          </label>

          <label>
            Approved description for screen readers (alt text)
            <textarea
              rows={2}
              maxLength={400}
              value={approvedAltText}
              onChange={(e) => setApprovedAltText(e.target.value)}
              placeholder="Describe what is visually in the approved picture."
            />
          </label>

          <button
            type="button"
            onClick={() => void saveApprovedText()}
            disabled={
              captionBusy ||
              approvedScopeCaption.trim().length === 0 ||
              approvedAltText.trim().length === 0
            }
          >
            {captionBusy ? "Saving…" : "Save caption and alt text"}
          </button>
        </fieldset>
      )}

      {/* ── the picture, and the markers on it ───────────────────── */}
      {approved && (
        <fieldset className="admin-fieldset">
          <legend>Markers</legend>

          {invalidated.length > 0 && (
            <p role="status" style={{ color: "var(--error, #b3261e)" }}>
              {invalidated.length} marker(s) on this picture were measured
              against a DIFFERENT picture and have not been re-confirmed. Check
              each one, then save.
            </p>
          )}

          {conflicting.length > 0 && (
            <p role="status">
              These markers overlap on the plate:{" "}
              {conflicting.map(([a, b]) => `${a} and ${b}`).join(", ")}. Nudge
              them apart slightly. (On narrow phones, dense plates automatically
              switch to legend-driven navigation.)
            </p>
          )}

          {/*
            THE STAGE.

            It is a CLICK SURFACE, not a control: clicking on it places
            a marker at that point. The markers themselves are buttons
            (below), so the keyboard path for MOVING a marker is to
            focus the marker button and use the fields beside it.

            It is a `<figure>` with a label, so a screen reader does
            not read it as an anonymous group. The stage has no
            keyboard equivalent for "place a marker at this exact
            pixel", because there IS no such thing as a pixel to a
            keyboard. The keyboard path is the marker BUTTONS and the
            percentage fields, and they are the ones that matter for
            accessibility -- the click is a convenience for the mouse.
          */}
          <figure
            ref={attachStage}
            onClick={onStageClick}
            onKeyDown={onStageKeyDown}
            aria-label="The illustration. Click to place a marker."
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: String(aspect),
              background: "#f3f0ea",
              cursor: "crosshair",
              overflow: "hidden",
            }}
          >
            <img
              ref={imageRef}
              src={`/media/${approved.storageKey}`}
              alt={approved.altText ?? ""}
              style={{ width: "100%", height: "100%", objectFit: "contain" }}
              draggable={false}
            />
            {annotations.map((a) => (
              <button
                key={a.number}
                type="button"
                aria-label={`Marker ${a.number}${a.label ? `: ${a.label}` : ""}${
                  a.reviewState === "needs_review"
                    ? " — needs re-confirming"
                    : ""
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(a.number);
                }}
                style={{
                  position: "absolute",
                  left: `${a.xPct}%`,
                  top: `${a.yPct}%`,
                  transform: "translate(-50%, -50%)",
                  // THE PIN IS A CIRCLE.
                  //
                  // `aspect-ratio: 1` with a fixed width makes it a
                  // circle whatever the font, the border or the
                  // content does -- and `minHeight: 0` is what makes
                  // that stick. The editor's own button rule carries
                  // `min-height: 44px` (the WCAG 2.2 touch-target
                  // floor), and `min-height` BEATS the inline `height`.
                  // So the pin was being stretched to 44px tall on a
                  // 28px width: a vertical oval, not a dot.
                  //
                  // The 44px target still matters for the READER: the
                  // public explorer draws its own markers at the
                  // compliant size. These pins are for the editor,
                  // who aims with a mouse and reads the number.
                  width: 28,
                  height: 28,
                  minHeight: 0,
                  aspectRatio: "1 / 1",
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  padding: 0,
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 700,
                  color: "#fff",
                  background:
                    a.reviewState === "needs_review"
                      ? "#b3261e"
                      : isConflicting(a.number)
                        ? "#b26a00"
                        : "#1b4d3e",
                  border:
                    selected === a.number
                      ? "3px solid #fff"
                      : "2px solid rgba(0,0,0,0.35)",
                  boxShadow: "0 1px 4px rgba(0,0,0,0.4)",
                }}
              >
                {a.number}
              </button>
            ))}
          </figure>

          {selected !== null ? (
            <p className="admin-note">
              Moving Marker {selected} — click anywhere on the plate to
              reposition it.{" "}
              <button type="button" onClick={() => setSelected(null)}>
                Done moving (add new)
              </button>
            </p>
          ) : (
            <p className="admin-note">
              Click a marker to select and move it, or click empty space on the
              plate to place a new marker.
            </p>
          )}

          {selected !== null && (
            <div className="admin-illustration-fields">
              {annotations
                .filter((a) => a.number === selected)
                .map((a) => (
                  <div key={a.number}>
                    <h3>Marker {a.number}</h3>
                    <label>
                      Name
                      <input
                        type="text"
                        value={a.label ?? ""}
                        onChange={(e) =>
                          setAnnotations((prev) =>
                            updateAnnotation(prev, a.number, {
                              label: e.target.value || null,
                            }),
                          )
                        }
                      />
                    </label>
                    <label>
                      Name in the dish's own language
                      <input
                        type="text"
                        value={a.labelZh ?? ""}
                        onChange={(e) =>
                          setAnnotations((prev) =>
                            updateAnnotation(prev, a.number, {
                              labelZh: e.target.value || null,
                            }),
                          )
                        }
                      />
                    </label>
                    <label>
                      What it does
                      <textarea
                        rows={2}
                        value={a.whatItDoes ?? ""}
                        onChange={(e) =>
                          setAnnotations((prev) =>
                            updateAnnotation(prev, a.number, {
                              whatItDoes: e.target.value || null,
                            }),
                          )
                        }
                      />
                    </label>
                    <label>
                      Component
                      <input
                        type="text"
                        value={a.componentRef}
                        onChange={(e) =>
                          setAnnotations((prev) =>
                            updateAnnotation(prev, a.number, {
                              componentRef: e.target.value,
                            }),
                          )
                        }
                      />
                    </label>
                    <p className="admin-note">
                      At {a.xPct.toFixed(2)}% across, {a.yPct.toFixed(2)}% down.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAnnotations((prev) =>
                          removeAnnotation(prev, a.number),
                        );
                        setSelected(null);
                      }}
                    >
                      Remove this marker
                    </button>
                  </div>
                ))}
            </div>
          )}

          <div className="admin-illustration-actions">
            <button
              type="button"
              onClick={() => void autoAnnotate()}
              disabled={busy || autoAnnotateBusy || !panel?.autoAnnotateEnabled}
              title={
                panel?.autoAnnotateEnabled
                  ? "Use Vision AI to detect visible parts and pre-fill markers"
                  : "Set GEMINI_API_KEY and VISION_LIVE_ANNOTATION=true on the API server to enable"
              }
            >
              {autoAnnotateBusy
                ? "Detecting parts…"
                : "Auto-place markers (AI)"}
            </button>{" "}
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy || autoAnnotateBusy}
            >
              {busy ? "Saving…" : "Save the markers"}
            </button>{" "}
            <button
              type="button"
              onClick={() =>
                setAnnotations((prev) => renumberAnnotations(prev))
              }
              disabled={busy || autoAnnotateBusy}
            >
              Renumber 1, 2, 3…
            </button>
          </div>
          {panel?.autoAnnotateEnabled === false && (
            <p className="admin-note">
              Automatic marker placement is off on this server. Set{" "}
              <code>GEMINI_API_KEY</code> and{" "}
              <code>VISION_LIVE_ANNOTATION=true</code> on the API to enable it.
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}

/** Split a textarea into a list of non-empty, trimmed lines. */
function splitList(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export default AdminIllustrationEditor;
