import React from 'react';
import { connect } from 'react-redux';
import {
  Body,
  RadioBox,
  RadioBoxGroup,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import type { CSharpStyle } from '@mongodb-js/compass-export-codegen';
import { setStyle, type WizardState } from '../../modules/wizard';

interface StyleOption {
  value: CSharpStyle;
  label: string;
  description: string;
}

const STYLE_OPTIONS: readonly StyleOption[] = [
  {
    value: 'bson',
    label: 'BsonDocument',
    description: 'Untyped. No POCO needed.',
  },
  {
    value: 'builders',
    label: 'Builders<T>',
    description: 'Typed fluent aggregate.',
  },
  {
    value: 'linq',
    label: 'LINQ',
    description: 'AsQueryable + .Where, .GroupBy.',
  },
];

const groupStyles = css({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-start',
  gap: spacing[200],
});

const introStyles = css({
  marginBottom: spacing[400],
});

// See language step for why we use explicit `width` instead of minWidth/flex.
const cardStyles = css({
  width: '170px',
  flex: '0 0 auto',
});

const cardContentStyles = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: spacing[100],
  width: '100%',
  textAlign: 'left',
});

const labelStyles = css({
  fontWeight: 600,
  fontSize: '15px',
  lineHeight: '20px',
});

const descriptionStyles = css({
  fontSize: '12px',
  lineHeight: '16px',
  opacity: 0.7,
});

interface StepOptionsProps {
  style: CSharpStyle;
  onSetStyle: (style: CSharpStyle) => void;
}

export function UnconnectedStepOptions({
  style,
  onSetStyle,
}: StepOptionsProps) {
  return (
    <div data-testid="wizard-step-options">
      <Body className={introStyles}>
        Choose the C# style for the generated code. You can change this later
        and re-run generation.
      </Body>
      <RadioBoxGroup
        className={groupStyles}
        value={style}
        onChange={(e) => {
          const value = e.target.value;
          if (value === 'bson' || value === 'builders' || value === 'linq') {
            onSetStyle(value);
          }
        }}
      >
        {STYLE_OPTIONS.map((option) => (
          <RadioBox
            key={option.value}
            className={cardStyles}
            value={option.value}
            checked={option.value === style}
          >
            <div className={cardContentStyles}>
              <span className={labelStyles}>{option.label}</span>
              <span className={descriptionStyles}>{option.description}</span>
            </div>
          </RadioBox>
        ))}
      </RadioBoxGroup>
    </div>
  );
}

export const StepOptions = connect(
  (state: WizardState) => ({
    style: state.options.style,
  }),
  {
    onSetStyle: setStyle,
  }
)(UnconnectedStepOptions);
