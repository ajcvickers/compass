import React from 'react';
import { expect } from 'chai';
import sinon from 'sinon';
import { Provider } from 'react-redux';
import {
  cleanup,
  render,
  screen,
  userEvent,
} from '@mongodb-js/testing-library-compass';
import { openWizard } from '../../modules/wizard';
import { configureStore, type WizardStore } from '../../stores/wizard-store';
import { StepLanguage } from './step-language';

function renderStep(): { store: WizardStore; track: sinon.SinonStub } {
  const track = sinon.stub();
  const store = configureStore({
    translatorClient: { complete: sinon.stub() },
    dotnetValidatorClient: undefined,
    pythonValidatorClient: undefined,
    // sinon's stub signature is too permissive for TrackFunction's
    // narrowly-typed overloads; tests assert via track.firstCall.args.
    track: track as never,
    namespace: 'a.b',
  });
  store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
  render(
    <Provider store={store as never}>
      <StepLanguage />
    </Provider>
  );
  return { store, track };
}

function inputByValue(value: string): HTMLInputElement | null {
  return document.querySelector(`input[value="${value}"]`);
}

describe('StepLanguage', function () {
  afterEach(() => cleanup());

  it('renders the supported and placeholder options', function () {
    renderStep();
    expect(screen.getByText('C# / .NET')).to.exist;
    expect(screen.getByText('Python')).to.exist;
    expect(screen.getByText('Java')).to.exist;
    // Only Java remains as a placeholder; C# and Python are real targets.
    expect(screen.getAllByText('Coming soon').length).to.equal(1);
  });

  it('clicking a placeholder option does not change the selected language', function () {
    const { store } = renderStep();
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
    const { store } = renderStep();
    expect(store.getState().language).to.equal(null);
    const csharp = inputByValue('csharp');
    expect(csharp, 'C# input was rendered').to.exist;
    userEvent.click(csharp!, undefined, {
      // LeafyGreen RadioBox sets pointer-events:none on the hidden input.
      skipPointerEventsCheck: true,
    });
    expect(store.getState().language).to.equal('csharp');
  });

  it('fires a telemetry event when C# is selected', function () {
    const { track } = renderStep();
    userEvent.click(inputByValue('csharp')!, undefined, {
      skipPointerEventsCheck: true,
    });
    expect(track.called, 'track was called').to.equal(true);
    expect(track.firstCall.args[0]).to.equal(
      'Export Data Wizard Language Selected'
    );
    expect(track.firstCall.args[1]).to.deep.equal({ language: 'csharp' });
  });
});
