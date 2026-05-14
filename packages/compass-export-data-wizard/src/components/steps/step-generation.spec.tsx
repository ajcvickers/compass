import React from 'react';
import { expect } from 'chai';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import {
  cleanup,
  render,
  screen,
  userEvent,
} from '@mongodb-js/testing-library-compass';
import {
  appendProgress,
  generationFailure,
  generationSuccess,
  openWizard,
  selectLanguage,
  startGeneration,
  wizardReducer,
} from '../../modules/wizard';
import { StepGeneration } from './step-generation';

function renderStep(
  initialise?: (store: ReturnType<typeof createStore>) => void
) {
  const store = createStore(wizardReducer);
  store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
  store.dispatch(selectLanguage('csharp'));
  initialise?.(store as never);
  render(
    <Provider store={store as never}>
      <StepGeneration />
    </Provider>
  );
  return store;
}

describe('StepGeneration', function () {
  afterEach(() => cleanup());

  it('renders the idle header before generation starts', function () {
    renderStep();
    expect(screen.getByTestId('wizard-generation-idle')).to.exist;
    expect(screen.queryByTestId('wizard-progress-list')).to.equal(null);
  });

  it('shows progress entries and the running header while in progress', function () {
    renderStep((store) => {
      store.dispatch(startGeneration());
      store.dispatch(
        appendProgress({
          tier: 'deterministic',
          message: 'transpiling',
          outcome: 'pending',
        })
      );
      store.dispatch(
        appendProgress({
          tier: 'primary',
          attempt: 1,
          message: 'asking the model',
          outcome: 'pending',
        })
      );
    });
    expect(screen.getByTestId('wizard-generation-running')).to.exist;
    const entries = screen.getAllByTestId('wizard-progress-entry');
    expect(entries).to.have.length(2);
  });

  it('renders the success header on completion', function () {
    renderStep((store) => {
      store.dispatch(startGeneration());
      store.dispatch(generationSuccess('return 1;'));
    });
    expect(screen.getByTestId('wizard-generation-success')).to.exist;
  });

  it('renders the failure header and banner on failure', function () {
    renderStep((store) => {
      store.dispatch(startGeneration());
      store.dispatch(generationFailure('return BAD;', 'compile error'));
    });
    expect(screen.getByTestId('wizard-generation-failed')).to.exist;
    expect(screen.getByTestId('wizard-generation-error')).to.have.text(
      'compile error'
    );
  });

  it('dispatches cancelGeneration when Cancel is clicked while running', function () {
    const store = renderStep((s) => {
      s.dispatch(startGeneration());
    });
    expect(store.getState().generation.phase).to.equal('running');
    userEvent.click(screen.getByTestId('wizard-generation-cancel'));
    expect(store.getState().generation.phase).to.equal('idle');
  });

  it('does not render the Cancel button when not running', function () {
    renderStep();
    expect(screen.queryByTestId('wizard-generation-cancel')).to.equal(null);
  });
});
