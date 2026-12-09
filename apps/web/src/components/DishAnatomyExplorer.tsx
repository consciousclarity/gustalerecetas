/**
 * THE ANATOMY EXPLORER — "Inside this bowl · Choose a number"
 *
 * WHAT THIS IS
 * ------------
 * The dish page's answer to "what am I actually looking at?". A reader
 * sees the dish's drawing with a numbered marker over each part, a
 * two-column legend beside it, and one detail panel that follows the
 * marker they choose.
 *
 * WHY IT IS AN ISLAND
 * -------------------
 * The selection is *state*, and the state must be shared by three
 * things that live in different places in the DOM: the markers (over
 * the image), the legend (beside it), and the detail panel (below).
 * That is a React island, and it is hydrated with `client:load`
 * because a reader can choose a marker before the page settles.
 *
 * WHY THE MARKER POSITION IS A PERCENTAGE
 * ----------------------------------------
 * `dish_anatomy_parts.x_pct` / `y_pct` are percentages of the drawing's
 * viewBox — the site's own convention, set by `gus-247`. A percentage
 * survives a resize; a pixel does not. That is also why the markers are
 * NEVER burned into the image: a baked marker is wrong at every size
 * but one.
 *
 * THE LETTERBOXING PROBLEM, AND HOW IT IS SOLVED
 * ------------------------------------------------
 * The drawing is an SVG with its own aspect ratio. It is placed in a
 * box whose aspect ratio may differ. When they differ, the image is
 * letterboxed: there is empty space at the sides or at the top and
 * bottom, and the *element* is bigger than the *image*.
 *
 * So a marker at `x_pct = 35` must land at 35% of the IMAGE's width,
 * not 35% of the element's width. Getting that wrong is the classic
 * way an annotated image ends up with its markers drifting off the
 * drawing as the viewport changes.
 *
 * The fix is to measure the rendered image's own box at runtime:
 *
 *   - the image's natural aspect (`naturalWidth` / `naturalHeight`),
 *     which is the drawing's true shape;
 *   - the element's box, which is the letterboxed area.
 *
 * From those two, the content box (the rectangle the image actually
 * occupies) is computed, and the marker is positioned **inside the
 * content box**, as a percentage of it.
 *
 * WHEN THE IMAGE'S SHAPE IS NOT YET KNOWN
 * ---------------------------------------
 * Before the image loads, `naturalWidth` is 0 and the content box
 * cannot be computed. The markers are then held back — they are not
 * rendered at a guessed position — and the legend, which carries the
 * same information without the geometry, is fully usable throughout.
 * That is the no-flash rule: a marker that appears in the wrong place
 * and then jumps is worse than a marker that appears a moment later.
 *
 * THE BASELINE, FOR DISHES WITH NO ANATOMY
 * ----------------------------------------
 * Most of the Atlas — about 1,430 dishes — has no anatomy at all.
 * Those pages get the **baseline**: the dish's own words, its
 * ingredients, and a link to each. It is not an empty frame, and it
 * does not branch on the slug: the decision is a function of the data
 * and nothing else.
 *
 * ACCESSIBILITY
 * -------------
 *   - the markers are real `<button>`s, so they are in the tab order
 *     and operable with Enter and Space;
 *   - each marker carries an `aria-label` naming its part, and
 *     `aria-pressed` states whether it is the selected one;
 *   - the targets are 44×44 CSS pixels, which is WCAG 2.2 SC 2.5.8
 *     (Target Size, Minimum) — the site's `--target-min` is 24px, so
 *     the marker needs its own size, not the token's;
 *   - the detail panel is a live region (`aria-live="polite"`), so
 *     choosing a marker announces the new part without stealing focus;
 *   - the "Image & scope" dialog is a real `<dialog>`, so Escape
 *     closes it and focus returns to the button that opened it;
 *   - with JavaScript off, the numbered list is still there — it is
 *     rendered as static HTML, not as a client-only enhancement, so the
 *     primary content is readable;
 *   - `prefers-reduced-motion` removes the transitions;
 *   - the layout is built with logical properties, so the RTL locale
 *     mirrors without a separate stylesheet.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { anatomyHeading } from "../lib/anatomyHeading";
import type { IngredientPageIndex } from "../lib/anatomyStack";
import type { DepthAnatomy, DepthAnatomyPart } from "../lib/dishDepth";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import { readDrawingMarkerPercents } from "../lib/drawingMarkers";
import {
  computeImageBox,
  type ImageBox,
  markerPosition,
} from "../lib/fieldGuide";
import {
  MARKER_CLEAR_SPACE_PX,
  MARKER_TARGET_MIN_PX,
  planMarkers,
  separateMarkers,
} from "../lib/markerSeparation";
import type { DishIngredient } from "../types/dish";
import { AnatomyComponentStack } from "./AnatomyComponentStack";
import { Badge, CiteLine } from "./depthCitation";

export interface DishAnatomyExplorerProps {
  /** The anatomy, as the depth endpoint returned it. */
  anatomy: DepthAnatomy;
  /** The dish's name — the fallback heading and the empty-state text. */
  dishName: string;
  /**
   * The editor's own name for the section — "Inside this bowl",
   * "Around the pot", "Inside the layers", "On the platter",
   * "Inside this taco". When it is absent, the section is called
   * "Anatomy", which is what the page has always called it.
   */
  sectionLabel?: string | null;
  /**
   * The dish's one-sentence definition, for the baseline state. The
   * baseline has to say something useful, and the only sentence the
   * site can vouch for is the one the record already carries.
   */
  description?: string | null;
  /**
   * The dish's ingredients, for the baseline state.
   *
   * These are the WHOLE ingredients -- with their taxonomy category
   * and their optional flag -- because the baseline groups them into
   * the layers a plate would have shown them in. Before this it took
   * names only, and a name cannot be grouped.
   */
  ingredients?: readonly DishIngredient[];
  /**
   * The ingredient slugs that have an ingredient page.
   *
   * The ingredient pages are pre-rendered, so a slug that is not in
   * this set has no page and must not be linked.
   */
  knownIngredientSlugs?: IngredientPageIndex;
  /**
   * Whether the dish has a depth bundle -- history, culture and
   * sources. The baseline's note says different things for a dish
   * that has one and a dish that does not.
   */
  hasDepthBundle?: boolean;
}

