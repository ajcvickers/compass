import type { PythonStyle } from './types';

export interface WrapPythonOptions {
  // The function body that goes inside `def run(collection):`.
  // Indentation is added by the wrapper.
  body: string;
  style: PythonStyle;
}

// Wraps a Python function body into a complete, validatable Python module
// with the standard pymongo imports and a `def run(collection: Collection)`
// signature.
//
// The wrapper deliberately stays minimal: pymongo's typed Collection is
// imported so mypy can chase attribute resolution through `.aggregate(...)`
// without `--ignore-missing-imports` doing the work.
export function wrapPython(options: WrapPythonOptions): string {
  // PythonStyle is currently a single-variant ('dict'). Kept on the API
  // surface so future styles can fork their imports / signature here.
  void options.style;

  return `# auto-generated
from typing import Any

from pymongo.collection import Collection


def run(collection: Collection[Any]) -> list[dict[str, Any]]:
${indent(options.body, 4)}
`;
}

function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line.length === 0 ? line : pad + line))
    .join('\n');
}
