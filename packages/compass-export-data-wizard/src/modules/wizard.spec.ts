import { expect } from 'chai';
import {
  INITIAL_STATE,
  WIZARD_STEPS,
  canGoBack,
  canGoForward,
  closeWizard,
  currentStepIsComplete,
  goToStep,
  nextStep,
  openWizard,
  prevStep,
  selectLanguage,
  setStyle,
  wizardReducer,
} from './wizard';

describe('wizardReducer', function () {
  it('returns the initial state for an unknown action', function () {
    const state = wizardReducer(undefined, { type: '@@INIT' });
    expect(state).to.deep.equal(INITIAL_STATE);
  });

  it('opens the wizard with the provided MQL and namespace', function () {
    const state = wizardReducer(
      undefined,
      openWizard({
        inputMql: '[{ $match: { rated: "PG-13" } }]',
        namespace: 'sample_mflix.movies',
      })
    );
    expect(state.isOpen).to.equal(true);
    expect(state.inputMql).to.equal('[{ $match: { rated: "PG-13" } }]');
    expect(state.namespace).to.equal('sample_mflix.movies');
    expect(state.step).to.equal('language');
  });

  it('resets all state on close', function () {
    const opened = wizardReducer(
      undefined,
      openWizard({ inputMql: '[]', namespace: 'a.b' })
    );
    const advanced = wizardReducer(opened, nextStep());
    const closed = wizardReducer(advanced, closeWizard());
    expect(closed).to.deep.equal(INITIAL_STATE);
  });

  it('advances forward on nextStep', function () {
    const opened = wizardReducer(
      undefined,
      openWizard({ inputMql: '[]', namespace: 'a.b' })
    );
    const advanced = wizardReducer(opened, nextStep());
    expect(advanced.step).to.equal('options');
  });

  it('clamps nextStep at the last step', function () {
    let state = wizardReducer(
      undefined,
      openWizard({ inputMql: '[]', namespace: 'a.b' })
    );
    for (let i = 0; i < WIZARD_STEPS.length * 2; i++) {
      state = wizardReducer(state, nextStep());
    }
    expect(state.step).to.equal('result');
  });

  it('goes backward on prevStep', function () {
    let state = wizardReducer(
      undefined,
      openWizard({ inputMql: '[]', namespace: 'a.b' })
    );
    state = wizardReducer(state, nextStep());
    state = wizardReducer(state, prevStep());
    expect(state.step).to.equal('language');
  });

  it('clamps prevStep at the first step', function () {
    const state = wizardReducer(
      wizardReducer(
        undefined,
        openWizard({ inputMql: '[]', namespace: 'a.b' })
      ),
      prevStep()
    );
    expect(state.step).to.equal('language');
  });

  it('jumps directly to a named step', function () {
    const state = wizardReducer(
      wizardReducer(
        undefined,
        openWizard({ inputMql: '[]', namespace: 'a.b' })
      ),
      goToStep('result')
    );
    expect(state.step).to.equal('result');
  });

  describe('navigation predicates', function () {
    it('canGoBack is false on the first step', function () {
      let state = wizardReducer(
        undefined,
        openWizard({ inputMql: '[]', namespace: 'a.b' })
      );
      state = wizardReducer(state, selectLanguage('csharp'));
      expect(canGoBack(state)).to.equal(false);
      expect(canGoForward(state)).to.equal(true);
    });

    it('canGoForward is false on the language step until a language is picked', function () {
      const state = wizardReducer(
        undefined,
        openWizard({ inputMql: '[]', namespace: 'a.b' })
      );
      expect(currentStepIsComplete(state)).to.equal(false);
      expect(canGoForward(state)).to.equal(false);
    });

    it('canGoForward becomes true on the language step once C# is selected', function () {
      const state = wizardReducer(
        wizardReducer(
          undefined,
          openWizard({ inputMql: '[]', namespace: 'a.b' })
        ),
        selectLanguage('csharp')
      );
      expect(currentStepIsComplete(state)).to.equal(true);
      expect(canGoForward(state)).to.equal(true);
    });

    it('canGoForward is false on the last step', function () {
      const state = wizardReducer(
        wizardReducer(
          undefined,
          openWizard({ inputMql: '[]', namespace: 'a.b' })
        ),
        goToStep('result')
      );
      expect(canGoForward(state)).to.equal(false);
      expect(canGoBack(state)).to.equal(true);
    });
  });

  describe('selectLanguage', function () {
    it('records the chosen language on state', function () {
      const state = wizardReducer(
        wizardReducer(
          undefined,
          openWizard({ inputMql: '[]', namespace: 'a.b' })
        ),
        selectLanguage('csharp')
      );
      expect(state.language).to.equal('csharp');
    });
  });

  describe('setStyle', function () {
    it('records the chosen style on state.options.style', function () {
      const state = wizardReducer(
        wizardReducer(
          undefined,
          openWizard({ inputMql: '[]', namespace: 'a.b' })
        ),
        setStyle('builders')
      );
      expect(state.options.style).to.equal('builders');
    });

    it('preserves other state when changing style', function () {
      let state = wizardReducer(
        undefined,
        openWizard({ inputMql: '[{ $match: {} }]', namespace: 'a.b' })
      );
      state = wizardReducer(state, selectLanguage('csharp'));
      state = wizardReducer(state, setStyle('linq'));
      expect(state.language).to.equal('csharp');
      expect(state.inputMql).to.equal('[{ $match: {} }]');
      expect(state.options.style).to.equal('linq');
    });
  });
});
