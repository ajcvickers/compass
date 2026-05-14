import React from 'react';
import { connect } from 'react-redux';
import {
  Body,
  RadioBox,
  RadioBoxGroup,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import { type WizardLanguage, type WizardState } from '../../modules/wizard';
import { selectLanguage } from '../../modules/codegen-thunk';

interface LanguageOption {
  value: string;
  label: string;
  description: string;
  // The wizard language to record when this option is selected. Absent for
  // placeholder slots that are visually present but disabled.
  language?: WizardLanguage;
}

// The wizard ships with C# only — the other entries are placeholder slots so
// the layout doesn't have to change when we add a second language.
const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  {
    value: 'csharp',
    label: 'C# / .NET',
    description: 'MongoDB.Driver 3.x',
    language: 'csharp',
  },
  {
    value: 'placeholder-java',
    label: 'Java (coming soon)',
    description: 'mongodb-driver-sync',
  },
  {
    value: 'placeholder-python',
    label: 'Python (coming soon)',
    description: 'PyMongo',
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

interface StepLanguageProps {
  language: WizardLanguage | null;
  onSelect: (language: WizardLanguage) => void;
}

export function UnconnectedStepLanguage({
  language,
  onSelect,
}: StepLanguageProps) {
  return (
    <div data-testid="wizard-step-language">
      <Body className={introStyles}>
        Choose the language you want to generate code in.
      </Body>
      <RadioBoxGroup
        className={groupStyles}
        value={language ?? ''}
        onChange={(e) => {
          const value = e.target.value;
          const option = LANGUAGE_OPTIONS.find((o) => o.value === value);
          if (option?.language) {
            onSelect(option.language);
          }
        }}
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <RadioBox
            key={option.value}
            value={option.value}
            disabled={!option.language}
            checked={option.language === language}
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

export const StepLanguage = connect(
  (state: WizardState) => ({
    language: state.language,
  }),
  {
    onSelect: selectLanguage,
  }
)(UnconnectedStepLanguage);
