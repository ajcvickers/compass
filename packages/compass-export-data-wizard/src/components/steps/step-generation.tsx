import React from 'react';
import { connect } from 'react-redux';
import {
  Banner,
  Body,
  Button,
  Icon,
  SpinLoader,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import {
  cancelGeneration,
  type GenerationProgressEntry,
  type GenerationState,
  type WizardState,
} from '../../modules/wizard';

const wrapperStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: spacing[300],
});

const progressListStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: spacing[100],
  margin: 0,
  padding: 0,
  listStyle: 'none',
});

const entryStyles = css({
  display: 'flex',
  alignItems: 'center',
  gap: spacing[200],
});

interface StepGenerationProps {
  generation: GenerationState;
  onCancel: () => void;
}

export function UnconnectedStepGeneration({
  generation,
  onCancel,
}: StepGenerationProps) {
  const progress = 'progress' in generation ? generation.progress : [];

  return (
    <div data-testid="wizard-step-generation" className={wrapperStyles}>
      <Header phase={generation.phase} />

      {progress.length > 0 && (
        <ul className={progressListStyles} data-testid="wizard-progress-list">
          {progress.map((entry, i) => (
            <ProgressItem key={i} entry={entry} />
          ))}
        </ul>
      )}

      {generation.phase === 'failure' && (
        <Banner variant="danger" data-testid="wizard-generation-error">
          {generation.message}
        </Banner>
      )}

      {generation.phase === 'running' && (
        <div>
          <Button
            onClick={onCancel}
            data-testid="wizard-generation-cancel"
            variant="default"
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

function Header({ phase }: { phase: GenerationState['phase'] }) {
  switch (phase) {
    case 'idle':
      return (
        <Body data-testid="wizard-generation-idle">
          Click Next on the previous step to start generating.
        </Body>
      );
    case 'running':
      return (
        <Body data-testid="wizard-generation-running">
          Generating code… this can take a few seconds.
        </Body>
      );
    case 'success':
      return (
        <Body data-testid="wizard-generation-success">
          Code generated successfully.
        </Body>
      );
    case 'failure':
      return (
        <Body data-testid="wizard-generation-failed">
          Generation finished with errors.
        </Body>
      );
  }
}

function ProgressItem({ entry }: { entry: GenerationProgressEntry }) {
  return (
    <li className={entryStyles} data-testid="wizard-progress-entry">
      <OutcomeIcon outcome={entry.outcome} />
      <Body>
        {entry.tier}
        {entry.attempt !== undefined
          ? ` · attempt ${entry.attempt}`
          : ''} — {entry.message}
      </Body>
    </li>
  );
}

function OutcomeIcon({
  outcome,
}: {
  outcome: GenerationProgressEntry['outcome'];
}) {
  switch (outcome) {
    case 'pending':
      return <SpinLoader />;
    case 'success':
      return <Icon glyph="Checkmark" fill="green" />;
    case 'failure':
      return <Icon glyph="X" fill="red" />;
  }
}

export const StepGeneration = connect(
  (state: WizardState) => ({
    generation: state.generation,
  }),
  {
    onCancel: cancelGeneration,
  }
)(UnconnectedStepGeneration);
