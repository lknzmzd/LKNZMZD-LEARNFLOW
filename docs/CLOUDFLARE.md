# Deploy LearnFlow to Cloudflare Pages

The target address is **learnflow.lknzmzd.com**. The repository builds a static site. Configure Pages once in the dashboard. Future successful builds from `main` can go live automatically. No PowerShell or private server is needed to publish.

## 1. Connect the repository

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com/) and select the account that manages `lknzmzd.com`.
2. Go to **Workers & Pages** and choose **Create application**. Follow the **Pages** link at the bottom, sometimes shown as **Get started** or **Continue to Pages**.
3. Choose **Import an existing Git repository**, then **GitHub**. Authorize access to **lknzmzd/LKNZMZD-LEARNFLOW**. If the repository is missing, check the GitHub App's selected repository permissions.
4. Choose the [LearnFlow repository](https://github.com/lknzmzd/LKNZMZD-LEARNFLOW) and begin setup. If the form asks for a Worker deploy command, return to the Pages Git import flow.

## 2. Enter the build settings

| Setting | Value |
| --- | --- |
| Project name | `lknzmzd-learnflow` if available, or another available name |
| Production branch | `main` |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | Leave blank for the repository root |
| Environment variables and secrets | None required |
| Automatic production deployments | Enabled |

Select **Save and Deploy**. Cloudflare installs the pinned PDF.js dependency from the lockfile. The build runs the Node tests and writes the public files into `dist/`. The build log should end with a count of the static files. The repository supplies a Node version file. The Node process stops when the build finishes.

Use the actual `*.pages.dev` URL shown in your project to check the homepage, **Open workspace** and **Study guide**. Use example data here. Your library on this temporary hostname is separate from the final domain.

## 3. Attach learnflow.lknzmzd.com

1. In this Pages project, open **Custom domains** and select **Set up a custom domain**.
2. Enter `learnflow.lknzmzd.com` and continue. Associate the hostname with the project before manually creating any DNS record. A CNAME alone can produce a 522 error.
3. If the zone is managed by Cloudflare in this account, review the proposed DNS change and confirm the `learnflow` record. Cloudflare can create the CNAME for you. If DNS is hosted elsewhere, create a CNAME named `learnflow` there and point it to your assigned Pages hostname without a protocol or path.
4. If the hostname is already in use, identify the existing service before changing anything. Leave the root, `www` and other subdomains alone.
5. Wait for the custom domain to become active and HTTPS to work. Use the custom domain as your normal study address.

## 4. Check the production deployment

Run these checks in a fresh browser profile with disposable notes. The restore check replaces the contents of that profile’s LearnFlow workspace.

| Address or action | Expected result |
| --- | --- |
| `https://learnflow.lknzmzd.com/` | The astronomy example flips and both arrows work. |
| `https://learnflow.lknzmzd.com/guide/` | Guide sections and links to the workspace work on direct load. |
| `https://learnflow.lknzmzd.com/study/` | Create a source and a card. Reload and verify they remain. |
| Import a PDF in **Library** | Verify extraction, preview a page, save it and create a referenced card. |
| Select **Review** | Reveal an answer and rate it. Check the new due time in the library and the entry in **History**. |
| Select **Backups** | Download a JSON file. Remove the disposable source, select the file and verify the preview counts before confirming. Reload and check the card and history. |
| Open `/missing-page` and `/package.json` | Both return HTTP 404 with the LearnFlow error page. |
| Inspect the deployment | The production deployment shows the intended GitHub commit. No personal data should be committed to Git. |

## Moving a library from another address

The host, protocol, port and browser profile matter. For example, `127.0.0.1`, `localhost`, Pages preview addresses and the custom domain have independent storage.

1. Open v0.3 at the same address where you studied before. For v0.1 local users, update the local code and keep the original browser, host and port.
2. Open **Backups → Download backup**. Store the file somewhere private.
3. Open the final HTTPS address and enter the workspace. If you already have data there, export it separately first.
4. Under **Backups**, choose the file, check the counts, acknowledge the replacement and select **Replace workspace**. There is no automatic merge.

## Updates, troubleshooting and recovery

- **Updates** — Keep automatic deployments enabled for `main` under **Settings → Build → Branch control**. Pushes to other branches may create separate previews. Check the production commit in **Deployments**.
- **Build failure** — Check the first failing test or build error. Verify the root is blank, the build command is `npm run build` and the output is `dist`. Remove incompatible Node version overrides. The repository selects Node 22.
- **Blank workspace or failed scripts** — Check the production deployment includes `src/app.mjs`, and that the browser receives JavaScript, not a fallback HTML page. Do not add a blanket rewrite to `index.html`. Avoid custom cache rules that keep old HTML or scripts around.
- **Domain pending or error 522** — Verify the hostname appears under this project's custom domains and that the DNS record targets the hostname displayed by this project.
- **Missing notes** — Check the exact site address and profile before clearing anything. Use the original address to export. The hosting service has no copy of study data.
- **Rollback** — For a deployment problem, open **Deployments**, choose a previous working production build and use its rollback action. Correct the Git branch before the next deployment. Rolling back site files cannot roll back browser data. v0.1 and v0.2 cannot read a v0.3 workspace.

## Cloudflare references

- [Git integration and project setup](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [build image versions](https://developers.cloudflare.com/pages/configuration/build-image/)
- [Custom domains and DNS](https://developers.cloudflare.com/pages/configuration/custom-domains/)
- [Production and preview branch controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)
- [Static file routing](https://developers.cloudflare.com/pages/configuration/serving-pages/) and [response headers](https://developers.cloudflare.com/pages/configuration/headers/)
- [Rollback procedure](https://developers.cloudflare.com/pages/configuration/rollbacks/)
