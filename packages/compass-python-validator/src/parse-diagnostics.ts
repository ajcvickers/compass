export type CompileSeverity = 'error' | 'warning' | 'info' | 'note';

export interface CompileDiagnostic {
  severity: CompileSeverity;
  file?: string;
  line?: number;
  column?: number;
  // mypy emits codes like `[name-defined]`, `[assignment]`. Synthetic codes
  // starting with `PY` get applied when parsing py_compile output (which
  // doesn't carry codes natively).
  code: string;
  message: string;
}

// mypy line shapes we observe:
//
//   <file>:<line>: error: <message>  [<code>]
//   <file>:<line>:<col>: error: <message>  [<code>]
//   <file>:<line>: note: <message>          (notes have no code)
//   <file>:<line>:<col>: note: <message>
//
// Trailing column-less notes attach context to a preceding error — we keep
// them as their own diagnostics so the LLM sees the full context.
const FILE_LINE_COL =
  /^(.+?):(\d+):(\d+):\s+(error|warning|note):\s+(.+?)(?:\s+\[([A-Za-z0-9_-]+)\])?$/;
const FILE_LINE =
  /^(.+?):(\d+):\s+(error|warning|note):\s+(.+?)(?:\s+\[([A-Za-z0-9_-]+)\])?$/;
// py_compile prints `  File "<path>", line N` then a SyntaxError summary on
// the next line. We collapse the two into a single diagnostic in the caller;
// the regex here just identifies the marker lines.
const PY_COMPILE_FILE_LINE = /^\s*File "(.+?)", line (\d+)/;
const PY_COMPILE_SYNTAX_ERROR =
  /^(SyntaxError|IndentationError|TabError):\s*(.+)$/;

export function parseMypyDiagnostics(output: string): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const seen = new Set<string>();

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (isMypySummaryLine(line)) continue;

    const diagnostic = matchMypyLine(line);
    if (!diagnostic) continue;

    const key = `${diagnostic.severity}|${diagnostic.code}|${
      diagnostic.file ?? ''
    }|${diagnostic.line ?? ''}|${diagnostic.column ?? ''}|${
      diagnostic.message
    }`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push(diagnostic);
  }

  return diagnostics;
}

// Parses `python3 -m py_compile <file>` output. py_compile writes to stderr
// in the form:
//
//   Sorry: SyntaxError: invalid syntax (<file>, line 5)
//   File "<file>", line 5
//       def run(collection)
//                         ^
//   SyntaxError: invalid syntax
//
// We don't try to extract the source line / caret — just the file, line,
// and message.
export function parsePyCompileDiagnostics(output: string): CompileDiagnostic[] {
  const lines = output.split(/\r?\n/);
  const diagnostics: CompileDiagnostic[] = [];

  for (let i = 0; i < lines.length; i++) {
    const fileLineMatch = PY_COMPILE_FILE_LINE.exec(lines[i]);
    if (!fileLineMatch) continue;
    const file = fileLineMatch[1];
    const lineNum = Number.parseInt(fileLineMatch[2], 10);

    // Look ahead a few lines for the actual SyntaxError summary. py_compile
    // emits the source / caret in between.
    let summaryMatch: RegExpExecArray | null = null;
    for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
      summaryMatch = PY_COMPILE_SYNTAX_ERROR.exec(lines[j].trim());
      if (summaryMatch) break;
    }
    if (!summaryMatch) continue;

    diagnostics.push({
      severity: 'error',
      file,
      line: lineNum,
      code: `PY${summaryMatch[1].toUpperCase().replace(/[^A-Z]/g, '')}`,
      message: `${summaryMatch[1]}: ${summaryMatch[2]}`,
    });
  }

  return diagnostics;
}

function matchMypyLine(line: string): CompileDiagnostic | null {
  let m = FILE_LINE_COL.exec(line);
  if (m) {
    return {
      file: m[1],
      line: Number.parseInt(m[2], 10),
      column: Number.parseInt(m[3], 10),
      severity: m[4] as CompileSeverity,
      message: m[5].trim(),
      code: m[6] ?? 'mypy',
    };
  }

  m = FILE_LINE.exec(line);
  if (m) {
    return {
      file: m[1],
      line: Number.parseInt(m[2], 10),
      severity: m[3] as CompileSeverity,
      message: m[4].trim(),
      code: m[5] ?? 'mypy',
    };
  }

  return null;
}

function isMypySummaryLine(line: string): boolean {
  return (
    /^Found \d+ error/.test(line) ||
    /^Success: no issues found/.test(line) ||
    /^\(?compiled: (yes|no)\)?$/.test(line)
  );
}
