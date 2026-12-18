# Skill Vault

AI agent skills are easy to collect and hard to find again. Skill Vault gives you one place to save them, keep the original Markdown, and find the instructions when you need them.

[Open the live demo](https://skill-vault-nine.vercel.app/)

## Features

- Paste instructions, upload a Markdown file, or import `SKILL.md` files from a public GitHub repository.
- Preview GitHub files before importing one or several. Repeat imports skip files already saved in your library.
- Search instructions, names, descriptions, and tags. Filter by category or by **Saved for Later** and **Used**.
- Edit, delete, copy, or download a skill. GitHub imports keep a repository link and a link to the exact revision of the source file.

## How it works

React, TypeScript, and Vite power the frontend. The UI calls an Express API on Node.js. Better Auth handles sign-in, Zod validates requests, and Mongoose reads and writes MongoDB. Express serves the built frontend locally. On Vercel, the static frontend and API share the same domain.

MongoDB stores the original Markdown and metadata in `skills`. A GitHub import also points to a `repositories` record and stores the file path. A unique index on account, repository, and path prevents duplicate imports. The API uses the signed-in account ID to scope every skill query and import.

## Run locally

You’ll need Node.js 24, npm, and a running MongoDB instance or Atlas cluster.

1. Run `npm ci` in the project root.
2. Copy [`.env.example`](.env.example) to `.env`. Set `MONGODB_URI`, `SKILL_VAULT_OWNER_EMAIL`, and a random `BETTER_AUTH_SECRET` of at least 32 characters. Keep the default `BETTER_AUTH_URL` for `http://127.0.0.1:3000`, or match it to your local origin if you change the port.
3. Run `npm run setup-owner` and choose a password in the terminal. For a separate review account, set `SKILL_VAULT_JUDGE_EMAIL` and run `npm run setup-judge`. Each account has its own library.
4. Run `npm run build`, then `npm start`. Open [localhost](http://127.0.0.1:3000) and sign in.

To generate a signing secret, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

For Vercel, use the repository root and set the same app variables in the deployment environment. Set `BETTER_AUTH_URL` to the public HTTPS origin and make sure the deployment can reach Atlas. Open `/api/health` after deploying. The review account must be created in the database used by the deployment.

## Checks

- `npm run lint` checks the code.
- `npm test` runs the automated tests. Set `TEST_MONGODB_URI` in your terminal to include the HTTP and persistence tests against a disposable test database.
- `npm run build` checks TypeScript and creates the production bundle.

## Screenshots

Screenshots use a local demo account and sample data.

**Skill library**

![Skill library with search and filters](docs/screenshots/library.jpg)

**Skill details**

![Saved skill with its Markdown and download controls](docs/screenshots/skill-details.jpg)

**GitHub import**

![GitHub scan results and a Markdown preview](docs/screenshots/github-import.jpg)

## Limits

- GitHub imports read the default branch of public repositories and are subject to GitHub API rate limits.
- Markdown files must be UTF-8 and at most 512 KiB. A file with malformed front matter can still be previewed with fallback metadata.
- Accounts have separate libraries. Browser sign-up is disabled.
