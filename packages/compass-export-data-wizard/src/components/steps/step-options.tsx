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
    description:
      'Untyped BSON expressions. Closest to the raw pipeline. No POCO needed.',
  },
  {
    value: 'builders',
    label: 'Builders<T>',
    description:
      'Typed fluent aggregate using Builders<Doc>.Filter, .Sort, .Group, etc.',
  },
  {
    value: 'linq',
    label: 'LINQ',
    description:
      'collection.AsQueryable() + LINQ operators (.Where, .GroupBy).',
  },
];

const groupStyles = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: spacing[200],
});

const introStyles = css({
  marginBottom: spacing[300],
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
            value={option.value}
            checked={option.value === style}
          >
            <strong>{option.label}</strong>
            <br />
            {option.description}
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
