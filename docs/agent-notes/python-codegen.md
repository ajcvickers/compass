# Python target

Non-obvious bits of generating + validating Python code via the wizard.
The C# story has its own well-trodden patterns; Python is newer and a
few things bit during the initial implementation.

## `pip install --user` and mypy on PATH

`pip install --user mypy` puts the `mypy` script in
`~/Library/Python/3.13/bin` on macOS, which isn't on PATH by default.
**Don't** invoke mypy as a top-level binary — always go through the
interpreter:

```ts
exec('python3', ['-m', 'mypy' /* args */, , sourcePath]);
```

The module is importable from whatever interpreter ran the install,
regardless of whether the script is on PATH. The validator package
(`compass-python-validator`) follows this pattern everywhere.

## Heterogeneous dict literals + mypy + pymongo

mypy infers `[{"$match": {...}}, {"$group": {...}}]` as
`list[dict[str, object]]`, not `list[dict[str, Any]]`. pymongo's
`Collection.aggregate(...)` expects `Sequence[Mapping[str, Any]]`, and
`Mapping[str, Any]` is not satisfied by `dict[str, object]`.

The generated body **must annotate the pipeline** for mypy:

```python
pipeline: list[dict[str, Any]] = [
    {"$match": {"year": {"$gte": 2000}}},
    {"$group": {"_id": "$rated", "total": {"$sum": 1}}},
]
return list(collection.aggregate(pipeline))
```

Without the annotation, `mypy --strict --ignore-missing-imports` rejects
the aggregate call. Both the deterministic transpiler emission
(`deterministic-transpile.ts`) and the few-shot examples in
`example-corpus-python.ts` include this annotation, and the LLM prompt
states the requirement explicitly.

## Validator strictness

The default `validatePython` invocation passes `--strict
--no-incremental --show-column-numbers --no-error-summary
--ignore-missing-imports`. Notes on the flags:

- `--strict` is the right gate for catching real bugs. Heterogeneous
  literals trip it (see above), but that's solved by the pipeline
  annotation rather than relaxing strictness.
- `--ignore-missing-imports` is belt-and-braces — pymongo 4.x and
  pydantic 2.x both ship with `py.typed`, but anything else the LLM
  reaches for shouldn't fail validation just because it lacks stubs.
- `--no-incremental` avoids leaving `.mypy_cache/` behind in temp dirs.
- `--no-error-summary` keeps `Found N errors` out of the parsed output
  when the validator runs twice in the same process.

## mypy severity `note` doesn't fit RepairDiagnostic

mypy emits three severities: `error`, `warning`, `note`. The repair
loop's `RepairDiagnostic.severity` union is `'error' | 'warning' |
'info'`. Notes are context attached to errors, not standalone problems,
so the wizard's compile wrapper maps `note → info` at the boundary:

```ts
diagnostics.map((d) => ({
  ...d,
  severity: d.severity === 'note' ? 'info' : d.severity,
}));
```

If you ever pass diagnostics straight from `validatePython` into the
repair-loop's typed surface, do the same collapse.

## Why `dict` first and not `typed`

C# has clear idiomatic typed patterns (POCO + Builders, POCO + LINQ).
Python doesn't:

- **dataclasses** are stdlib but lack `[BsonElement]`-style field-name
  attributes — you'd have to ship a custom decoder.
- **Pydantic** is the de-facto typed-model library, but `model_dump()`
  loses BSON typing (ObjectId → str, NumberLong → int) which makes
  byte-equivalence tests harder.
- **pymongo codec_options + type_registry** is the driver-native
  approach but is a bigger ask for a generated single-file script.

The first cut ships `dict` style only. Future `typed` work should pick
one of those three deliberately and document the trade-offs.

## Test runner pattern

The Python integration harness (`test/llm-quality-python.integration.spec.ts`)
mirrors the C# one but skips the build step — Python is interpreted.
The runner writes two files into a temp dir:

- `query.py` — the wizard's generated source (already contains
  `def run(collection):`).
- `launcher.py` — a tiny script that imports `run`, opens a pymongo
  connection, calls it, and serializes each result via
  `bson.json_util.dumps(..., json_options=CANONICAL_JSON_OPTIONS)`
  prefixed with the `COMPASS_RESULT:` sentinel.

`canonical-compare.ts` normalizes both Python and C# results to
relaxed-mode EJSON for comparison; the same comparator works for
both languages without changes.
