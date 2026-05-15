import React from 'react';
import { connect } from 'react-redux';
import {
  Body,
  Checkbox,
  RadioBox,
  RadioBoxGroup,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import {
  setForceLlm,
  setStyle,
  type WizardLanguage,
  type WizardState,
  type WizardStyle,
} from '../../modules/wizard';

interface StyleOption {
  value: WizardStyle;
  label: string;
  description: string;
}

const CSHARP_STYLE_OPTIONS: readonly StyleOption[] = [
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

const PYTHON_STYLE_OPTIONS: readonly StyleOption[] = [
  {
    value: 'dict',
    label: 'dict (pymongo)',
    description: 'Raw dicts via collection.aggregate(...).',
  },
];

const JAVA_STYLE_OPTIONS: readonly StyleOption[] = [
  {
    value: 'document',
    label: 'Document',
    description: 'Raw Document pipelines. No POJO needed.',
  },
  {
    value: 'pojo',
    label: 'POJO + Aggregates',
    description: 'Typed MongoCollection + Aggregates / Filters helpers.',
  },
];

function styleOptionsFor(
  language: WizardLanguage | null
): readonly StyleOption[] {
  if (language === 'python') return PYTHON_STYLE_OPTIONS;
  if (language === 'java') return JAVA_STYLE_OPTIONS;
  return CSHARP_STYLE_OPTIONS;
}

function introTextFor(language: WizardLanguage | null): string {
  if (language === 'python') {
    return 'Choose the Python style for the generated code. You can change this later and re-run generation.';
  }
  if (language === 'java') {
    return 'Choose the Java style for the generated code. You can change this later and re-run generation.';
  }
  return 'Choose the C# style for the generated code. You can change this later and re-run generation.';
}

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

// Whether the current (language, style) pair has a deterministic transpiler
// path that the user could plausibly want to skip. Other (language, style)
// combinations always go through the LLM, so the toggle would be a no-op
// and we hide it.
function hasDeterministicPath(
  language: WizardLanguage | null,
  style: WizardStyle
): boolean {
  if (language === 'csharp' && style === 'bson') return true;
  if (language === 'python' && style === 'dict') return true;
  if (language === 'java' && style === 'document') return true;
  return false;
}

const forceLlmRowStyles = css({
  marginTop: spacing[400],
  display: 'flex',
  flexDirection: 'column',
  gap: spacing[100],
});

interface StepOptionsProps {
  language: WizardLanguage | null;
  style: WizardStyle;
  forceLlm: boolean;
  onSetStyle: (style: WizardStyle) => void;
  onSetForceLlm: (forceLlm: boolean) => void;
}

export function UnconnectedStepOptions({
  language,
  style,
  forceLlm,
  onSetStyle,
  onSetForceLlm,
}: StepOptionsProps) {
  const options = styleOptionsFor(language);
  const validValues = new Set(options.map((o) => o.value));
  return (
    <div data-testid="wizard-step-options">
      <Body className={introStyles}>{introTextFor(language)}</Body>
      <RadioBoxGroup
        className={groupStyles}
        value={style}
        onChange={(e) => {
          const value = e.target.value as WizardStyle;
          if (validValues.has(value)) {
            onSetStyle(value);
          }
        }}
      >
        {options.map((option) => (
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

      {hasDeterministicPath(language, style) && (
        <div className={forceLlmRowStyles}>
          <Checkbox
            data-testid="wizard-options-force-llm"
            checked={forceLlm}
            onChange={(e) => onSetForceLlm(e.target.checked)}
            label="Skip the deterministic transpiler"
            description="Forces the LLM to generate the code even though this style has a deterministic path. Slower and uses gateway credits — useful for prompt iteration or demos."
          />
        </div>
      )}
    </div>
  );
}

export const StepOptions = connect(
  (state: WizardState) => ({
    language: state.language,
    style: state.options.style,
    forceLlm: state.options.forceLlm,
  }),
  {
    onSetStyle: setStyle,
    onSetForceLlm: setForceLlm,
  }
)(UnconnectedStepOptions);
