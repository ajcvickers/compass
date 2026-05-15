import React from 'react';
import { expect } from 'chai';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@mongodb-js/testing-library-compass';
import {
  openWizard,
  selectLanguage,
  setPocoSource,
  setStyle,
  wizardReducer,
} from '../../modules/wizard';
import { StepModel } from './step-model';

function renderStep(
  initialise?: (store: ReturnType<typeof createStore>) => void
) {
  const store = createStore(wizardReducer);
  store.dispatch(openWizard({ inputMql: '[]', namespace: 'a.b' }));
  store.dispatch(selectLanguage('csharp'));
  initialise?.(store as never);
  render(
    <Provider store={store as never}>
      <StepModel />
    </Provider>
  );
  return store;
}

describe('StepModel', function () {
  afterEach(() => cleanup());

  it('shows a "not needed" banner for the BSON style', function () {
    renderStep((store) => {
      store.dispatch(setStyle('bson'));
    });
    // Note the curly apostrophe in the user-facing copy.
    expect(screen.getByText(/doesn[’']t need a POCO/i)).to.exist;
    expect(screen.queryByTestId('wizard-poco-editor')).to.equal(null);
  });

  it('shows a "not needed" banner for the Python dict style', function () {
    renderStep((store) => {
      store.dispatch(setStyle('dict'));
    });
    expect(screen.getByText(/doesn[’']t need a typed model/i)).to.exist;
    expect(screen.queryByTestId('wizard-poco-editor')).to.equal(null);
  });

  it('renders the POCO editor for the Builders style', function () {
    renderStep((store) => {
      store.dispatch(setStyle('builders'));
      store.dispatch(setPocoSource('public class Doc { }'));
    });
    const editor = screen.getByTestId('wizard-poco-editor');
    expect(editor).to.exist;
    expect((editor as HTMLTextAreaElement).value).to.equal(
      'public class Doc { }'
    );
  });

  it('dispatches setPocoSource on edit', function () {
    const store = renderStep((s) => {
      s.dispatch(setStyle('linq'));
      s.dispatch(setPocoSource(''));
    });
    const editor = screen.getByTestId('wizard-poco-editor');
    fireEvent.change(editor, { target: { value: 'public class Doc {}' } });
    expect(store.getState().pocoSource).to.equal('public class Doc {}');
  });
});