/**
 * The geometry of the rendered image inside its element.
 *
 * `content` is the rectangle the image actually occupies, in the
 * element's coordinate space. When the element's aspect ratio matches
 * the image's, `content` is the element's whole box.
 *
 * The type and the function that computes it live in
 * `../lib/fieldGuide`, so the tests can reach them.
 */

export function DishAnatomyExplorer({
  anatomy,
  dishName,
  sectionLabel,
  description,
  ingredients,
  knownIngredientSlugs,
  hasDepthBundle,
}: DishAnatomyExplorerProps) {
  const parts = anatomy.parts ?? [];
  const media = anatomy.media;
  // The heading is the editor's label when the record carries one,
  // and otherwise it is derived from the drawing's own alt text --
  // which names the vessel. See ../lib/anatomyHeading.ts for why it
  // is derived and not stored.
  const heading = anatomyHeading(media?.altText, sectionLabel);

  // ── The parts that can actually be shown ──────────────────────────
  //
  // A part with no label is a numbered dot: it says nothing, so it
  // cannot be a legend entry and it cannot be a marker. The migration
  // that created the table refuses to let a part lack a label and a
  // description, so this is belt and braces — but the render must not
  // assume the database's constraint, because a legacy row could
  // predate it.
  const shown = parts.filter((p) => p.label && p.label.trim().length > 0);

  if (!media || shown.length === 0) {
    return (
      <AnatomyBaseline
        dishName={dishName}
        description={description}
        ingredients={ingredients}
        knownIngredientSlugs={knownIngredientSlugs}
        hasDepthBundle={hasDepthBundle}
      />
    );
  }

  return (
    <AnatomyInteractive
      media={media}
      parts={shown}
      heading={heading}
      dishName={dishName}
    />
  );
}

// ─── The interactive anatomy ──────────────────────────────────────────

