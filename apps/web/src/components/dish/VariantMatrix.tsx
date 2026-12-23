/**
 * THE REGIONAL VARIANTS, COMPARED IN ONE TABLE.
 *
 * It replaces the divergence cards and the stacked "How {dish} is prepared"
 * tabs, which described the same forms twice. One row per form. A column
 * appears only when at least two forms fill it, because a column with one
 * value compares nothing.
 *
 * Below 900 px each row is a block and each cell carries its column's name.
 */
import type { ChapterBeat, DishChapters } from "../../lib/editorial/chapters";
import { CiteMark, ExceptionTag } from "./Cite";

type Row = DishChapters<ChapterBeat>["craft"]["rows"][number];

const COLUMNS: readonly {
  key: "base" | "carries" | "palate";
  label: string;
}[] = [
  { key: "base", label: "Base" },
  { key: "carries", label: "Carries" },
  { key: "palate", label: "On the palate" },
];

export default function VariantMatrix({
  rows,
  dishName,
}: {
  rows: readonly Row[];
  dishName: string;
}) {
  if (rows.length === 0) return null;
  const columns = COLUMNS.filter(
    ({ key }) => rows.filter((r) => r[key]?.trim()).length >= 2,
  );

  return (
    <div>
      <table className="dp-matrix__table" aria-label={`Forms of ${dishName}`}>
        <thead>
          <tr>
            <th scope="col">Form</th>
            <th scope="col">What sets it apart</th>
            {columns.map((c) => (
              <th scope="col" key={c.key}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.key} id={`form-${i + 1}`}>
              <th scope="row" className="dp-matrix__form">
                {row.href ? (
                  <a className="dp-matrix__link" href={row.href}>
                    {row.name}
                  </a>
                ) : (
                  row.name
                )}
                {row.nameLocal ? (
                  <span className="dp-matrix__local">{row.nameLocal}</span>
                ) : null}
                {row.place ? (
                  <span className="dp-matrix__place">{row.place}</span>
                ) : null}
                <ExceptionTag badge={row.badge} />
              </th>
              <td data-label="What sets it apart">
                {row.differs}
                <CiteMark numbers={row.numbers} />
                {row.additions.map((text) => (
                  <span className="dp-matrix__addition" key={text}>
                    {text}
                  </span>
                ))}
                {row.more.length > 0 ? (
                  <details className="dp-more">
                    <summary className="dp-more__summary">
                      More on this form
                    </summary>
                    <dl className="dp-more__list">
                      {row.more.map((m) => (
                        <div key={`${m.label} ${m.text}`}>
                          <dt>{m.label}</dt>
                          <dd>{m.text}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                ) : null}
              </td>
              {columns.map((c) => (
                <td
                  key={c.key}
                  data-label={c.label}
                  className={row[c.key] ? undefined : "dp-matrix__empty"}
                >
                  {row[c.key] ?? (
                    <>
                      <span aria-hidden="true">–</span>
                      <span className="dp-cite__sr">Not recorded</span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
