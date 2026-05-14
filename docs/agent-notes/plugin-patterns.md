# Plugin patterns

Compass features ship as plugins registered through
`@mongodb-js/compass-app-registry`. The boilerplate below is what every
non-trivial plugin needs — these aren't documented elsewhere and the
existing plugins each show only a slice of the picture.

## Registration

```ts
// src/index.ts
import { registerCompassPlugin } from '@mongodb-js/compass-app-registry';
import { atlasServiceLocator } from '@mongodb-js/atlas-service/provider';
import { telemetryLocator } from '@mongodb-js/compass-telemetry/provider';
import MyComponent from './my-plugin';
import { activatePlugin } from './stores/my-store';

export const MyPlugin = registerCompassPlugin(
  {
    name: 'MyFeature',
    component: MyComponent,
    activate: activatePlugin,
  },
  {
    // Service locators are functions that read services out of React
    // context. The plugin runtime calls them and passes the results into
    // activate() as the `services` argument.
    atlasService: atlasServiceLocator,
    track: telemetryLocator,
  }
);

export default MyPlugin;
```

The plugin then needs to be added to either `tabs` (content rendered
inside a collection tab) or `modals` (overlays) in
`packages/compass/src/app/components/workspace.tsx`. compass-web has its
own registration in `packages/compass-web/src/entrypoint.tsx` and will
silently skip plugins that aren't listed there.

## `activatePlugin` signature

```ts
import type {
  ActivateHelpers,
  AppRegistry,
} from '@mongodb-js/compass-app-registry';

interface PluginOptions {
  namespace: string; // collection metadata supplied by the runtime
}

interface PluginServices {
  localAppRegistry: AppRegistry; // always present
  atlasService: AtlasService; // declared in registerCompassPlugin
  track: TrackFunction;
}

export function activatePlugin(
  options: PluginOptions,
  services: PluginServices,
  { on, cleanup, addCleanup }: ActivateHelpers
): { store: Store; deactivate: () => void } {
  const store = configureStore(services);

  on(services.localAppRegistry, 'my-open-event', (payload) => {
    store.dispatch(openMyFeature(payload));
  });

  return { store, deactivate: cleanup };
}
```

Plugins are activated **per collection tab**. Two tabs of the same
plugin each get an independent store. `cleanup` (from `ActivateHelpers`)
unsubscribes event handlers when the tab closes; use `addCleanup` to
register additional teardown.

## Local vs global app registry

- **`localAppRegistry`** — collection-tab scoped. Events stay inside the
  current tab. Use this for events triggered by UI inside the same tab
  (e.g. compass-export-to-language emits `open-export-data-wizard` on
  local; the wizard plugin listens on local).
- **`globalAppRegistry`** — workspace scoped. Used for cross-tab
  orchestration (e.g. import/export lives at workspace scope and listens
  on global for `open-export` from any tab).

Most plugins want local. The import/export plugin is one of the
exceptions; look at it as the example when you need cross-tab.

## Redux-thunk with service injection

When a plugin needs services in thunks (which is most non-trivial
plugins), wire them via `thunk.withExtraArgument`:

```ts
// src/stores/my-store.ts
import { applyMiddleware, createStore } from 'redux';
import thunk, { type ThunkAction } from 'redux-thunk';

export interface MyThunkServices {
  atlasService: AtlasService;
  track: TrackFunction;
}

export type MyThunkAction<R, A extends Action = AnyAction> = ThunkAction<
  R,
  ReturnType<typeof myReducer>,
  MyThunkServices,
  A
>;

export function configureStore(services: MyThunkServices) {
  return createStore(
    myReducer,
    applyMiddleware(thunk.withExtraArgument(services))
  );
}
```

Thunks receive services as the third callback argument:

```ts
// src/modules/my-thunks.ts
export function loadStuff(): MyThunkAction<Promise<void>> {
  return async (dispatch, getState, services) => {
    dispatch(loading());
    try {
      const data = await services.atlasService.authenticatedFetch(...);
      services.track('My Event', { ... }, undefined);
      dispatch(loaded(data));
    } catch (err) {
      dispatch(failed(String(err)));
    }
  };
}
```

## Telemetry

Track functions for `ConnectionScopedEvent`s require a `connectionInfo`
argument; pass `undefined` when you don't have one available in the
plugin (it gets filled in by the IPC layer when the connection is
inferrable from context):

```ts
services.track('My Plugin Opened', { namespace: ns }, undefined);
```

Event types live in `packages/compass-telemetry/src/telemetry-events.ts`
— add your new event variant to the union there before TypeScript will
accept the `track()` call.

## Testing plugin stores

Tests that exercise thunks need the configured store, not a bare
`createStore(reducer)` — the latter has no thunk middleware so dispatched
functions are no-ops:

```ts
const store = configureStore({
  atlasService: { authenticatedFetch: sinon.stub() } as never,
  track: sinon.stub() as never,
});
store.dispatch(myThunk());
```

The `as never` casts let you supply minimal stub shapes without
implementing the full interfaces. The narrow `TrackFunction` overloads
are particularly resistant to `sinon.stub()` typing without the cast.
See `compass-export-data-wizard/src/components/wizard-modal.spec.tsx` for
a working example.

## Where to put things

| Concern                            | Convention                                              |
| ---------------------------------- | ------------------------------------------------------- |
| Action types + reducer + selectors | `src/modules/<feature>.ts`                              |
| Thunks                             | `src/modules/<feature>-thunk.ts` (or split per concern) |
| Store config + activate            | `src/stores/<feature>-store.ts`                         |
| Top-level component                | `src/<feature>-plugin.tsx`                              |
| Other components                   | `src/components/...`                                    |
| Service adapters (e.g. LLM client) | `src/services/...`                                      |
| Plugin entry / registration        | `src/index.ts`                                          |
