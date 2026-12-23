/**
 * CHAPTER 4, THE SECOND HALF: related dishes, recipes and the ways on.
 *
 * The three share one rule, so they are computed together: a dish the page
 * already shows is not offered again under "Continue exploring".
 */
import { DISH_SECTION_IDS } from "../../lib/dishSections";
import { DISH_CHAPTER_STRINGS as T } from "../../lib/dishStrings";
import {
  ConnectionsBody,
  ExploreBody,
  RecipesBody,
  type Step5Input,
  useStep5Data,
} from "./DishStep5";
import SectionShell from "./SectionShell";

export default function KinshipBody(props: Step5Input) {
  const data = useStep5Data(props);
  return (
    <>
      <SectionShell
        id={DISH_SECTION_IDS.connections}
        title={T.connections}
        level={3}
        className="dp-part dish-connections-block"
      >
        <ConnectionsBody data={data} headingId={DISH_SECTION_IDS.connections} />
      </SectionShell>
      <SectionShell
        id={DISH_SECTION_IDS.recipes}
        title={T.recipes}
        level={3}
        density={data.recipes.length > 0 ? "rich" : "empty"}
        className="dp-part dish-recipes-block dp-recipes"
      >
        <RecipesBody
          data={data}
          headingId={DISH_SECTION_IDS.recipes}
          browseHref="/recipes"
        />
      </SectionShell>
      <ExploreBody data={data} headingId="continue-exploring-heading" />
    </>
  );
}
