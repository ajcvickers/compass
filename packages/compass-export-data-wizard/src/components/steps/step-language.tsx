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
    label: 'Java',
    description: 'Coming soon · mongodb-driver-sync',
  },
  {
    value: 'placeholder-python',
    label: 'Python',
    description: 'Coming soon · PyMongo',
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

// RadioBox shrinks its content to whatever its intrinsic width is and lays
// children out in an inline-row, so the label and description end up
// side-by-side and the text overflows. A min-width keeps the card
// consistent and a wrapping flex-column inside controls the stacking
// regardless of what RadioBox does outside.
//
// `flex: 0 0 auto` stops RadioBoxGroup from stretching the boxes to fill
// the row — we want them packed tightly against the modal's left edge.
const cardStyles = css({
  minWidth: '210px',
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
            className={cardStyles}
            value={option.value}
            disabled={!option.language}
            checked={option.language === language}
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

export const StepLanguage = connect(
  (state: WizardState) => ({
    language: state.language,
  }),
  {
    onSelect: selectLanguage,
  }
)(UnconnectedStepLanguage);
