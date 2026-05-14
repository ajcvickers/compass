@AGENTS.md

## Development Workflow

**First-time setup:** `npm run bootstrap` — installs all dependencies and compiles all 58 packages.

**Run the app:** `npm run start` — starts the Electron desktop app with webpack HMR.

**Run the web version:** `npm run start-web` — starts the browser-based version.

**Switching runtimes:** If you run tests after running the Electron app (or vice versa), native modules must be recompiled:

- `npm run electron-rebuild` — recompile for Electron
- `npm run node-rebuild` — recompile for Node.js

## Monorepo Structure

Packages live under `packages/` and shared configs under `configs/`. The main app is `packages/compass`; feature plugins are individual packages (e.g. `packages/compass-aggregations`).

Run a script in a specific package:

```sh
npm run <script> --workspace=@mongodb-js/<package-name>
# or
lerna run <script> --scope=@mongodb-js/<package-name>
```

Run tests for a specific file:

```sh
npm test -w @mongodb-js/<package-name> src/path/to/file.spec.ts
```

Filter tests by description:

```sh
npm test -- --grep="pattern"
```

## Commits and PRs

Follow `COMMIT_MESSAGES.md`: use `type(scope): description` conventional commits format. Append COMPASS ticket numbers to PR titles when one exists (e.g. `feat(ai): enable prompt storage COMPASS-10468`).
