import { translate, type RepairHistoryEntry } from './translate';
import {
  formatDiagnosticsForLlm,
  type RepairDiagnostic,
} from './diagnostic-formatter';
import type { FewShotExample, Language, Style } from './types';
import type { TranslatorClient } from './translator-client';

export interface CompileOutcome {
  success: boolean;
  diagnostics: readonly RepairDiagnostic[];
}

export type Compiler = (
  csharp: string,
  options?: { signal?: AbortSignal }
) => Promise<CompileOutcome>;

// One escalation tier. The repair loop tries up to `maxAttempts` round-trips
// against `client` before moving on. The optional `name` is surfaced through
// progress events for UI / telemetry.
export interface RepairTier {
  client: TranslatorClient;
  maxAttempts: number;
  name?: string;
}

export interface RepairLoopProgress {
  tier: string;
  // 1-based attempt number within the current tier.
  attempt: number;
  // 1-based across the entire loop.
  totalAttempts: number;
  // 'translating' fires before the LLM call; 'compiling' fires after the LLM
  // returns and before the compile call; 'compiled' fires after the compile
  // result is known. Lets consumers drive a granular progress UI.
  phase: 'translating' | 'compiling' | 'compiled';
  // Populated for the 'compiled' phase.
  success?: boolean;
}

export interface RepairLoopOptions {
  rawMql: string;
  normalizedPipelineJson: string;
  language?: Language;
  style: Style;
  pocoSource?: string;
  outputPocoSource?: string;
  resultTypeName: string;
  examples: readonly FewShotExample[];

  primary: RepairTier;
  escalation?: RepairTier;

  compile: Compiler;
  onProgress?: (info: RepairLoopProgress) => void;

  signal?: AbortSignal;
}

export interface RepairLoopResult {
  success: boolean;
  csharp: string;
  diagnostics: readonly RepairDiagnostic[];
  totalAttempts: number;
  attemptsPerTier: Record<string, number>;
  // The tier the final attempt ran on. Useful telemetry when escalation kicked
  // in or when the loop bailed out early without escalating.
  finalTier: string;
}

const DEFAULT_TIER_NAMES = ['primary', 'escalation'] as const;

// Translate → compile → on-fail-feed-diagnostics-back → repeat, with an
// optional escalation tier that runs a second sweep with a separate client
// (and a cleared repair history, matching POC behaviour).
//
// On success returns immediately. If both tiers exhaust their attempts, the
// last attempt's csharp + diagnostics are returned with success=false.
export async function repairLoop(
  options: RepairLoopOptions
): Promise<RepairLoopResult> {
  const tiers: ReadonlyArray<RepairTier> = options.escalation
    ? [options.primary, options.escalation]
    : [options.primary];

  const attemptsPerTier: Record<string, number> = Object.create(null);
  let totalAttempts = 0;
  let lastCsharp = '';
  let lastDiagnostics: readonly RepairDiagnostic[] = [];
  let lastTierName = '';

  for (let tierIndex = 0; tierIndex < tiers.length; tierIndex++) {
    const tier = tiers[tierIndex];
    const tierName =
      tier.name ?? DEFAULT_TIER_NAMES[tierIndex] ?? `tier-${tierIndex}`;
    lastTierName = tierName;
    attemptsPerTier[tierName] = 0;

    // Each tier starts a fresh chat — the system prompt + few-shots stay
    // cached, but per-attempt failures from the previous tier don't bleed in.
    const repairHistory: RepairHistoryEntry[] = [];

    for (let attempt = 1; attempt <= tier.maxAttempts; attempt++) {
      throwIfAborted(options.signal);

      attemptsPerTier[tierName] = attempt;
      totalAttempts += 1;

      options.onProgress?.({
        tier: tierName,
        attempt,
        totalAttempts,
        phase: 'translating',
      });

      const translation = await translate(tier.client, {
        rawMql: options.rawMql,
        normalizedPipelineJson: options.normalizedPipelineJson,
        language: options.language,
        style: options.style,
        pocoSource: options.pocoSource,
        outputPocoSource: options.outputPocoSource,
        resultTypeName: options.resultTypeName,
        examples: options.examples,
        repairHistory,
        signal: options.signal,
      });

      throwIfAborted(options.signal);

      options.onProgress?.({
        tier: tierName,
        attempt,
        totalAttempts,
        phase: 'compiling',
      });

      const compileResult = await options.compile(translation.csharp, {
        signal: options.signal,
      });

      lastCsharp = translation.csharp;
      lastDiagnostics = compileResult.diagnostics;

      options.onProgress?.({
        tier: tierName,
        attempt,
        totalAttempts,
        phase: 'compiled',
        success: compileResult.success,
      });

      if (compileResult.success) {
        return {
          success: true,
          csharp: translation.csharp,
          diagnostics: compileResult.diagnostics,
          totalAttempts,
          attemptsPerTier,
          finalTier: tierName,
        };
      }

      // Only push into history if we'll actually have another attempt in this
      // tier — otherwise the next tier reset will discard it anyway.
      if (attempt < tier.maxAttempts) {
        repairHistory.push({
          priorCode: translation.csharp,
          diagnostics: formatDiagnosticsForLlm(
            translation.csharp,
            compileResult.diagnostics
          ),
        });
      }
    }
  }

  return {
    success: false,
    csharp: lastCsharp,
    diagnostics: lastDiagnostics,
    totalAttempts,
    attemptsPerTier,
    finalTier: lastTierName,
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('repair loop aborted');
  }
}
