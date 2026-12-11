# Research: which restaurant kinds serve each dish (for "Find it near you")

**Assigned to: geekobot Hermes.** Claude does not edit this branch until
geekobot hands it back.

## Why
On 2026-12-11 every one of the 121 dishes with a map point was searched at
its home location against the live API (local OSM data, 2,933,086 places).

| results at home | dishes |
|---|---|
| 20 (full list) | 21 |
| 5–19 | 28 |
| 1–4 | 34 |
| **0** | **38** |

Examples: butter chicken in Delhi, risotto alla Milanese in Milan, tabbouleh in
Beirut and doro wat in Addis Ababa all find **nothing**, while dozens of
`indian`, `italian`, `lebanese` and `ethiopian` places lie within 5 km.

The cause is a deliberate rule: a place matches by its **name**, or by a
cuisine tag that **a person has linked to that dish** (`CURATED_CUISINES` in
`apps/api/src/lib/nearby/terms.ts`). The dish's country is never enough on
its own. Only 8 dishes have a link today. This file is where the links come
from.

## The task
`cuisine-links-2026-12-11.csv` has one row per weak dish (72 rows), with
the OSM `cuisine=` values actually found within 5 km of the dish's home
point and their counts. For each row fill in:

- **verdict_tags**: OSM `cuisine=` values, separated by `;`, where **a
  typical restaurant of that kind commonly serves this dish**. Not "might",
  not "is from the same country". Prefer the narrowest true tag:
  `south_indian` for masala dosa rather than `indian`; `sichuan` for
  mapo tofu. Use values that exist on <https://taginfo.openstreetmap.org/keys/cuisine#values>,
  not only those in the count column. Leave the cell **empty** when no
  restaurant kind reliably serves it. Empty is a valid, useful answer.
- **match_kind**: `exact` only when the tag *is* the dish (`cuisine=ramen`
  for ramen, `cuisine=pho` for pho); otherwise `cuisine` (same kind of
  food, shown to users as "same kind of food — ask before you go").
- **reason**: one short sentence, in your own words.
- **source_url**: one source that supports the claim (a menu survey, a
  food reference, a cuisine overview). Not a single restaurant's menu.

Flag in **reason** any row whose home point looks wrong (for example
`hamburger-american` sits in the middle of Kansas with 0 places in 5 km;
`rendang` is far from Padang). Do not fix dish data here: that is content
work for the other Hermes.

## Rules
- Do not edit anything outside `docs/nearby/research/` on this branch.
- No live writes: this is research only.
- When done, push this branch and tell Alejandro. Claude then turns the
  verdicts into `CURATED_CUISINES` entries with tests, re-runs the audit,
  and opens the PR.

Data: © OpenStreetMap contributors, ODbL 1.0 (counts derived from the
`nearby-data` build of 2026-12-11).
