import React from 'react';
import { connect } from 'react-redux';
import {
  Banner,
  Body,
  Code,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import type {
  GenerationProgressEntry,
  GenerationState,
  WizardLanguage,
  WizardState,
} from '../../modules/wizard';

function codeLanguageFor(language: WizardLanguage | null): string {
  switch (language) {
    case 'java':
      return 'java';
    case 'python':
      return 'python';
    case 'csharp':
    case null:
    default:
      return 'csharp';
  }
}

const wrapperStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: spacing[300],
});

const codeStyles = css({
  maxHeight: '50vh',
  overflow: 'auto',
});

const bannerStyles = css({});

interface StepResultProps {
  language: WizardLanguage | null;
  generation: GenerationState;
}

export function UnconnectedStepResult({
  language,
  generation,
}: StepResultProps) {
  if (generation.phase === 'idle' || generation.phase === 'running') {
    return (
      <div data-testid="wizard-step-result">
        <Body>Generation has not finished yet.</Body>
      </div>
    );
  }

  return (
    <div data-testid="wizard-step-result" className={wrapperStyles}>
      {generation.phase === 'success' ? (
        <Banner variant="success" className={bannerStyles}>
          Code compiled successfully on your machine.
        </Banner>
      ) : (
        <Banner variant="warning" className={bannerStyles}>
          {generation.message ||
            'Generation finished but the code did not compile.'}
        </Banner>
      )}

      <Code
        className={codeStyles}
        data-testid="wizard-result-code"
        language={codeLanguageFor(language)}
      >
        {generation.csharp || '// (no code produced)'}
      </Code>

      {generation.phase === 'failure' &&
        'progress' in generation &&
        generation.progress.length > 0 && (
          <DiagnosticsSummary entries={generation.progress} />
        )}
    </div>
  );
}

function DiagnosticsSummary({
  entries,
}: {
  entries: readonly GenerationProgressEntry[];
}) {
  const lastFailure = [...entries]
    .reverse()
    .find((e) => e.outcome === 'failure');
  if (!lastFailure) return null;
  return (
    <Body data-testid="wizard-result-last-attempt">
      Last attempt: <strong>{lastFailure.tier}</strong>
      {lastFailure.attempt !== undefined
        ? ` · attempt ${lastFailure.attempt}`
        : ''}{' '}
      — {lastFailure.message}
    </Body>
  );
}

export const StepResult = connect((state: WizardState) => ({
  language: state.language,
  generation: state.generation,
}))(UnconnectedStepResult);
