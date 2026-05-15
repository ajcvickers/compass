# Monorepo scaffolding notes

Gotchas that come up when creating new workspaces or wiring TypeScript
and ESLint inside `packages/*`.

## `create-workspace.js` has scaffolding bugs

When `scripts/create-workspace.js` generates a package, two outputs need
manual fixes before `compile` succeeds:

1. **`tsconfig-build.json` extends the wrong file.** The script writes
   `"extends": "./tsconfig.json"`, which transitively inherits
   `"noEmit": true` from `tsconfig-compass/tsconfig.common.json`. Change
   it to extend `tsconfig-compass/tsconfig.build.json` (which overrides
   `noEmit: false`). Verify with `compass-utils` or any other published
   workspace.

2. **There is no `tsconfig.react.json` in `tsconfig-compass`.** For
   plugin / React packages just extend `tsconfig.common.json` — it
   already enables `"jsx": "react"`.

## `check-peer-deps` doesn't recognise `node:` prefix imports

`scripts/check-peer-deps.js` uses `Module.builtinModules` as the ignore
set, which only contains bare module names in our Node version. Imports
written as `from 'node:child_process'` get flagged as undeclared
dependencies. Use the bare form: `from 'child_process'`.

(`atlas-service/src/main.ts` is a reference example; `compass-smoke-tests`
uses `node:` prefixed imports but escapes the check because its
`compass:main` entry doesn't reach them.)

## `Record<K, V>` object literals trip a custom ESLint rule

`@mongodb-js/devtools/no-plain-object-records` flags

```ts
const TABLE: Record<Key, string> = { a: 'foo', b: 'bar' };
```

and the auto-fix mangles the literal (it tries to inject `__proto__:
null`). Convert to a function with a switch over `Key`:

```ts
function tableLookup(key: Key): string {
  switch (key) {
    case 'a':
      return 'foo';
    case 'b':
      return 'bar';
  }
}
```

The exhaustiveness check from the switch type-narrows correctly and
avoids the lint rule entirely.

## Use existing package versions as the dependency truth source

`create-workspace.js` writes `*` for every dependency and then rewrites
them to the highest range used elsewhere in the monorepo. When adding a
dependency manually, search an existing workspace's `package.json` for
the same name and copy its version range — keeps `npm run depalign`
happy and matches whatever the script would have produced.

## Cross-workspace imports resolve through `dist/`, not `src/`

When package B imports an export from package A in the same monorepo,
TypeScript resolves it through A's `main` / `types` fields — which point
at `dist/`. If you add a new export to A's `src/index.ts` and try to
import it from B without recompiling A first, the typecheck fails with
"no exported member".

Workaround: `npm run compile --workspace=@mongodb-js/<A>` before working
on B, or `lerna run compile --since origin/HEAD --stream` after any
shared-package edit. The `compass:main` / `compass:exports` fields point
at TS sources but only Compass's own build pipeline honours them; `tsc`
and mocha both go through the standard `main`.

### Tests pass against stale dist; the running app does not

**This bites silently and is the most expensive form of the gotcha.**
Mocha (via the `mocha-config-compass` preset) resolves these imports
through `compass:main`, so it reads A's `src/` directly. Webpack inside
the Compass app, however, follows the standard `main` and reads A's
`dist/`. The asymmetry means a green test suite proves nothing about
the running app when you've only edited A's source.

Symptoms: `npm test --workspace=B` passes; `npm run start` shows the
old behaviour with no errors, no warnings, no HMR notice. You spend an
hour debugging the new code, eventually paste the emitted output into
a chat with someone, and they ask whether you've recompiled the
upstream package. You have not.

After editing a shared package, always:

```sh
npm run compile --workspace=@mongodb-js/<changed-package>
# and any downstream packages that re-export from it
```

Then restart Compass (HMR doesn't pick up `dist/` changes on its own).
For deeper chains, `lerna run compile --since origin/HEAD --stream` is
the safer hammer.
