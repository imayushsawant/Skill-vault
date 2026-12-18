# Skill Vault

Skill Vault is a local library for AI agent skills. Paste instructions, import a Markdown file, or choose skills from a public GitHub repository. MongoDB stores the original Markdown alongside the skill details.

## Setup

You need Node.js 24 with npm and a running MongoDB instance. The app and API run together on loopback.

1. Run `npm install` from the project folder.
2. Copy `.env.example` to `.env` in the project folder and fill in the settings below.
3. Run `npm run setup-owner` in an interactive terminal. The script creates the account for `SKILL_VAULT_OWNER_EMAIL` and prompts for its password. Keep `.env` and the password private.
4. Run `npm run build`, then `npm start`. Open [Skill Vault](http://127.0.0.1:3000) and sign in with the owner email and password. If you changed the port, open the value of `BETTER_AUTH_URL` instead.

| Setting | Value |
| --- | --- |
| `MONGODB_URI` | The MongoDB connection URI, including the app database name. The local default is `mongodb://127.0.0.1:27017/skill-vault`. |
| `PORT` | Local HTTP port. Defaults to `3000`. |
| `BETTER_AUTH_URL` | The same origin you open in the browser, such as `http://127.0.0.1:3000`. Match the configured port. |
| `BETTER_AUTH_SECRET` | A random signing secret of at least 32 characters. |
| `SKILL_VAULT_OWNER_EMAIL` | The email address of the owner account. |
| `SKILL_VAULT_JUDGE_EMAIL` | Optional second account email for judging. Use a different address from the owner's. |

Generate a signing secret in your terminal and copy it into `.env`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## Deploy to Vercel

1. Set the Vercel project’s Root Directory to the repository root. The root `vercel.json` configures the Vite build and routes `/api/*` to the Express function.
2. Set `MONGODB_URI`, `BETTER_AUTH_SECRET`, and `SKILL_VAULT_OWNER_EMAIL` in the Vercel environment you are deploying to. Set `SKILL_VAULT_JUDGE_EMAIL` if you need judge access.
3. Set `BETTER_AUTH_URL` to the HTTPS origin you will open in your browser, such as `https://your-project.vercel.app`. Use the appropriate origin for each deployment environment.
4. If the owner or judge account still needs to be created, run the corresponding setup command locally with `.env` pointing to the same Atlas database and using the same account email as the deployment.
5. Deploy the updated code and open `/api/health` on the deployment. It should return `{"status":"ok"}`. Then open the homepage and sign in.

## Judge access

1. Set `SKILL_VAULT_JUDGE_EMAIL` in `.env`.
2. Run `npm run setup-judge` in an interactive terminal and choose a separate password for the judge.
3. Restart the app with `npm start` to load the new email. The judge signs in through the same page and starts with an empty library. Use separate browser profiles if both accounts need to stay signed in on the same machine.

Each account can access only the skills and GitHub imports it saves. To disable judge access, clear `SKILL_VAULT_JUDGE_EMAIL` and restart the app.

## Save and reuse skills

- Choose **New skill** to paste Markdown or select **Import .md** to load a local UTF-8 Markdown file. Set a category and status, and optionally add tags and separate links to the original Markdown and GitHub repository.
- Choose **Import from GitHub**, enter the URL of a public repository, and select **Find skills**. Skill Vault looks for `SKILL.md` on the default branch. Open a result on GitHub, preview its instructions and metadata, or select the files you want and import them. Preview lets you edit the name, description, and category before saving. A file already saved from the same repository path keeps its local edits.
- Search names, descriptions, tags, or instructions. Filter by category and by **Saved for Later** or **Used**. Open a saved skill to edit or delete it, visit either source link, copy the Markdown, or download it.

Markdown files are limited to 512 KiB. GitHub scans use the public API and may need to be retried if GitHub rate-limits requests.

## Verification

Run `npm test` for the local tests. To include MongoDB-backed HTTP integration tests, provide `TEST_MONGODB_URI` in the terminal environment, then run `npm test` again. Use a MongoDB instance dedicated to testing. The integration test creates a uniquely named database for its fixtures and drops that database when it finishes. GitHub responses in the integration test come from fixtures.

After `npm run build` and `npm start`, check the app in a browser.

1. Sign in, paste a skill, and save a second skill from a local `.md` file. Assign different categories and mark one **Used**. Search, filter, and reload to confirm both records persist.
2. Open a skill with both links. Check the destinations and compare **Copy** and **Download** with the original Markdown. Edit a skill, delete it, and confirm it disappears.
3. Scan a public repository with several `SKILL.md` files, preview one, and import a subset. Confirm the skills share a repository link and have distinct source links. Rescan and confirm a saved file is marked **Already saved**.
4. At a narrow viewport, use Tab to reach the filters, editor and import actions. Sign out and confirm the sign-in screen returns.
