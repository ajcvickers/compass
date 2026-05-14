import { expect } from 'chai';
import { inferPocoFromSchema } from './schema-poco-inferrer';
import type { SimplifiedSchema } from './schema-types';

describe('inferPocoFromSchema', function () {
  it('emits [BsonId] ObjectId Id for the _id field', function () {
    const schema: SimplifiedSchema = {
      _id: { types: [{ bsonType: 'ObjectId' }] },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include('[BsonId] public ObjectId Id { get; set; }');
    expect(source).to.not.include('[BsonElement("_id")');
  });

  it('emits [BsonElement] and PascalCases ordinary fields', function () {
    const schema: SimplifiedSchema = {
      title: { types: [{ bsonType: 'String' }] },
      year: { types: [{ bsonType: 'Int32' }] },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include(
      '[BsonElement("title")] public string Title { get; set; } = "";'
    );
    expect(source).to.include(
      '[BsonElement("year")] public int Year { get; set; }'
    );
  });

  it('PascalCases snake_case and kebab-case field names', function () {
    const schema: SimplifiedSchema = {
      runtime_minutes: { types: [{ bsonType: 'Int32' }] },
      'release-date': { types: [{ bsonType: 'Date' }] },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include('public int RuntimeMinutes');
    expect(source).to.include('public DateTime ReleaseDate');
  });

  it('treats Null-only variation as nullability, not as ambiguity', function () {
    const schema: SimplifiedSchema = {
      rated: {
        types: [{ bsonType: 'String' }, { bsonType: 'Null' }],
      },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include('public string Rated');
  });

  it('falls back to BsonValue for mixed non-Null types', function () {
    const schema: SimplifiedSchema = {
      score: {
        types: [{ bsonType: 'String' }, { bsonType: 'Int32' }],
      },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include('public BsonValue Score');
  });

  it('maps Array of primitives to List<T>', function () {
    const schema: SimplifiedSchema = {
      genres: {
        types: [{ bsonType: 'Array', types: [{ bsonType: 'String' }] }],
      },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include(
      '[BsonElement("genres")] public List<string> Genres { get; set; } = new();'
    );
  });

  it('maps nested Document fields to a separate class', function () {
    const schema: SimplifiedSchema = {
      imdb: {
        types: [
          {
            bsonType: 'Document',
            fields: {
              rating: { types: [{ bsonType: 'Double' }] },
            },
          },
        ],
      },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include('public Imdb Imdb { get; set; } = new();');
    expect(source).to.include('public class Imdb');
    expect(source).to.include('public double Rating { get; set; }');
  });

  it('emits [BsonIgnoreExtraElements] on every class', function () {
    const schema: SimplifiedSchema = {
      imdb: {
        types: [
          {
            bsonType: 'Document',
            fields: { rating: { types: [{ bsonType: 'Double' }] } },
          },
        ],
      },
    };
    const { source } = inferPocoFromSchema({ schema });
    const occurrences = source.match(/\[BsonIgnoreExtraElements\]/g);
    expect(occurrences).to.have.length(2);
  });

  it('disambiguates colliding nested class names with a numeric suffix', function () {
    const schema: SimplifiedSchema = {
      _id: { types: [{ bsonType: 'ObjectId' }] },
      doc: {
        types: [
          {
            bsonType: 'Document',
            fields: { a: { types: [{ bsonType: 'String' }] } },
          },
        ],
      },
      doc_other: {
        types: [
          {
            bsonType: 'Document',
            fields: { b: { types: [{ bsonType: 'String' }] } },
          },
        ],
      },
    };
    const { source } = inferPocoFromSchema({
      schema,
      className: 'Doc',
    });
    expect(source).to.include('public class Doc2');
    expect(source).to.include('public Doc2 Doc');
  });

  it('honours omitFields', function () {
    const schema: SimplifiedSchema = {
      _id: { types: [{ bsonType: 'ObjectId' }] },
      secret: { types: [{ bsonType: 'String' }] },
      title: { types: [{ bsonType: 'String' }] },
    };
    const { source } = inferPocoFromSchema({
      schema,
      omitFields: ['secret'],
    });
    expect(source).to.not.include('Secret');
    expect(source).to.include('Title');
  });

  it('honours a custom class name', function () {
    const schema: SimplifiedSchema = {
      _id: { types: [{ bsonType: 'ObjectId' }] },
    };
    const { source, className } = inferPocoFromSchema({
      schema,
      className: 'Movie',
    });
    expect(className).to.equal('Movie');
    expect(source).to.include('public class Movie');
  });

  it('maps the standard BSON primitives correctly', function () {
    const schema: SimplifiedSchema = {
      s: { types: [{ bsonType: 'String' }] },
      i32: { types: [{ bsonType: 'Int32' }] },
      i64: { types: [{ bsonType: 'Int64' }] },
      d: { types: [{ bsonType: 'Double' }] },
      dec: { types: [{ bsonType: 'Decimal128' }] },
      b: { types: [{ bsonType: 'Boolean' }] },
      date: { types: [{ bsonType: 'Date' }] },
      bin: { types: [{ bsonType: 'Binary' }] },
    };
    const { source } = inferPocoFromSchema({ schema });
    expect(source).to.include('public string S');
    expect(source).to.include('public int I32');
    expect(source).to.include('public long I64');
    expect(source).to.include('public double D');
    expect(source).to.include('public decimal Dec');
    expect(source).to.include('public bool B');
    expect(source).to.include('public DateTime Date');
    expect(source).to.include('public byte[] Bin');
  });
});
