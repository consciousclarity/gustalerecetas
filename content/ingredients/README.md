# The pages of the ingredients

One file for each ingredient: `<slug>.yaml`. It is the checked page, shorter than the research and in Gustale's words.
`places.yaml` says where the places of the journeys stand on the map.

The research with its quotes and saved sources stays in the private repository. The way to the site:

1. `cd apps/api && npx tsx scripts/ingredient-pages.ts draft STATE garlic` writes a first version. `STATE` is a checkout
   of `gustale-state`. What a person must decide says `TODO`.
2. **The second reading.** Read every step of the journey and every fact against the saved source, not against the
   research file. Leave out what the source does not say. Then set `checkedOn` to the day.
3. `... check STATE garlic` compares the page with the research: no new source, no new name, no step that is more certain
   than it was, no arrow that no source gives.
4. `... build gus-NNN garlic eggplant` writes one data migration with its rollback and registers it. Put it into a pull
   request. It goes live by `docs/RULES.md` Rule 1, with `approved-live` and the merge.

A page goes live only with its drawing (`apps/web/src/assets/ingredients/`). A page that is live already cannot be built a
second time yet.
