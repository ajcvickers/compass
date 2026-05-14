import { expect } from 'chai';
import { extractCSharp } from './llm-response-parser';

describe('extractCSharp', function () {
  it('extracts a fenced csharp block', function () {
    const response = `Here you go:
\`\`\`csharp
return collection.Aggregate().ToList();
\`\`\``;
    expect(extractCSharp(response)).to.equal(
      'return collection.Aggregate().ToList();'
    );
  });

  it('extracts a fenced cs block', function () {
    const response = '```cs\nreturn 1;\n```';
    expect(extractCSharp(response)).to.equal('return 1;');
  });

  it('extracts a fenced c# block', function () {
    const response = '```c#\nreturn 1;\n```';
    expect(extractCSharp(response)).to.equal('return 1;');
  });

  it('extracts the first block when multiple are present', function () {
    const response = `\`\`\`csharp
return 1;
\`\`\`
And here is another:
\`\`\`csharp
return 2;
\`\`\``;
    expect(extractCSharp(response)).to.equal('return 1;');
  });

  it('preserves multi-line bodies and inner whitespace', function () {
    const response = `\`\`\`csharp
return collection
    .Aggregate()
    .Match(Builders<Doc>.Filter.Eq(d => d.Year, 2000))
    .ToList();
\`\`\``;
    expect(extractCSharp(response)).to.equal(
      `return collection
    .Aggregate()
    .Match(Builders<Doc>.Filter.Eq(d => d.Year, 2000))
    .ToList();`
    );
  });

  it('falls back to the trimmed response when no fence is present', function () {
    const response = '  return collection.Aggregate().ToList();  ';
    expect(extractCSharp(response)).to.equal(
      'return collection.Aggregate().ToList();'
    );
  });

  it('throws on empty input', function () {
    expect(() => extractCSharp('')).to.throw('Empty LLM response.');
    expect(() => extractCSharp('   \n  ')).to.throw('Empty LLM response.');
  });
});
