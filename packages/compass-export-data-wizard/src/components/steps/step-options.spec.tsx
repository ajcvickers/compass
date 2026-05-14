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
  openWizard,
  selectLanguage,
  wizardReducer,
} from '../../modules/wizard';
import { StepOptions } from './step-options';

function renderStep() {
  const store = createStore(wizardReducer);
  store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
  store.dispatch(selectLanguage('csharp'));
  render(
    <Provider store={store as never}>
      <StepOptions />
    </Provider>
  );
  return store;
}

function inputByValue(value: string): HTMLInputElement | null {
  return document.querySelector(`input[value="${value}"]`);
}

describe('StepOptions', function () {
  afterEach(() => cleanup());

  it('renders the three C# style options', function () {
    renderStep();
    expect(screen.getByText('BsonDocument')).to.exist;
    expect(screen.getByText('Builders<T>')).to.exist;
    expect(screen.getByText('LINQ')).to.exist;
  });

  it('shows BSON as the default selection', function () {
    const store = renderStep();
    expect(store.getState().options.style).to.equal('bson');
    expect(inputByValue('bson')?.checked).to.equal(true);
    expect(inputByValue('builders')?.checked).to.equal(false);
    expect(inputByValue('linq')?.checked).to.equal(false);
  });

  it('dispatches setStyle when Builders is clicked', function () {
    const store = renderStep();
    const builders = inputByValue('builders');
    expect(builders, 'Builders input was rendered').to.exist;
    userEvent.click(builders!, undefined, { skipPointerEventsCheck: true });
    expect(store.getState().options.style).to.equal('builders');
  });

  it('dispatches setStyle when LINQ is clicked', function () {
    const store = renderStep();
    userEvent.click(inputByValue('linq')!, undefined, {
      skipPointerEventsCheck: true,
    });
    expect(store.getState().options.style).to.equal('linq');
  });
});
