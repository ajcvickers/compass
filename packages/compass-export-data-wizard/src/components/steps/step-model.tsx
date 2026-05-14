import React from 'react';
import { connect } from 'react-redux';
import {
  Banner,
  Body,
  TextArea,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import type { CSharpStyle } from '@mongodb-js/compass-export-codegen';
import { setPocoSource, type WizardState } from '../../modules/wizard';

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

interface StepModelProps {
  style: CSharpStyle;
  pocoSource: string;
  onChange: (value: string) => void;
}

export function UnconnectedStepModel({
  style,
  pocoSource,
  onChange,
}: StepModelProps) {
  if (style === 'bson') {
    return (
      <div data-testid="wizard-step-model">
        <Banner className={bannerStyles} variant="info">
          The BSON style works on raw documents and doesn&apos;t need a POCO.
          Click Next to generate code.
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
      <TextArea
        data-testid="wizard-poco-editor"
        label="POCO source"
        className={editorStyles}
        value={pocoSource}
        rows={14}
        onChange={(e) => onChange(e.target.value)}
        placeholder="// The POCO will be inferred from the collection schema during generation."
      />
    </div>
  );
}

export const StepModel = connect(
  (state: WizardState) => ({
    style: state.options.style,
    pocoSource: state.pocoSource,
  }),
  {
    onChange: setPocoSource,
  }
)(UnconnectedStepModel);