function AnatomyInteractive({
  media,
  parts,
  heading,
  dishName,
}: {
  /** The drawing. REQUIRED: the caller only renders this when
   * there is one. */
  media: NonNullable<DepthAnatomy["media"]>;
  parts: DepthAnatomyPart[];
  heading: string;
  dishName: string;
}) {
  const [selected, setSelected] = useState<string | null>(parts[0]?.id ?? null);
  const [box, setBox] = useState<ImageBox | null>(null);

  // THE DRAWING'S OWN MARKER POSITIONS.
  //
  // Some drawings publish their markers -- the Chongqing anatomy does,
  // in `data-x`/`data-y` attributes on each marker group. When one
  // does, its numbers are the authoritative ones: the drawing is what
  // the reader is looking at, and a marker that points at the wrong
  // feature is a wrong answer rather than a stale coordinate.
  //
  // The Chongqing anatomy found this out. Seven of its eight markers
  // agree with the stored percentages to the pixel, and the eighth is
  // 70 pixels away -- so the reader saw the number 3 twice, once on
  // the drawing and once on a marker in the wrong place.
  //
  // The drawing is read at runtime rather than baked into the page,
  // because it is served from the object store and can be replaced
  // without a deploy. A drawing that publishes nothing -- a
  // photograph, an SVG without markers -- leaves this empty and the
  // stored percentages are used exactly as before.
  const [drawingPercents, setDrawingPercents] = useState<
    { number: number; xPct: number; yPct: number }[]
  >([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  const legendId = useId();
  const dialogTitleId = useId();

  const active = parts.find((p) => p.id === selected) ?? parts[0];

  // ── The drawing's own markers, if it publishes any ────────────────
  //
  // Read once per drawing. The fetch is for an SVG -- a photograph
  // has nothing to read -- and a failure is not an error: the stored
  // percentages are the fallback, and the page works with them.
  useEffect(() => {
    let cancelled = false;

    if (!media.url || media.mimeType !== "image/svg+xml") {
      return;
    }

    fetch(media.url)
      .then((r) => (r.ok ? r.text() : ""))
      .then((text) => {
        if (cancelled || !text) {
          return;
        }
        const percents = readDrawingMarkerPercents(text);
        if (percents.length > 0) {
          setDrawingPercents(percents);
        }
      })
      .catch(() => {
        // A drawing that cannot be read is a drawing whose stored
        // positions are used. Nothing to do, and nothing to say.
      });

    return () => {
      cancelled = true;
    };
  }, [media.url, media.mimeType]);

  // ── Where the markers go ───────────────────────────────────────────
  //
  // Two steps, and the second one matters on a phone.
  //
  //   1. each part's position, as a fraction of the drawing's own
  //      content box (so letterboxing cannot move it);
  //   2. the ones that are too close together are separated, so two
  //      neighbouring parts do not end up with overlapping 44px
  //      targets. The separation is measured in CSS pixels, because
  //      the target size is in CSS pixels.
  //
  // The content box is needed in pixels for the second step, so the
  // drawing's size on the screen is carried alongside it.
  const placed = useMemo(() => {
    if (!box) {
      return {
        target: MARKER_TARGET_MIN_PX,
        interactive: false,
        markers: [] as Array<{
          part: DepthAnatomyPart;
          at: { left: number; top: number };
        }>,
      };
    }

    const stageWidth = box.stageWidth ?? 0;
    const stageHeight = box.stageHeight ?? 0;
    const drawingWidthPx = box.width * stageWidth;

    // THE PART'S POSITION.
    //
    // The drawing's own position when it publishes one for this
    // part; the stored position otherwise.
    //
    // The two are matched by NUMBER, because the number is what the
    // drawing prints on the drawing and what the record carries, and
    // the two agree on it by construction.
    const percentsByNumber = new Map(drawingPercents.map((d) => [d.number, d]));

    const raw = parts.map((part) => {
      const own = percentsByNumber.get(part.number);
      const xPct = own ? own.xPct : part.xPct;
      const yPct = own ? own.yPct : part.yPct;
      const at = markerPosition(box, xPct, yPct);
      return {
        part,
        at,
        px: {
          id: part.id,
          x: at.left * stageWidth,
          y: at.top * stageHeight,
        },
      };
    });

    // The separation needs the drawing's size in pixels. When it is
    // not known -- the element has no size yet -- the markers are
    // placed where the record says and are separated on the next
    // measurement, rather than at a guessed distance.
    if (!drawingWidthPx || !stageHeight) {
      return {
        target: MARKER_TARGET_MIN_PX,
        interactive: false,
        markers: raw.map(({ part, at }) => ({ part, at })),
      };
    }

    // THE PLAN.
    //
    // Whether the drawing's markers can be interactive buttons at
    // all, and at what size. On a phone the drawing is too small
    // for eight compliant targets, and the markers become an
    // ILLUSTRATION while the legend beside them carries the
    // interaction. See ../lib/markerSeparation.ts.
    const plan = planMarkers(raw.map((r) => r.px));
    const target = plan.target;
    const separated = separateMarkers(
      raw.map((r) => r.px),
      target + MARKER_CLEAR_SPACE_PX,
    );
    const byId = new Map(separated.map((s) => [s.id, s]));

    return {
      target,
      interactive: plan.interactive,
      markers: raw.map(({ part, at }) => {
        const moved = byId.get(part.id);
        if (!moved) return { part, at };
        return {
          part,
          at: {
            left: moved.x / stageWidth,
            top: moved.y / stageHeight,
          },
        };
      }),
    };
  }, [box, parts, drawingPercents]);

  // ── Measure the image's own box ───────────────────────────────────
  //
  // Two measurements, and both are needed:
  //
  //   1. the image's NATURAL shape — `naturalWidth`/`naturalHeight`,
  //      which is the drawing's true aspect and does not change with
  //      the layout;
  //   2. the ELEMENT's box — `getBoundingClientRect`, which is the
  //      letterboxed area.
  //
  // The content box is then the largest rectangle with the image's
  // aspect that fits inside the element's box. The markers are placed
  // as percentages of THAT.
  const measure = useCallback(() => {
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return;

    const rect = stage.getBoundingClientRect();
    const computed = computeImageBox(
      image.naturalWidth,
      image.naturalHeight,
      rect.width,
      rect.height,
    );
    // The shape is not known yet -- the image has not loaded, or the
    // element has no size. The markers are held back rather than
    // guessed: a marker that renders in the wrong place and then jumps
    // is worse than one that appears a moment later.
    //
    // The stage's size in pixels travels WITH the box, because the
    // separation needs it in CSS pixels and reading it out of the ref
    // inside a memo is a stale read: the memo would not know that the
    // stage had been resized.
    setBox(
      computed
        ? { ...computed, stageWidth: rect.width, stageHeight: rect.height }
        : null,
    );
  }, []);
  useEffect(() => {
    measure();
    const image = imageRef.current;
    if (!image) return;

    // The image's own load event fires once the shape is known; the
    // window listener catches every later resize, including the ones
    // the layout causes (a font loads, a scrollbar appears).
    image.addEventListener("load", measure);
    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measure())
        : null;
    if (observer && stageRef.current) observer.observe(stageRef.current);

    return () => {
      image.removeEventListener("load", measure);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [measure]);

  const select = useCallback((id: string) => {
    setSelected(id);
  }, []);

  const openDialog = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }, []);

  const closeDialog = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
    // Focus returns to the button that opened the dialog.
    openerRef.current?.focus();
  }, []);

  return (
    <section
      className="dish-content__section depth-section depth-section--anatomy"
      aria-labelledby={DISH_SECTION_IDS.anatomy}
    >
      <h2 id={DISH_SECTION_IDS.anatomy}>{heading}</h2>

      <div className="field-guide-anatomy">
        {/*
          THE DRAWING CELL.

          The picture and the AI caption are ONE grid cell. They were
          two siblings, and that was the bug: the caption occupied a
          cell of its own, which pushed the legend out of the first
          row and dropped it to the BOTTOM of the drawing -- most
          visibly with a 1:1 illustration, where the picture is as tall
          as the row and the legend fell a whole image-height down.

          So the picture and its caption share a cell, and the caption
          sits UNDER the picture inside it. The legend is in the
          second column of the FIRST row, level with the top of the
          drawing.
        */}
        <div className="field-guide-anatomy__cell">
          <div className="field-guide-anatomy__stage" ref={stageRef}>
            <img
              className="field-guide-anatomy__image"
              ref={imageRef}
              src={media.url}
              alt={media.altText ?? `The parts of ${dishName}`}
              width={media.width ?? undefined}
              height={media.height ?? undefined}
              loading="lazy"
            />

            {/* The markers. They are positioned inside the IMAGE's box,
                not the element's, so letterboxing cannot move them.

                And whether they are BUTTONS or INDICATORS is decided by
                the geometry, not by a guess. On a phone the drawing is
                too small for eight compliant touch targets, and a 20px
                dot that looks like a button but is not one is worse than
                no dot at all -- so there the markers are indicators and
                the LEGEND beside the drawing carries the interaction.

                See ../lib/markerSeparation.ts. */}
            {box && placed.markers ? (
              <div
                className="field-guide-anatomy__markers"
                data-interactive={placed.interactive ? "true" : "false"}
                style={
                  {
                    "--marker-target": `${placed.target ?? 24}px`,
                  } as React.CSSProperties
                }
              >
                {placed.markers.map(({ part, at }) =>
                  placed.interactive ? (
                    <button
                      key={part.id}
                      type="button"
                      className="field-guide-marker"
                      data-selected={
                        part.id === active?.id ? "true" : undefined
                      }
                      style={
                        {
                          "--marker-left": `${at.left * 100}%`,
                          "--marker-top": `${at.top * 100}%`,
                        } as React.CSSProperties
                      }
                      aria-label={`${part.number}. ${part.label}`}
                      aria-pressed={part.id === active?.id}
                      aria-controls={panelId}
                      onClick={() => select(part.id)}
                    >
                      <span
                        className="field-guide-marker__number"
                        aria-hidden="true"
                      >
                        {part.number}
                      </span>
                    </button>
                  ) : (
                    /* NOT A BUTTON.
                     *
                     * The drawing is too small here for the markers to be
                     * compliant touch targets. The marker still shows
                     * where the part is, and it still carries the part's
                     * name for a screen reader -- but it is not a
                     * control, so it is a span and not a button, and the
                     * legend beside the drawing is what a reader
                     * operates. */
                    <span
                      key={part.id}
                      className="field-guide-marker field-guide-marker--static"
                      style={
                        {
                          "--marker-left": `${at.left * 100}%`,
                          "--marker-top": `${at.top * 100}%`,
                        } as React.CSSProperties
                      }
                      role="img"
                      aria-label={`${part.number}. ${part.label}`}
                    >
                      <span
                        className="field-guide-marker__number"
                        aria-hidden="true"
                      >
                        {part.number}
                      </span>
                    </span>
                  ),
                )}
              </div>
            ) : null}
          </div>

          {/*
            THE VISIBLE AI CAPTION.

            It sits DIRECTLY UNDER THE PICTURE, not only inside the scope
            dialog. The dialog is where the reader goes looking for the
            detail; this is the thing they see without going looking for
            anything, and it is the first thing they read about the
            picture.

            It is a short line, not a paragraph: the reader needs to know
            the picture is an illustration, and the detail belongs in the
            dialog.

            It is ABSENT for a picture that is not an AI illustration. The
            hand-authored drawing and the photograph get no such line,
            because saying "this is not an AI illustration" on every dish
            would be noise.
          */}
          {media.aiIllustration ? (
            <p className="field-guide-anatomy__ai-note">
              An AI-generated illustration of {dishName}, not a photograph.
            </p>
          ) : null}
        </div>
        {/* The legend. It is the no-JS-readable half of the feature:
            it carries every part, with its number and its name, in
            static HTML, whatever the script does. */}
        <ol className="field-guide-anatomy__legend" id={legendId}>
          {parts.map((part) => (
            <li key={part.id} className="field-guide-legend__item">
              <button
                type="button"
                className="field-guide-legend__button"
                data-selected={part.id === active?.id ? "true" : undefined}
                aria-pressed={part.id === active?.id}
                aria-controls={panelId}
                onClick={() => select(part.id)}
              >
                <span className="field-guide-legend__number" aria-hidden="true">
                  {part.number}
                </span>
                <span className="field-guide-legend__label">{part.label}</span>
              </button>
            </li>
          ))}
        </ol>

        {/* The detail panel. One panel, synchronised with the selection. */}
        <section
          className="field-guide-anatomy__detail"
          id={panelId}
          aria-live="polite"
          aria-labelledby={`${panelId}-heading`}
        >
          {active ? (
            <AnatomyPartDetail part={active} headingId={`${panelId}-heading`} />
          ) : null}

          <button
            type="button"
            className="field-guide-anatomy__scope"
            ref={openerRef}
            onClick={openDialog}
          >
            Image &amp; scope
          </button>
        </section>
      </div>

      {/* The scope dialog: what the drawing is, and where it came from. */}
      <dialog
        className="field-guide-scope"
        ref={dialogRef}
        aria-labelledby={dialogTitleId}
        onClose={closeDialog}
        onCancel={closeDialog}
      >
        <h3 id={dialogTitleId}>Image &amp; scope</h3>
        {media.aiIllustration ? (
          <>
            {/*
              THE AI-ILLUSTRATION CAPTION.

              The reader is told, VISIBLY and IN WORDS, that this picture
              was generated by an AI -- not photographed, not drawn by a
              person. It is not a badge in the corner: it is the first
              thing in the dialog, because it is the fact that changes
              how the reader should read everything else in it.

              The scope sentence comes from the editor, and it says what
              the picture shows AND what it does not establish. It is
              shown even when the editor left it blank, so the reader is
              never left with a bare "AI-generated" and nothing else.
            */}
            <p className="field-guide-scope__ai">
              <strong>This is an AI-generated illustration</strong>
              {media.aiIllustration.provider && media.aiIllustration.model
                ? `, made with ${media.aiIllustration.provider} ${media.aiIllustration.model}`
                : ""}
              . It is an illustration of the dish as described, not a photograph
              of any one plate, and it is not evidence for a historical or venue
              claim.
            </p>
            {media.aiIllustration.scopeCaption ? (
              <p>{media.aiIllustration.scopeCaption}</p>
            ) : null}
            {media.aiIllustration.generatedAt ? (
              <p className="field-guide-scope__credit">
                Generated {media.aiIllustration.generatedAt.slice(0, 10)}
              </p>
            ) : null}
          </>
        ) : (
          <p>
            The drawing shows the parts of {dishName} as they are described by
            the sources below. It is a diagram, not a photograph: it shows where
            a part sits, not how it looks on any one plate.
          </p>
        )}
        {media.credit ? (
          <p className="field-guide-scope__credit">
            {media.credit}
            {media.license ? ` · ${media.license}` : null}
          </p>
        ) : null}
        <p>
          Every part carries its own source. Where the sources disagree, the
          page says so.
        </p>
        <button
          type="button"
          className="field-guide-scope__close"
          onClick={closeDialog}
        >
          Close
        </button>
      </dialog>
    </section>
  );
}

