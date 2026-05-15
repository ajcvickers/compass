export type CompileSeverity = 'error' | 'warning' | 'info';

export interface CompileDiagnostic {
  severity: CompileSeverity;
  file?: string;
  line?: number;
  column?: number;
  // javac codes ("cannot find symbol", "incompatible types", etc.) don't
  // have stable identifiers like CS0103 — we synthesise short codes from
  // the message family so the LLM sees something stable in the repair
  // prompt.
  code: string;
  message: string;
}

// javac diagnostic lines as Maven echoes them through `mvn -q compile`:
//
//   /path/Query.java:[10,15] error: cannot find symbol
//   /path/Query.java:[10,15] cannot find symbol
//
// Maven's `-Dorg.slf4j.simpleLogger.defaultLogLevel=warn` (which `-q` sets)
// keeps the noise low so we mostly see plain javac lines.
//
// Some javac/maven combinations emit `[ERROR]` prefixes; strip those.
const FILE_LINE_COL =
  /^(?:\[ERROR\]\s*)?(.+?\.java):\[(\d+),(\d+)\]\s+(?:(error|warning|note):\s+)?(.+?)$/;

// "Multi-line" javac messages start with `  symbol:` / `  location:` /
// `  required:` etc. — supplementary info that attaches to the preceding
// error. We collapse them into the message of the immediately preceding
// diagnostic.
const CONTINUATION = /^\s{2,}(symbol|location|required|found|reason|where):/;

export function parseJavacDiagnostics(output: string): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const seen = new Set<string>();

  for (const rawLine of output.split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trimEnd();
    if (!line.trim()) continue;

    const continuation = CONTINUATION.exec(line);
    if (continuation && diagnostics.length > 0) {
      const last = diagnostics[diagnostics.length - 1];
      const trimmed = line.trim();
      // Maven echoes each diagnostic three or four times in its output
      // (initial print, error summary, stack trace, "Caused by:" block).
      // The FILE_LINE_COL dedup keeps the diagnostic itself unique, but
      // continuations still attach to whatever `last` points at. Only
      // append if the same continuation isn't already there.
      if (!last.message.includes(trimmed)) {
        last.message = `${last.message} ${trimmed}`;
      }
      continue;
    }

    const m = FILE_LINE_COL.exec(line);
    if (!m) continue;
    const severity = (m[4] ?? 'error') as CompileSeverity;
    const diagnostic: CompileDiagnostic = {
      severity,
      file: m[1],
      line: Number.parseInt(m[2], 10),
      column: Number.parseInt(m[3], 10),
      code: synthesizeCode(m[5]),
      message: m[5].trim(),
    };

    const key = `${diagnostic.severity}|${diagnostic.file}|${diagnostic.line}|${diagnostic.column}|${diagnostic.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push(diagnostic);
  }

  return diagnostics;
}

// javac doesn't tag errors with stable codes. We assign a short synthetic
// JV-prefixed code so the repair-loop's diagnostic formatter has something
// to group on. Add specific cases as the test harness surfaces them.
function synthesizeCode(message: string): string {
  if (/cannot find symbol/i.test(message)) return 'JV001';
  if (/incompatible types/i.test(message)) return 'JV002';
  if (/method .* cannot be applied to given types/i.test(message))
    return 'JV003';
  if (/package .* does not exist/i.test(message)) return 'JV004';
  if (/class, interface, enum, or record expected/i.test(message))
    return 'JV005';
  if (/illegal start of expression/i.test(message)) return 'JV006';
  if (/';' expected/i.test(message)) return 'JV007';
  return 'JV999';
}

function stripAnsi(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\[[0-9;]*m/g, '');
}
