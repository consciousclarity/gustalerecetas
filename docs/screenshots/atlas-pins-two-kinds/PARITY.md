# Two kinds of map pin: parity table

Owner's decision of 30 December 2026. "Before" was read from gustale.com on that day, "After" from a build of this branch with the live data, at 390 and 1440 px.

| Requirement | Before | After | Verdict |
| --- | --- | --- | --- |
| Solid pin when a source names a town or region | One dark pin for every place, region or country | Solid for Chongqing, Goa, Quebec, Sichuan, West Sumatra | matches |
| Hollow pin when the sources name only the country | The same dark pin | A hollow ring | matches |
| A mark stands in its place | Spain, Cuba and Venezuela on Lima, the United States on Hong Kong, Algeria on Tunis, Chile on Buenos Aires | Every country at its own label point, every region at its centre | matches |
| The key explains both | "Documented origin" | "Town or region" and "Country only" | matches |
| Dish page: a pin for a sourced region | Never drawn: the code looked for a status the data does not use | Drawn on chongqing-hot-pot, dan-dan-noodles, mapo-tofu, poutine, rendang, vindaloo | matches |
| Dish page: the map draws the listed places | Only the stored origin country (bulgur: Lebanon, the list says Syria) | The list's places (bulgur: Syria; arroz con pollo: four countries) | matches |
| Dish page: "Country only" in words | Nothing | One line under the map | matches |
| Dish page: a hollow ring | None | None. The country is shaded whole, and a ring in Sumatra would read as a spot for soto ayam | deviates, on purpose |
| No sideways scroll | 390/390, 1440/1440 | 390/390, 1440/1440 | matches |
| Tokens only | yes | yes (`check-design-css.mjs`) | matches |
