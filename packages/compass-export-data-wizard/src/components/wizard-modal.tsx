import React from 'react';
import { connect } from 'react-redux';
import {
  Button,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  css,
  spacing,
} from '@mongodb-js/compass-components';
import {
  canGoBack,
  canGoForward,
  closeWizard,
  prevStep,
  type WizardState,
  type WizardStep,
} from '../modules/wizard';
import { nextStepFromCurrent } from '../modules/codegen-thunk';
import { StepLanguage } from './steps/step-language';
import { StepOptions } from './steps/step-options';
import { StepModel } from './steps/step-model';
import { StepGeneration } from './steps/step-generation';
import { StepResult } from './steps/step-result';

function stepTitle(step: WizardStep): string {
  switch (step) {
    case 'language':
      return 'Choose a target language';
    case 'options':
      return 'Set generation options';
    case 'model':
      return 'Preview the inferred model';
    case 'generation':
      return 'Generating code';
    case 'result':
      return 'Review your code';
  }
}

const footerStyles = css({
  display: 'flex',
  gap: spacing[200],
  justifyContent: 'flex-end',
});

interface WizardModalProps {
  isOpen: boolean;
  step: WizardStep;
  canBack: boolean;
  canNext: boolean;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
}

export function UnconnectedWizardModal({
  isOpen,
  step,
  canBack,
  canNext,
  onClose,
  onNext,
  onPrev,
}: WizardModalProps) {
  return (
    <Modal
      data-testid="export-data-wizard-modal"
      open={isOpen}
      size="default"
      setOpen={(value) => {
        if (!value) onClose();
      }}
    >
      <ModalHeader title={stepTitle(step)} />
      <ModalBody>{renderStep(step)}</ModalBody>
      <ModalFooter>
        <div className={footerStyles}>
          <Button onClick={onClose} data-testid="wizard-cancel">
            Cancel
          </Button>
          <Button
            onClick={onPrev}
            disabled={!canBack}
            data-testid="wizard-back"
          >
            Back
          </Button>
          <Button
            variant="primary"
            onClick={onNext}
            disabled={!canNext}
            data-testid="wizard-next"
          >
            Next
          </Button>
        </div>
      </ModalFooter>
    </Modal>
  );
}

function renderStep(step: WizardStep) {
  switch (step) {
    case 'language':
      return <StepLanguage />;
    case 'options':
      return <StepOptions />;
    case 'model':
      return <StepModel />;
    case 'generation':
      return <StepGeneration />;
    case 'result':
      return <StepResult />;
  }
}

export const WizardModal = connect(
  (state: WizardState) => ({
    isOpen: state.isOpen,
    step: state.step,
    canBack: canGoBack(state),
    canNext: canGoForward(state),
  }),
  {
    onClose: closeWizard,
    onNext: nextStepFromCurrent,
    onPrev: prevStep,
  }
)(UnconnectedWizardModal);
