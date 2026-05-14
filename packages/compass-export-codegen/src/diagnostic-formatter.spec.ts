import { expect } from 'chai';
import {
  formatDiagnosticsForLlm,
  type RepairDiagnostic,
} from './diagnostic-formatter';

const SOURCE = `using System;
public class Q
{
    public static int Run() { return BAD; }
}`;

describe('formatDiagnosticsForLlm', function () {
  it('renders the line, code, message, source line and caret column', function () {
    const diagnostics: RepairDiagnostic[] = [
      {
        severity: 'error',
        code: 'CS0103',
        message: "The name 'BAD' does not exist",
        line: 4,
        column: 41,
      },
    ];
    const out = formatDiagnosticsForLlm(SOURCE, diagnostics);
    expect(out).to.include("Line 4: CS0103: The name 'BAD' does not exist");
    expect(out).to.include('    public static int Run() { return BAD; }');
    // 40 leading spaces (col 41 ⇒ 40) followed by ^
    expect(out).to.match(/\n {44}\^$/);
  });

  it('drops warnings and only renders errors', function () {
    const diagnostics: RepairDiagnostic[] = [
      {
        severity: 'warning',
        code: 'CS0168',
        message: 'unused variable',
        line: 2,
      },
      {
        severity: 'error',
        code: 'CS0103',
        message: 'missing name',
        line: 3,
      },
    ];
    const out = formatDiagnosticsForLlm(SOURCE, diagnostics);
    expect(out).to.not.include('CS0168');
    expect(out).to.include('CS0103');
  });

  it('renders errors without a line number on a single line', function () {
    const out = formatDiagnosticsForLlm('', [
      { severity: 'error', code: 'MSB1001', message: 'Unknown switch' },
    ]);
    expect(out).to.equal('MSB1001: Unknown switch');
  });

  it('caps at 8 errors and appends an overflow notice', function () {
    const diagnostics: RepairDiagnostic[] = Array.from(
      { length: 10 },
      (_, i) => ({
        severity: 'error' as const,
        code: `CS000${i}`,
        message: `error ${i}`,
      })
    );
    const out = formatDiagnosticsForLlm('', diagnostics);
    expect(out).to.include('CS0007: error 7');
    expect(out).to.not.include('CS0008: error 8');
    expect(out).to.include('... (2 more errors)');
  });

  it('omits source-line context when the line index is out of range', function () {
    const out = formatDiagnosticsForLlm('only one line', [
      { severity: 'error', code: 'CS9999', message: 'phantom', line: 99 },
    ]);
    expect(out).to.equal('Line 99: CS9999: phantom');
  });

  it('returns the empty string when there are no errors', function () {
    expect(
      formatDiagnosticsForLlm('', [
        { severity: 'warning', code: 'CS0168', message: 'unused' },
      ])
    ).to.equal('');
  });
});
