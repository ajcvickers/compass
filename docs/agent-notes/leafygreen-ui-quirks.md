# LeafyGreen UI quirks

Behaviours that are not obvious from `@mongodb-js/compass-components`'
public API but bite when you try to test or query components.

## Buttons surface `disabled` as `aria-disabled`, not the HTML attribute

```ts
// ❌ false even when the button looks disabled
expect(
  (screen.getByTestId('my-button') as HTMLButtonElement).disabled
).to.equal(true);

// ✅
expect(screen.getByTestId('my-button').getAttribute('aria-disabled')).to.equal(
  'true'
);
```

## `Modal` keeps a `<dialog>` in the DOM when `open={false}`

`screen.queryByTestId(modalTestId)` finds the wrapper element regardless
of open state, so it can't tell you whether the modal is showing. Query
something that only exists when the modal is rendered — the active step
content, a body element with a `data-testid`, etc.

```ts
// ❌ passes even when modal is closed
expect(screen.queryByTestId('my-modal')).to.not.equal(null);

// ✅
expect(screen.queryByTestId('my-modal-content')).to.not.equal(null);
```

## `RadioBox` doesn't forward `data-testid` to a queryable element

The prop reaches the component but doesn't end up on a node `screen.*ByTestId`
can find. Query the underlying input by its `value` attribute instead.

```ts
function inputByValue(value: string): HTMLInputElement | null {
  return document.querySelector(
    `input[value="${value}"]`
  ) as HTMLInputElement | null;
}
```

## `RadioBox` hidden inputs have `pointer-events: none`

`userEvent.click` refuses to click them by default. Pass the documented
escape hatch:

```ts
userEvent.click(input, undefined, { skipPointerEventsCheck: true });
```

(Compass-import-export's `export-modal.spec.tsx` does the same — search
that file for `skipPointerEventsCheck` for a working example.)

## `RadioBox`' `disabled` prop doesn't surface as `input.disabled`

Asserting on the input's HTML `disabled` attribute isn't reliable. Verify
disabled state behaviourally — try to click the option and assert the
state doesn't change — or skip the assertion entirely if a click-through
test elsewhere already covers it.

## `RadioBox` lays children out in an inline row

If you put two block-level elements as direct children of a RadioBox
hoping they'll stack:

```tsx
// ❌ both render side by side regardless of display:block
<RadioBox value="x">
  <span className={css({ display: 'block' })}>Title</span>
  <span className={css({ display: 'block' })}>Description</span>
</RadioBox>
```

RadioBox's children container uses an inline / flex-row layout that wins
over `display: block` on the spans. Wrap them in one flex-column container
of your own — RadioBox sees a single child, the stacking is controlled
inside your element:

```tsx
// ✅
const stack = css({
  display: 'flex',
  flexDirection: 'column',
  gap: spacing[100],
});
<RadioBox value="x">
  <div className={stack}>
    <span>Title</span>
    <span>Description</span>
  </div>
</RadioBox>;
```

Also: `RadioBoxGroup` puts `flex-grow` on its children with internal
specificity that wins over `flex: 0 0 auto` set via your `className`. For
card-style options use an explicit `width` (not `minWidth` + `flex`):

```ts
const cardStyles = css({ width: '170px' }); // wins regardless of group flex
```

## `TextArea` requires `label` (or labelledby+id), not just `aria-label`

The `BaseTextAreaProps` type marks `aria-labelledby` as required when no
`label` prop is provided. Passing `aria-label="foo"` alone fails the
typecheck. Prefer the `label` prop:

```tsx
<TextArea label="POCO source" value={...} onChange={...} />
```

## `Code` does not accept a `copyable` prop

The LeafyGreen `Code` component renders a copy button by default — there
is no `copyable` prop and the `CodeProps` type rejects one. Don't add it.
