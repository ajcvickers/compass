export type CompileSeverity = 'error' | 'warning' | 'info';

export interface CompileDiagnostic {
  severity: CompileSeverity;
  file?: string;
  line?: number;
  column?: number;
  code: string;
  message: string;
}

// Matches the four flavours of `dotnet build` diagnostic lines we observe in
// the wild. The trailing ` [<project.csproj>]` suffix that MSBuild appends is
// intentionally discarded — it adds noise without helping the LLM.
//
//   /path/Query.cs(10,15): error CS0103: ...
//   /path/Query.cs(10): error CS0103: ...
//   /path/Query.cs: error CS0103: ...
//   error CS0103: ...
const FILE_LINE_COL =
  /^(.+?)\((\d+),(\d+)\):\s+(error|warning|info)\s+([A-Za-z]+\d+):\s+(.+?)(?:\s+\[[^\]]+\])?$/;
const FILE_LINE =
  /^(.+?)\((\d+)\):\s+(error|warning|info)\s+([A-Za-z]+\d+):\s+(.+?)(?:\s+\[[^\]]+\])?$/;
const FILE_ONLY =
  /^([^:()]+):\s+(error|warning|info)\s+([A-Za-z]+\d+):\s+(.+?)(?:\s+\[[^\]]+\])?$/;
const NO_FILE =
  /^(error|warning|info)\s+([A-Za-z]+\d+):\s+(.+?)(?:\s+\[[^\]]+\])?$/;

export function parseDiagnostics(output: string): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const seen = new Set<string>();

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const diagnostic = matchLine(line);
    if (!diagnostic) continue;

    // MSBuild often emits the same diagnostic from multiple targets;
    // de-duplicate so the LLM doesn't see redundant errors.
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

function matchLine(line: string): CompileDiagnostic | null {
  let m = FILE_LINE_COL.exec(line);
  if (m) {
    return {
      file: m[1],
      line: Number.parseInt(m[2], 10),
      column: Number.parseInt(m[3], 10),
      severity: m[4] as CompileSeverity,
      code: m[5],
      message: m[6].trim(),
    };
  }

  m = FILE_LINE.exec(line);
  if (m) {
    return {
      file: m[1],
      line: Number.parseInt(m[2], 10),
      severity: m[3] as CompileSeverity,
      code: m[4],
      message: m[5].trim(),
    };
  }

  m = FILE_ONLY.exec(line);
  if (m) {
    return {
      file: m[1],
      severity: m[2] as CompileSeverity,
      code: m[3],
      message: m[4].trim(),
    };
  }

  m = NO_FILE.exec(line);
  if (m) {
    return {
      severity: m[1] as CompileSeverity,
      code: m[2],
      message: m[3].trim(),
    };
  }

  return null;
}