// ─── One part, in the detail panel ───────────────────────────────────

function AnatomyPartDetail({
  part,
  headingId,
}: {
  part: DepthAnatomyPart;
  headingId: string;
}) {
  return (
    <div className="field-guide-detail">
      <h3 id={headingId} className="field-guide-detail__heading">
        <span className="field-guide-detail__number" aria-hidden="true">
          {part.number}
        </span>
        {part.label}
      </h3>
      {part.labelZh ? (
        <p className="field-guide-detail__native">{part.labelZh}</p>
      ) : null}
      {part.whatItDoes ? (
        <p className="field-guide-detail__what">{part.whatItDoes}</p>
      ) : null}
      {part.citation ? (
        /* A DIV, not a paragraph: `CiteLine` renders a <p> of its own,
           and a <p> inside a <p> is invalid HTML — which the browser
           silently repairs by closing the outer one, and which React
           then reports as a hydration mismatch. The gate caught it. */
        <div className="field-guide-detail__foot">
          <Badge evidence={part.evidence} />
          <CiteLine citation={part.citation} />
        </div>
      ) : null}
    </div>
  );
}

// ─── The baseline, for a dish with no anatomy ────────────────────────

/**
 * What a dish with no drawing gets.
 *
 * It is the SHARED component stack, the same one the static dish page
 * renders when it has no anatomy at all. Before this, the two paths
 * rendered different headings, different notes and different lists --
 * so a dish that fell back through one looked different from a dish
 * that fell back through the other, and the two notes said different
 * things about the same situation.
 *
 * The decision is a function of the data -- there is no slug in this
 * file, and there must never be one.
 */
function AnatomyBaseline({
  dishName,
  description,
  ingredients,
  knownIngredientSlugs,
  hasDepthBundle,
}: {
  dishName: string;
  description?: string | null;
  ingredients?: readonly DishIngredient[];
  knownIngredientSlugs?: IngredientPageIndex;
  hasDepthBundle?: boolean;
}) {
  // The dish's own sentence, when the record carries one. It is the
  // only definition the site can vouch for, and it goes ABOVE the
  // stack: it describes the dish, while the stack describes what it is
  // made of.
  const lede =
    description && description.trim().length > 0 ? description.trim() : null;

  return (
    <>
      {lede ? (
        <p className="field-guide-baseline__description">{lede}</p>
      ) : null}
      <AnatomyComponentStack
        ingredients={ingredients ?? []}
        knownIngredientSlugs={knownIngredientSlugs}
        dishName={dishName}
        hasDepthBundle={hasDepthBundle}
        heading={`What is in ${dishName}`}
      />
    </>
  );
}
