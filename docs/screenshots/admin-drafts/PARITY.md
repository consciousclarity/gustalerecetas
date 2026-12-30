# Parity: the admin page for drafts

Admin only. No public page changes.

| Part | Built from | New |
|---|---|---|
| Frame, side bar, breadcrumbs | `AdminLayout.astro` | no |
| Text editor | `AdminDishEditorLoader` | no |
| Picture upload and markers | `AdminIllustrationEditor` | no |
| "Publish" box | `a-btn`, tokens of `admin.css` | `.a-publish`, `.a-draft` |

States: loading, no dish named, not signed in, draft, asking, publishing,
published, error. Checked at 390 px and 1440 px (`draft-390.png`,
`draft-1440.png`, `publish-ask-390.png`); no sideways scroll at 390 px.
