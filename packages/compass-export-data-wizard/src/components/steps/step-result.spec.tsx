import React from 'react';
import { expect } from 'chai';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { cleanup, render, screen } from '@mongodb-js/testing-library-compass';
import {
  appendProgress,
  generationFailure,
  generationSuccess,
  openWizard,
  selectLanguage,
  startGeneration,
  wizardReducer,
} from '../../modules/wizard';
import { StepResult } from './step-result';

function renderStep(
  initialise?: (store: ReturnType<typeof createStore>) => void
) {
  const store = createStore(wizardReducer);
  store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
  store.dispatch(selectLanguage('csharp'));
  initialise?.(store as never);
  render(
    <Provider store={store as never}>
      <StepResult />
    </Provider>
  );
  return store;
}

describe('StepResult', function () {
  afterEach(() => cleanup());

  it('renders a "not finished" message when idle', function () {
    renderStep();
    expect(screen.getByText(/not finished/i)).to.exist;
    expect(screen.queryByTestId('wizard-result-code')).to.equal(null);
  });

  it('renders the code and success banner on completion', function () {
    renderStep((store) => {
      store.dispatch(startGeneration());
      store.dispatch(
        generationSuccess('public static class Query { /* ... */ }')
      );
    });
    expect(screen.getByText(/compiled successfully/i)).to.exist;
    const code = screen.getByTestId('wizard-result-code');
    expect(code.textContent).to.include('public static class Query');
  });

  it('renders the failure banner with the message on failure', function () {
    renderStep((store) => {
      store.dispatch(startGeneration());
      store.dispatch(generationFailure('return BAD;', 'no match for BAD'));
    });
    expect(screen.getByText('no match for BAD')).to.exist;
    const code = screen.getByTestId('wizard-result-code');
    expect(code.textContent).to.include('return BAD;');
  });

  it('surfaces the last failed attempt details when present', function () {
    renderStep((store) => {
      store.dispatch(startGeneration());
      store.dispatch(
        appendProgress({
          tier: 'escalation',
          attempt: 2,
          message: 'compile failed',
          outcome: 'failure',
        })
      );
      store.dispatch(generationFailure('return BAD;', 'compile error'));
    });
    const summary = screen.getByTestId('wizard-result-last-attempt');
    expect(summary.textContent).to.include('escalation');
    expect(summary.textContent).to.include('attempt 2');
    expect(summary.textContent).to.include('compile failed');
  });
});
