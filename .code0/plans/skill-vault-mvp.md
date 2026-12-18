# Skill Vault MVP

## Context

The user wants one place to collect AI agent skills they plan to try and skills they already use, so they can find and reuse the full instructions later. The checkout's README currently contains an initialization placeholder.

## Goal

Build a personal MERN library for saving AI agent skills, organizing them by their best-fit category, and retrieving the full instructions when needed. A saved skill can link to its original Markdown and to its GitHub repository.

The proposed first release is a single-user app that runs locally. It supports manual paste and local Markdown import. Accounts, sharing, hosting, automated skill discovery, and installation into agent tools are outside this release.

## Approach

1. Set up a Node.js workspace. Add root `package.json`, the npm lockfile, `.gitignore`, and `.env.example` for repeatable setup and a configurable MongoDB connection. Add `server/package.json`, `server/src/app.js`, and `server/src/index.js` for the Express app and startup. Use loopback for local app access and keep the connection string in environment configuration.
2. Build the library API. Add `server/src/models/skill.js`, `server/src/routes/skills.js`, and `server/src/validation/skill.js`. Store the skill name, description, primary category, optional tags, status, and timestamps in MongoDB. Store the original Markdown as a BSON string on the skill document, preserving front matter, whitespace, and line endings. Accept two independent optional fields: `sourceUrl` for the Markdown source and `repositoryUrl` for the GitHub repository. Add create, read, update, and delete routes and list filtering by category and status. Search name, description, tags, and Markdown with case-insensitive literal matching for the first release. Start with Frontend, Backend, Copywriting, Content, and Other, and allow a custom category when saving. Use a normalized category value so casing differences do not create duplicate filters. Use Saved for Later and Used as manually set statuses.
3. Build the React web app. Add `client/package.json`, `client/index.html`, `client/vite.config.js`, `client/src/main.jsx`, `client/src/App.jsx`, `client/src/api.js`, `client/src/SkillForm.jsx`, and `client/src/styles.css`. Make the library the landing view, with search and category and status filters. Add a form for pasting instructions or loading a local `.md` file, including `SKILL.md`. Keep the Markdown intact, including any front matter. Add separate optional Markdown source and GitHub repository links to the form and show each supplied link in the detail view. Show the Markdown with Copy and Download actions and provide edit and delete controls. Include empty, loading, and failure states. Have the built app and API run from a single local server.
4. Verify and document setup. Add `server/test/skills.test.js` for focused request validation, retrieval, filtering, status changes, exact Markdown round trips, and round trips with either link or both links. Use an isolated test database for persistence checks. Replace the `README` placeholder with prerequisites, MongoDB configuration, setup commands, and the save-to-reuse workflow.

## Incremental commits

Commit each verified task as a focused change on `code0/skill-vault-mvp`. Include the files for that task and keep unrelated staged changes out of its commit.

## Risks and rollback

Treat saved instructions as inert text, validate request fields and search inputs, and allow only HTTP or HTTPS Markdown source links. Validate the repository link as an HTTPS GitHub repository URL, independent of the Markdown source URL. Keep sample configuration free of credentials and limit import size. A MongoDB connection is required for persistence and integration checks. Roll back by reverting the implementation commit or commits. Saved skill data can remain in the database for a later reinstall.

## Verification

Run `npm install` on a fresh checkout, then `npm test` with a test MongoDB connection and `npm run build`. Run `npm start` for a browser check. Save one skill by pasting and a second by importing a Markdown file, assign them to different categories, and set one to Used. Find each by search and filters, reload to confirm persistence, and check that Copy and Download preserve the original Markdown. Save a skill with both links and confirm each link opens its own destination after reload. Verify a skill can have either link on its own and that a GitHub Markdown file URL is rejected as a repository URL. Edit a record and confirm deletion removes it from the library. Check the app at a narrow viewport and confirm a keyboard user can reach the library and form actions.
