# The laksa research record -- the second production depth bundle

The research that backs `docs/bundles/laksa.depth.yaml`, kept in the
repository so the evidence survives independently of the git-excluded
`.work/` tree.

## What is here

| file | what it is |
|---|---|
| `../laksa-source-sheet.md` | the delegated research sheet: 22 sources, 64 facts |
| `../laksa-source-ledger.json` | the machine-verified source ledger |
| `../laksa-captures/` | the 22 source captures, one per source-table row |
| `laksa-culture-rows.json` | **the full 41-row culture research pool** |

## The curation, and why the pool is kept

The research found **41** candidate culture rows for laksa. The shipped
bundle curates **10** of them.

This is the same shape as the Chongqing hot pot pilot: 28 research rows
in `depth-culture-rows.json`, 7 shipped. A reader opening
`/dishes/laksa` should find an encyclopedia entry, not a wall of
forty-one cards.

The remaining 31 rows stay in `laksa-culture-rows.json`. **A row that
is not shipped has not been disproved.** It is the research margin, and
keeping it means a later bundle can promote a row -- with its source,
its locator, its confidence and its evidence kind already attached --
without re-researching it.

Note that a row's `scope_note` in the pool is the **research** note, in
the research's own words. The shipped bundle rewrites every reader-facing
note for the reader. `scripts/lib/bundle_reader_text.py` refuses a
bundle whose reader-facing text carries research furniture, so the two
cannot be confused.

## Checking the bundle

```bash
python3 scripts/check-bundle-locators.py \
    --bundle docs/bundles/laksa.depth.yaml \
    --research docs/research-pilot-phase5/laksa-captures
```

Two things are proved:

1. every locator in the bundle resolves in the capture of the source it
   names -- the pointer points at something real;
2. no reader-facing field carries research furniture -- a research key,
   an internal identifier, a file extension, or a note about how the row
   was derived.

The second check is the same one the importer runs at parse time, so a
bundle that passes this gate cannot leak research furniture onto the
live page.

## The full rehearsal

```bash
bash scripts/rehearse-laksa.sh
```

Rebuilds a copy of live from the dump, then applies the bundle to it in
one transaction. The copy is rebuilt every time, so a failed apply
cannot leave half-written rows behind for the next run to find.
