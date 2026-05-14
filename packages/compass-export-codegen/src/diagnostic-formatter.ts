// A compile diagnostic in the shape the repair loop and the LLM consume.
// Structurally compatible with @mongodb-js/compass-dotnet-validator's
// CompileDiagnostic so consumers can pass that through unchanged, but
// declared locally so this package doesn't depend on the validator.
export interface RepairDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

const MAX_ERRORS_FOR_LLM = 8;

// Renders the compiler diagnostics into the block the repair user message
// embeds back into the chat. Only `error` severities are surfaced — warnings
// don't fail the build and would just dilute the context.
//
// When the diagnostic has a line number, the matching source line and a caret
// pointing at the column are included so the LLM can see what it generated
// for that line without having to count.
//
// Direct port of MqlteoPoc/Compile/DiagnosticFormatter.cs:ForLlm.
export function formatDiagnosticsForLlm(
  priorCode: string,
  diagnostics: readonly RepairDiagnostic[]
): string {
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const shown = errors.slice(0, MAX_ERRORS_FOR_LLM);
  const sourceLines = priorCode.split('\n');

  const out: string[] = [];
  for (const e of shown) {
    if (e.line !== undefined) {
      out.push(`Line ${e.line}: ${e.code}: ${e.message}`);
      const idx = e.line - 1;
      if (idx >= 0 && idx < sourceLines.length) {
        const srcLine = sourceLines[idx].replace(/\r$/, '');
        out.push(`    ${srcLine}`);
        const col = e.column ?? 1;
        out.push(`    ${' '.repeat(Math.max(0, col - 1))}^`);
      }
    } else {
      out.push(`${e.code}: ${e.message}`);
    }
  }

  if (errors.length > shown.length) {
    out.push(`... (${errors.length - shown.length} more errors)`);
  }

  return out.join('\n');
}
