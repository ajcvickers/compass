# Testing conventions

Repository-wide patterns for Mocha + `@mongodb-js/testing-library-compass`.

## `userEvent` is v13 (synchronous API)

`@testing-library/user-event` is pinned to `^13.5.0`. Its handlers
return `void`, not `Promise`. `await userEvent.click(...)` triggers the
`@typescript-eslint/await-thenable` rule.

```ts
// ❌
await userEvent.click(button);

// ✅
userEvent.click(button);
```

If a test doesn't await anything else, drop `async` off the `it(...)`
callback to avoid `@typescript-eslint/require-await` too.

## Use `aria-disabled`, not `.disabled`, for LeafyGreen buttons

See [leafygreen-ui-quirks.md](leafygreen-ui-quirks.md) for the full
list of LeafyGreen testing workarounds — buttons, modals, and
RadioBoxes all have non-obvious quirks for tests.

## IPC round-trip tests need Electron

`hadron-ipc` doesn't expose its internal `ipcHandle` / `ipcInvoke`
helpers through its public package entry. You can't easily set up a
fake IPC bridge in Node-only tests without monkey-patching Electron
itself. For services that go through `createHandle` / `createInvoke`,
prefer:

- **Unit tests:** mock `ipcMain` / `ipcRenderer` shapes with `sinon`
  stubs and assert that `createHandle` was called with the expected
  service name and method names. Test the service methods directly
  (not through IPC) for forwarding behaviour.
- **End-to-end:** drive the real IPC path through `compass-e2e-tests`.

The validator package's `main.spec.ts` and `renderer.spec.ts` follow
this split.
