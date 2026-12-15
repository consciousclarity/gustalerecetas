# Review of the cuisine-link research (2026-12-15)

geekobot Hermes researched 72 dishes (verdicts in `cuisine-links-2026-12-11.csv`,
one reason and one source per row). Claude reviewed every row before it became
`CURATED_CUISINES` in `apps/api/src/lib/nearby/terms.ts`. The rule both followed:
a tag is listed only where **a typical place of that kind commonly serves the dish**.

**54 of 72 rows changed.** The research got the kitchen right
in almost every row; the changes remove tags that would put wrong places on
the list, and add narrower tags that exist in the data.

## Why tags were dropped

- **A menu category, not a kitchen:** dessert, cake, ice_cream, bubble_tea,
  breakfast, chicken, rice, soup, fast_food, grill, vegetarian, salad, snack,
  pastry, bakery, seafood, fish, steak_house, noodle. With these, menemen would
  match every breakfast café and halo-halo every bubble-tea shop.
- **`curry`:** in the OSM data it is mostly Japanese curry houses, which do not
  serve vindaloo or chicken tikka masala.
- **Wrong region or wrong fact:** `south_american` on three Filipino dishes;
  `sundanese`/`balinese` on rendang and nasi padang (Minangkabau food); `mexican`
  on tostones; plain `chinese` on arroz con pollo and lomo saltado (lomo saltado
  gets `chifa`, the Peruvian-Chinese kitchen, instead); Peking duck is Beijing's
  dish, not Cantonese; risotto is not `pasta`; Greek moussaka is a different dish
  from the Levantine and Turkish ones.
- **Broad, dropped where it adds noise:** `latin_american` (kept only for arroz
  con pollo), `south_american`, `african`, `middle_eastern` (kept only for the
  Levantine mezze dishes and shakshuka).
- **South Indian dishes keep only `south_indian`**, as the research's own reason
  says: a general Indian restaurant rarely makes dosa or idli.

## Why tags were added

- **`exact` where the tag IS the dish:** congee, couscous, samosa, tagine,
  xiaolongbao, poutine, peking_duck, schnitzel, chicken_rice, burger.
- **Narrower kitchens that exist in the data:** punjabi, biryani, chifa,
  minangkabau, ghanaian, algerian, armenian, cuban, dominican, goan, malaysian,
  taqueria, beijing, shanghainese, quebecois.

Every tag kept occurs at least once in the world data (2,933,086 places).

## Row by row

| dish | published | dropped | added |
|---|---|---|---|
| adobo-filipino | yes | south_american | — |
| aloo-gobi | yes | — | punjabi |
| anticuchos | no | ceviche, grill, south_american | — |
| arroz-con-pollo | yes | chinese, south_american | — |
| bacalhau-a-bras | yes | seafood, fish | — |
| bandeja-paisa | yes | latin_american, south_american | — |
| biryani-hyderabadi | yes | — | biryani |
| boeuf-bourguignon | yes | steak_house | — |
| bulgur | yes | middle_eastern | — |
| butter-chicken | yes | — | punjabi |
| cacio-e-pepe | yes | pasta | — |
| chicken-tikka-masala | yes | curry | — |
| chole-bhature | yes | — | punjabi |
| choripan | no | latin_american, south_american | — |
| chow-mein | yes | noodle | — |
| congee | yes | chinese | — |
| couscous | no | — | algerian |
| dolma | no | middle_eastern, kebab | armenian |
| dosa | no | indian | — |
| fattoush | no | salad | — |
| feijoada | no | portuguese, latin_american | — |
| focaccia | no | bakery | — |
| gado-gado | yes | vegetarian | — |
| gazpacho | no | soup | tapas |
| hainanese-chicken-rice | yes | chinese | malaysian |
| halo-halo | yes | dessert, ice_cream, bubble_tea | — |
| humita | no | latin_american, south_american | — |
| idli | no | indian | — |
| jollof-rice | yes | african | ghanaian |
| kare-kare | yes | south_american | — |
| lomo-saltado | yes | chinese, latin_american, south_american | chifa |
| mansaf | no | middle_eastern | — |
| masala-dosa | yes | indian | — |
| menemen | yes | breakfast | — |
| moussaka-levant | yes | middle_eastern, greek | — |
| musakka-turkish | yes | greek, middle_eastern, lebanese | — |
| nasi-padang | yes | indonesian, sundanese | minangkabau |
| palak-paneer | yes | — | punjabi |
| peking-duck | yes | cantonese, chinese | peking_duck, beijing |
| poutine | yes | fast_food | quebecois, poutine |
| rendang | yes | balinese, sundanese | minangkabau |
| risotto-alla-milanese | yes | pasta | — |
| samosa | no | snack | — |
| sate-lilit | yes | indonesian, sundanese, satay | — |
| shakshuka | yes | levantine, breakfast | — |
| sinigang | no | south_american | — |
| soto-ayam | yes | chicken, rice | javanese |
| tacos-al-pastor | yes | — | taqueria |
| tarte-tatin | yes | dessert, pastry | — |
| tiramisu | no | dessert, cake | — |
| tostones | no | latin_american, mexican | cuban, dominican |
| vada | yes | indian | — |
| vindaloo | yes | curry | goan |
| xiaolongbao | yes | chinese | shanghai, shanghainese |

## Flagged for the content Hermes (not changed here)

- `hamburger-american`: its map point is the middle of Kansas (39.83, -98.58),
  with no eating place within 5 km, so it can never find anything at home.
- `rendang`: its map point is rural West Sumatra, ~35 km from Padang.
