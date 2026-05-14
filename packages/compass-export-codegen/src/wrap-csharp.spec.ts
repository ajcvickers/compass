import { expect } from 'chai';
import { wrapCSharp } from './wrap-csharp';

describe('wrapCSharp', function () {
  it('emits the standard imports and namespace', function () {
    const out = wrapCSharp({ body: 'return null;', style: 'bson' });
    expect(out).to.include('using System;');
    expect(out).to.include('using System.Collections.Generic;');
    expect(out).to.include('using System.Linq;');
    expect(out).to.include('using MongoDB.Bson;');
    expect(out).to.include('using MongoDB.Bson.Serialization.Attributes;');
    expect(out).to.include('using MongoDB.Driver;');
    expect(out).to.include('using MongoDB.Driver.Linq;');
    expect(out).to.include('namespace Generated;');
  });

  it('uses BsonDocument for the bson style regardless of provided names', function () {
    const out = wrapCSharp({
      body: 'return null;',
      style: 'bson',
      collectionTypeName: 'Ignored',
    });
    expect(out).to.include(
      'IEnumerable<BsonDocument> Run(IMongoCollection<BsonDocument> collection)'
    );
  });

  it('defaults the collection type to Doc for non-bson styles', function () {
    const out = wrapCSharp({ body: 'return null;', style: 'builders' });
    expect(out).to.include('IMongoCollection<Doc> collection');
    expect(out).to.include('IEnumerable<Doc>');
  });

  it('honours an explicit resultTypeName different from the collection type', function () {
    const out = wrapCSharp({
      body: 'return null;',
      style: 'builders',
      resultTypeName: 'BsonDocument',
    });
    expect(out).to.include(
      'IEnumerable<BsonDocument> Run(IMongoCollection<Doc> collection)'
    );
  });

  it('embeds POCO sources above the Query class for non-bson styles', function () {
    const out = wrapCSharp({
      body: 'return null;',
      style: 'builders',
      pocoSource: 'public class Doc { public int Year { get; set; } }',
    });
    expect(out).to.include(
      'public class Doc { public int Year { get; set; } }'
    );
    const docIdx = out.indexOf('public class Doc');
    const queryIdx = out.indexOf('public static class Query');
    expect(docIdx).to.be.lessThan(queryIdx);
  });

  it('omits POCO sources for the bson style even when provided', function () {
    const out = wrapCSharp({
      body: 'return null;',
      style: 'bson',
      pocoSource: 'public class Doc {}',
    });
    expect(out).to.not.include('public class Doc {}');
  });

  it('indents the body by eight spaces', function () {
    const out = wrapCSharp({
      body: 'var x = 1;\nreturn null;',
      style: 'bson',
    });
    expect(out).to.include('        var x = 1;');
    expect(out).to.include('        return null;');
  });
});
