import { expect } from 'chai';
import { topKExamples } from './example-retriever';
import { EXAMPLES } from './example-corpus';
import type { FewShotExample } from './types';

const FIXTURE_CORPUS: readonly FewShotExample[] = [
  {
    id: 'bson-a',
    language: 'csharp',
    style: 'bson',
    operators: ['$match'],
    mql: 'a',
    source: 'a',
    notes: '',
  },
  {
    id: 'bson-b',
    language: 'csharp',
    style: 'bson',
    operators: ['$match', '$group', '$sum'],
    mql: 'b',
    source: 'b',
    notes: '',
  },
  {
    id: 'bson-c',
    language: 'csharp',
    style: 'bson',
    operators: ['$match', '$group', '$sum', '$sort'],
    mql: 'c',
    source: 'c',
    notes: '',
  },
  {
    id: 'builders-a',
    language: 'csharp',
    style: 'builders',
    operators: ['$match'],
    mql: 'a',
    source: 'a',
    notes: '',
  },
];

describe('topKExamples', function () {
  it('filters by style', function () {
    const result = topKExamples(
      new Set(['$match']),
      'builders',
      10,
      FIXTURE_CORPUS
    );
    expect(result.map((e) => e.id)).to.deep.equal(['builders-a']);
  });

  it('ranks higher overlap first', function () {
    const result = topKExamples(
      new Set(['$match', '$group', '$sum', '$sort']),
      'bson',
      10,
      FIXTURE_CORPUS
    );
    expect(result.map((e) => e.id)).to.deep.equal([
      'bson-c',
      'bson-b',
      'bson-a',
    ]);
  });

  it('breaks overlap ties by preferring fewer extra operators', function () {
    // Both bson-a (1/1 overlap, 0 extra) and bson-b (1/3 overlap, 2 extra)
    // have overlap=1. We want the tighter fit (bson-a) first.
    const result = topKExamples(
      new Set(['$match']),
      'bson',
      10,
      FIXTURE_CORPUS
    );
    expect(result.map((e) => e.id)).to.deep.equal([
      'bson-a',
      'bson-b',
      'bson-c',
    ]);
  });

  it('breaks remaining ties by id for determinism', function () {
    const ties: readonly FewShotExample[] = [
      {
        id: 'bson-z',
        language: 'csharp',
        style: 'bson',
        operators: [],
        mql: '',
        source: '',
        notes: '',
      },
      {
        id: 'bson-a',
        language: 'csharp',
        style: 'bson',
        operators: [],
        mql: '',
        source: '',
        notes: '',
      },
    ];
    const result = topKExamples(new Set(), 'bson', 10, ties);
    expect(result.map((e) => e.id)).to.deep.equal(['bson-a', 'bson-z']);
  });

  it('limits results to k', function () {
    const result = topKExamples(
      new Set(['$match', '$group', '$sum', '$sort']),
      'bson',
      2,
      FIXTURE_CORPUS
    );
    expect(result).to.have.length(2);
    expect(result.map((e) => e.id)).to.deep.equal(['bson-c', 'bson-b']);
  });

  it('defaults k to 3', function () {
    const result = topKExamples(
      new Set(['$match', '$group', '$sum', '$sort']),
      'bson',
      undefined,
      FIXTURE_CORPUS
    );
    expect(result).to.have.length(3);
  });

  it('returns an empty list when k is zero', function () {
    const result = topKExamples(new Set(['$match']), 'bson', 0, FIXTURE_CORPUS);
    expect(result).to.deep.equal([]);
  });

  it('returns an empty list when no examples match the style', function () {
    const result = topKExamples(
      new Set(['$match']),
      'linq',
      10,
      FIXTURE_CORPUS
    );
    expect(result).to.deep.equal([]);
  });

  it('uses the bundled corpus by default', function () {
    // Smoke test that the default-corpus call path works end-to-end. Asserts
    // only on style filtering — content of the corpus is covered separately.
    const result = topKExamples(new Set(['$match']), 'builders');
    expect(result.length).to.be.greaterThan(0);
    expect(result.every((e) => e.style === 'builders')).to.equal(true);
  });
});

describe('EXAMPLES corpus', function () {
  it('has entries for every style', function () {
    const styles = new Set(EXAMPLES.map((e) => e.style));
    expect(styles).to.deep.equal(new Set(['bson', 'builders', 'linq']));
  });

  it('has unique ids', function () {
    const ids = EXAMPLES.map((e) => e.id);
    expect(new Set(ids).size).to.equal(ids.length);
  });

  it('has non-empty mql and source for every entry', function () {
    for (const e of EXAMPLES) {
      expect(e.mql, `entry ${e.id} should have mql`).to.have.length.greaterThan(
        0
      );
      expect(
        e.source,
        `entry ${e.id} should have source`
      ).to.have.length.greaterThan(0);
    }
  });
});
