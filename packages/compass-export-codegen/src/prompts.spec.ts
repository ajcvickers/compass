import { expect } from 'chai';
import {
  POCO_INFERRER_SYSTEM_PROMPT,
  buildPocoInferrerUserMessage,
  buildRepairUserMessage,
  buildTranslatorSystemPrompt,
  buildTranslatorUserMessage,
} from './prompts';
import type { FewShotExample } from './types';

const SAMPLE_EXAMPLE: FewShotExample = {
  id: 'match-and-sort',
  language: 'csharp',
  style: 'builders',
  operators: ['$match', '$sort'],
  mql: 'db.movies.aggregate([{ $match: { year: 2000 } }])',
  source:
    'return collection.Aggregate().Match(Builders<Doc>.Filter.Eq(d => d.Year, 2000)).ToList();',
  notes: 'Simple match + sort.',
};

describe('buildTranslatorSystemPrompt', function () {
  describe('common contract', function () {
    it('contains the output contract and Run() signature for the result type', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'bson',
        examples: [],
        resultTypeName: 'BsonDocument',
      });
      expect(prompt).to.include('## Output contract');
      expect(prompt).to.include(
        'public static IEnumerable<BsonDocument> Run(IMongoCollection<BsonDocument> collection)'
      );
    });

    it('uses the POCO name as the collection type for non-bson styles', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('IMongoCollection<Doc> collection');
    });

    it('uses BsonDocument as the collection type for the bson style regardless of result type', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'bson',
        examples: [],
        resultTypeName: 'BsonDocument',
      });
      expect(prompt).to.include('IMongoCollection<BsonDocument> collection');
    });

    it('emits BsonDocument return guidance when result type is BsonDocument', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        resultTypeName: 'BsonDocument',
      });
      expect(prompt).to.match(/already yields `BsonDocument`/);
    });

    it('emits POCO-preserving return guidance when result type is the POCO', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('preserves the `Doc` shape');
      expect(prompt).to.match(/do NOT call `\.ToBsonDocument\(\)`/);
    });
  });

  describe('style block selection', function () {
    it('includes the BSON style block when style is bson', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'bson',
        examples: [],
        resultTypeName: 'BsonDocument',
      });
      expect(prompt).to.include('## Style: BsonDocument');
      expect(prompt).to.not.include('## Style: Builders<T>');
      expect(prompt).to.not.include('## Style: LINQ');
    });

    it('includes the Builders style block when style is builders', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('## Style: Builders<T>');
      expect(prompt).to.not.include('## Style: BsonDocument');
      expect(prompt).to.not.include('## Style: LINQ');
    });

    it('includes the LINQ style block when style is linq', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'linq',
        examples: [],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('## Style: LINQ');
      expect(prompt).to.not.include('## Style: BsonDocument');
      expect(prompt).to.not.include('## Style: Builders<T>');
    });
  });

  describe('POCO block', function () {
    it('includes the POCO block for builders style when pocoSource is provided', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        pocoSource: 'public class Doc { public int Year { get; set; } }',
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('## Available POCO');
      expect(prompt).to.include('public class Doc');
    });

    it('omits the POCO block for bson style even when pocoSource is provided', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'bson',
        examples: [],
        pocoSource: 'public class Doc { }',
        resultTypeName: 'BsonDocument',
      });
      expect(prompt).to.not.include('## Available POCO');
    });

    it('omits the POCO block when pocoSource is empty or whitespace', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        pocoSource: '   ',
        resultTypeName: 'Doc',
      });
      expect(prompt).to.not.include('## Available POCO');
    });
  });

  describe('examples block', function () {
    it('omits the examples section when no examples are provided', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.not.include('## Examples');
    });

    it('renders one example with its id, MQL, C# and notes', function () {
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [SAMPLE_EXAMPLE],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('## Examples');
      expect(prompt).to.include('### Example 1 (match-and-sort)');
      expect(prompt).to.include(SAMPLE_EXAMPLE.mql);
      expect(prompt).to.include(SAMPLE_EXAMPLE.source);
      expect(prompt).to.include(`Notes: ${SAMPLE_EXAMPLE.notes}`);
    });

    it('renders multiple examples with sequential numbering', function () {
      const second: FewShotExample = {
        ...SAMPLE_EXAMPLE,
        id: 'group',
        mql: 'db.movies.aggregate([{ $group: { _id: "$year" } }])',
      };
      const prompt = buildTranslatorSystemPrompt({
        style: 'builders',
        examples: [SAMPLE_EXAMPLE, second],
        resultTypeName: 'Doc',
      });
      expect(prompt).to.include('### Example 1 (match-and-sort)');
      expect(prompt).to.include('### Example 2 (group)');
    });
  });
});

describe('buildTranslatorUserMessage', function () {
  it('renders raw MQL and normalized JSON in fenced blocks', function () {
    const msg = buildTranslatorUserMessage(
      'db.movies.aggregate([{ $match: { year: 2000 } }])',
      '[{"$match":{"year":2000}}]'
    );
    expect(msg).to.include('Translate this MQL aggregation pipeline to C#.');
    expect(msg).to.include('db.movies.aggregate([{ $match: { year: 2000 } }])');
    expect(msg).to.include('[{"$match":{"year":2000}}]');
    expect(msg).to.include('Normalized canonical-JSON pipeline');
  });
});

describe('buildRepairUserMessage', function () {
  it('renders prior code and diagnostics in fenced blocks', function () {
    const msg = buildRepairUserMessage(
      'return collection.Find({}).ToList();',
      "Line 1: CS0103: The name 'Find' does not exist"
    );
    expect(msg).to.include('The previous attempt failed to compile.');
    expect(msg).to.include("Line 1: CS0103: The name 'Find' does not exist");
    expect(msg).to.include('return collection.Find({}).ToList();');
    expect(msg).to.include('Keep the same output contract');
  });
});

describe('buildPocoInferrerUserMessage', function () {
  it('embeds the normalized pipeline in a fenced JSON block', function () {
    const msg = buildPocoInferrerUserMessage('[{"$match":{"year":2000}}]');
    expect(msg).to.include('Infer a POCO `Doc`');
    expect(msg).to.include('[{"$match":{"year":2000}}]');
  });
});

describe('POCO_INFERRER_SYSTEM_PROMPT', function () {
  it('describes the output contract and BsonElement requirement', function () {
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('## Output contract');
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('[BsonElement(');
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('[BsonId]');
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('[BsonIgnoreExtraElements]');
  });

  it('explains type inference rules', function () {
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('## Type inference');
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('Numeric context');
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('Date context');
    expect(POCO_INFERRER_SYSTEM_PROMPT).to.include('Nested path');
  });
});
