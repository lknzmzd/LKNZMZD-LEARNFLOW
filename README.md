# LKNZMZD LearnFlow

**v0.2.0** · Write flashcards from your own notes and practice the cards due for review. The site runs in the browser with no account, backend or external runtime dependencies.

**[Set up Cloudflare Pages for learnflow.lknzmzd.com](docs/CLOUDFLARE.md)** · [Product notes](docs/PRODUCT.md) · [Study guide source](guide/index.html)

## What ships

| Path | What you can do |
| --- | --- |
| `/` | Try four astronomy flashcards without writing to your library. |
| `/study/` | Organize notes by subject and topic. Create, edit, move, search, filter and delete cards. |
| `/study/#review` | Recall each answer, check the source, then choose a rating and see when the card returns. |
| `/study/#history` | Inspect recent sessions, rating counts and the cards reviewed. |
| `/guide/` | Learn the workflow, scheduling rules and backup procedure. |

On first use, select **Add source** or **Try 4 example cards**. The second action adds an editable example collection to an empty workspace. The homepage demo is separate.

## Cloudflare Pages

Connect the GitHub repository to Pages when ready. Select production branch `main`, framework **None**, build command `npm run build` and output directory `dist`. Leave the root at the repository root. The build runs tests and copies an explicit list of static files. No API keys, deploy command, running Node server or database are needed.

The intended production address is `https://learnflow.lknzmzd.com`. This repository does not create a Cloudflare project, DNS record or certificate. Follow the [deployment and verification guide](docs/CLOUDFLARE.md) for the one-time setup.

## Run or test locally

Use Node.js 20 or newer. The Pages build selects Node 22 through `.node-version`. There are no packages to install.

| Command | Result |
| --- | --- |
| `npm start` | Serve the site at [127.0.0.1:4173](http://127.0.0.1:4173/). |
| `npm test` | Run domain, migration, storage and static output tests. |
| `npm run build` | Test and generate a clean `dist/` directory. Only its contents are public. |
| `npm run test:browser` | Start an isolated test server. Open [127.0.0.1:4174](http://127.0.0.1:4174/) in Chrome and wait for the results. Stop with Ctrl+C. |

The browser suite uses a temporary copy of the build, a fresh test storage key and same-origin test frames. It exercises the real UI, file contents and file picker input with synthetic data. It does not write to the normal workspace. The public site disallows framing. After deployment, check the real download and file picker on the devices you use.

## Data and upgrades

Study data lives in local storage, scoped to one browser profile and site address. There is no cross-device synchronization. **Backups → Download backup** exports a plain-text JSON file. Keep it private and outside Git. To import, select that file under **Backups**, check the counts, confirm replacement and select **Replace workspace**. Save a copy of the current destination first. Restore replaces the whole workspace.

- v0.1 data is read from the original key on the same origin. The first successful edit writes schema v2. Counts and due dates are retained. Individual v0.1 session times were never recorded.
- When moving from local development to the custom domain, open v0.2 at your original address first and export a backup there.
- Deletion removes the selected material and related history. Clearing browser data also removes the workspace. There is no server copy to recover it from.
- Local storage and backups are unencrypted. Use one editing tab and avoid sensitive information. Device quotas may be lower than the 16 MiB import limit.

This release accepts manually entered text and learner-authored cards. There is no PDF ingestion, AI generation, or cloud account system.
