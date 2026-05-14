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
  closeWizard,
  goToStep,
  openWizard,
  selectLanguage,
  wizardReducer,
} from '../modules/wizard';
import { WizardModal } from './wizard-modal';

function renderWithStore(store = createStore(wizardReducer)) {
  render(
    <Provider store={store as never}>
      <WizardModal />
    </Provider>
  );
  return store;
}

describe('WizardModal', function () {
  afterEach(() => cleanup());

  it('does not render any step content when closed', function () {
    renderWithStore();
    expect(screen.queryByTestId('wizard-step-language')).to.equal(null);
  });

  it('renders the first step when opened', function () {
    const store = createStore(wizardReducer);
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    renderWithStore(store);
    expect(screen.getByTestId('wizard-step-language')).to.exist;
  });

  it('disables Back on the first step and Next on the last', function () {
    const store = createStore(wizardReducer);
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    store.dispatch(selectLanguage('csharp'));
    renderWithStore(store);

    expect(
      screen.getByTestId('wizard-back').getAttribute('aria-disabled')
    ).to.equal('true');
    expect(
      screen.getByTestId('wizard-next').getAttribute('aria-disabled')
    ).to.equal('false');

    store.dispatch(goToStep('result'));

    expect(
      screen.getByTestId('wizard-next').getAttribute('aria-disabled')
    ).to.equal('true');
    expect(
      screen.getByTestId('wizard-back').getAttribute('aria-disabled')
    ).to.equal('false');
  });

  it('keeps Next disabled on the language step until a language is selected', function () {
    const store = createStore(wizardReducer);
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    renderWithStore(store);
    expect(
      screen.getByTestId('wizard-next').getAttribute('aria-disabled')
    ).to.equal('true');
    store.dispatch(selectLanguage('csharp'));
    expect(
      screen.getByTestId('wizard-next').getAttribute('aria-disabled')
    ).to.equal('false');
  });

  it('advances steps when Next is clicked', function () {
    const store = createStore(wizardReducer);
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    store.dispatch(selectLanguage('csharp'));
    renderWithStore(store);

    expect(screen.getByTestId('wizard-step-language')).to.exist;
    userEvent.click(screen.getByTestId('wizard-next'));
    expect(screen.getByTestId('wizard-step-options')).to.exist;
  });

  it('closes when Cancel is clicked', function () {
    const store = createStore(wizardReducer);
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    renderWithStore(store);

    expect(screen.getByTestId('wizard-step-language')).to.exist;
    userEvent.click(screen.getByTestId('wizard-cancel'));
    expect(screen.queryByTestId('wizard-step-language')).to.equal(null);
  });

  it('resets to the first step on close + reopen', function () {
    const store = createStore(wizardReducer);
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    store.dispatch(goToStep('result'));
    store.dispatch(closeWizard());
    store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
    renderWithStore(store);
    expect(screen.getByTestId('wizard-step-language')).to.exist;
  });
});
