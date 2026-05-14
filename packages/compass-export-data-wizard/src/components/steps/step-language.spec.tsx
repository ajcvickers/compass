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
import { wizardReducer, openWizard } from '../../modules/wizard';
import { StepLanguage } from './step-language';

function renderStep() {
  const store = createStore(wizardReducer);
  store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
  render(
    <Provider store={store as never}>
      <StepLanguage />
    </Provider>
  );
  return store;
}

function inputByValue(value: string): HTMLInputElement | null {
  return document.querySelector(
    `input[value="${value}"]`
  ) as HTMLInputElement | null;
}

describe('StepLanguage', function () {
  afterEach(() => cleanup());

  it('renders the supported and placeholder options', function () {
    renderStep();
    expect(screen.getByText('C# / .NET')).to.exist;
    expect(screen.getByText('Java (coming soon)')).to.exist;
    expect(screen.getByText('Python (coming soon)')).to.exist;
  });

  it('clicking a placeholder option does not change the selected language', function () {
    const store = renderStep();
    expect(store.getState().language).to.equal(null);
    const java = inputByValue('placeholder-java');
    expect(java, 'Java input was rendered').to.exist;
    try {
      userEvent.click(java!, undefined, { skipPointerEventsCheck: true });
    } catch {
      // userEvent may refuse the click for a truly disabled element — that's
      // exactly the behaviour we want.
    }
    expect(store.getState().language).to.equal(null);
  });

  it('dispatches selectLanguage when C# is clicked', function () {
    const store = renderStep();
    expect(store.getState().language).to.equal(null);
    const csharp = inputByValue('csharp');
    expect(csharp, 'C# input was rendered').to.exist;
    userEvent.click(csharp!, undefined, {
      // LeafyGreen RadioBox sets pointer-events:none on the hidden input.
      skipPointerEventsCheck: true,
    });
    expect(store.getState().language).to.equal('csharp');
  });
});
