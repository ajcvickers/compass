import React from 'react';
import { connect } from 'react-redux';
import {
  Banner,
  Body,
  SpinLoader,
  TextArea,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import {
  setPocoSource,
  type PocoInferenceState,
  type WizardState,
  type WizardStyle,
} from '../../modules/wizard';

const editorStyles = css({
  fontFamily: 'monospace',
  minHeight: '300px',
});

const introStyles = css({
  marginBottom: spacing[300],
});

const bannerStyles = css({
  marginBottom: spacing[300],
});

const loadingStyles = css({
  display: 'flex',
  alignItems: 'center',
  gap: spacing[200],
  marginBottom: spacing[300],
});

interface StepModelProps {
  style: WizardStyle;
  pocoSource: string;
  pocoInference: PocoInferenceState;
  onChange: (value: string) => void;
}

export function UnconnectedStepModel({
  style,
  pocoSource,
  pocoInference,
  onChange,
}: StepModelProps) {
  if (style === 'bson' || style === 'dict' || style === 'document') {
    return (
      <div data-testid="wizard-step-model">
        <Banner className={bannerStyles} variant="info">
          {style === 'bson'
            ? 'The BSON style works on raw documents and doesn’t need a POCO. Click Next to generate code.'
            : style === 'dict'
            ? 'The pymongo dict style works on raw documents and doesn’t need a typed model. Click Next to generate code.'
            : 'The Java Document style works on raw documents and doesn’t need a POJO. Click Next to generate code.'}
        </Banner>
      </div>
    );
  }

  return (
    <div data-testid="wizard-step-model">
      <Body className={introStyles}>
        Review the inferred POCO and edit it if needed. The generator emits this
        class into the same namespace as the query.
      </Body>

      {pocoInference.phase === 'running' && (
        <div className={loadingStyles} data-testid="wizard-poco-running">
          <SpinLoader />
          <Body>Inferring POCO from the pipeline…</Body>
        </div>
      )}

      {pocoInference.phase === 'error' && (
        <Banner
          className={bannerStyles}
          variant="warning"
          data-testid="wizard-poco-error"
        >
          Couldn&apos;t infer a POCO automatically ({pocoInference.message}).
          You can paste one below or move on with an empty class — generation
          will fail until something is filled in.
        </Banner>
      )}

      <TextArea
        data-testid="wizard-poco-editor"
        label="POCO source"
        className={editorStyles}
        value={pocoSource}
        rows={14}
        onChange={(e) => onChange(e.target.value)}
        placeholder="// The POCO will be inferred from the pipeline when you reach this step."
      />
    </div>
  );
}

export const StepModel = connect(
  (state: WizardState) => ({
    style: state.options.style,
    pocoSource: state.pocoSource,
    pocoInference: state.pocoInference,
  }),
  {
    onChange: setPocoSource,
  }
)(UnconnectedStepModel);
