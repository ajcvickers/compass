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
  type WizardLanguage,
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
  language: WizardLanguage | null;
  style: WizardStyle;
  pocoSource: string;
  pocoInference: PocoInferenceState;
  onChange: (value: string) => void;
}

// "POCO" for C# (POCO = Plain Old CLR Object), "POJO" for Java
// (Plain Old Java Object). Both abbreviations mean the same thing in
// their respective ecosystems; using the right one keeps the wizard
// from sounding like it's been transplanted from another stack.
function modelTermFor(language: WizardLanguage | null): string {
  return language === 'java' ? 'POJO' : 'POCO';
}

function noModelBannerFor(style: WizardStyle): string {
  switch (style) {
    case 'bson':
      return 'The BSON style works on raw documents and doesn’t need a POCO. Click Next to generate code.';
    case 'dict':
      return 'The pymongo dict style works on raw documents and doesn’t need a typed model. Click Next to generate code.';
    case 'document':
      return 'The Java Document style works on raw documents and doesn’t need a POJO. Click Next to generate code.';
    default:
      // Unreachable — typed styles render the editor below.
      return '';
  }
}

export function UnconnectedStepModel({
  language,
  style,
  pocoSource,
  pocoInference,
  onChange,
}: StepModelProps) {
  if (style === 'bson' || style === 'dict' || style === 'document') {
    return (
      <div data-testid="wizard-step-model">
        <Banner className={bannerStyles} variant="info">
          {noModelBannerFor(style)}
        </Banner>
      </div>
    );
  }

  const term = modelTermFor(language);

  return (
    <div data-testid="wizard-step-model">
      <Body className={introStyles}>
        Review the inferred {term} and edit it if needed. The generator emits
        this class into the same {language === 'java' ? 'package' : 'namespace'}{' '}
        as the query.
      </Body>

      {pocoInference.phase === 'running' && (
        <div className={loadingStyles} data-testid="wizard-poco-running">
          <SpinLoader />
          <Body>Inferring {term} from the pipeline…</Body>
        </div>
      )}

      {pocoInference.phase === 'error' && (
        <Banner
          className={bannerStyles}
          variant="warning"
          data-testid="wizard-poco-error"
        >
          Couldn&apos;t infer a {term} automatically ({pocoInference.message}).
          You can paste one below or move on with an empty class — generation
          will fail until something is filled in.
        </Banner>
      )}

      <TextArea
        data-testid="wizard-poco-editor"
        label={`${term} source`}
        className={editorStyles}
        value={pocoSource}
        rows={14}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`// The ${term} will be inferred from the pipeline when you reach this step.`}
      />
    </div>
  );
}

export const StepModel = connect(
  (state: WizardState) => ({
    language: state.language,
    style: state.options.style,
    pocoSource: state.pocoSource,
    pocoInference: state.pocoInference,
  }),
  {
    onChange: setPocoSource,
  }
)(UnconnectedStepModel);
