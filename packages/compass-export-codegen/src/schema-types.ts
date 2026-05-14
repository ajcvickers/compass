// Structural subset of mongodb-schema's SimplifiedSchema that's enough for
// POCO inference. Declared locally so this package doesn't have to take a
// dependency on mongodb-schema just for types.
//
// The shape matches `mongodb-schema`'s exported types exactly, so the
// renderer-side wizard can pass through whatever `parseSchema()` returns.

export type SchemaBsonType =
  | 'Array'
  | 'Binary'
  | 'Boolean'
  | 'Code'
  | 'CodeWScope'
  | 'Date'
  | 'Decimal128'
  | 'Document'
  | 'Double'
  | 'Int32'
  | 'Int64'
  | 'MaxKey'
  | 'MinKey'
  | 'Null'
  | 'ObjectId'
  | 'BSONRegExp'
  | 'String'
  | 'BSONSymbol'
  | 'Timestamp'
  | 'Undefined';

export interface SimplifiedSchemaArrayType {
  bsonType: 'Array';
  types: SimplifiedSchemaType[];
}

export interface SimplifiedSchemaDocumentType {
  bsonType: 'Document';
  fields: SimplifiedSchema;
}

export interface SimplifiedSchemaPrimitiveType {
  bsonType: Exclude<SchemaBsonType, 'Array' | 'Document'>;
}

export type SimplifiedSchemaType =
  | SimplifiedSchemaArrayType
  | SimplifiedSchemaDocumentType
  | SimplifiedSchemaPrimitiveType;

export interface SimplifiedSchemaField {
  types: SimplifiedSchemaType[];
}

export interface SimplifiedSchema {
  [fieldName: string]: SimplifiedSchemaField;
}
