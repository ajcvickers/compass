import type {
  SchemaBsonType,
  SimplifiedSchema,
  SimplifiedSchemaType,
} from './schema-types';

export interface InferPocoFromSchemaOptions {
  schema: SimplifiedSchema;
  // Top-level class name. Defaults to 'Doc' to match the wrapper / prompts.
  className?: string;
  // Field names to skip entirely (besides `_id`, which is always converted
  // into `[BsonId] public ObjectId Id`).
  omitFields?: readonly string[];
}

export interface InferPocoResult {
  source: string;
  className: string;
}

// Generates a typed C# POCO definition (and any nested classes it needs)
// from a `mongodb-schema` SimplifiedSchema. Matches the contract the
// prompts and the wrapper expect:
//
// - The top-level class has [BsonIgnoreExtraElements] so unrelated fields
//   the schema didn't sample don't fail deserialization.
// - Every property except `_id` carries [BsonElement("<original name>")]
//   so the driver round-trips the exact BSON field name (case-sensitive).
// - `_id` is emitted as `[BsonId] public ObjectId Id { get; set; }`.
// - Nested document types are emitted as separate classes named after the
//   PascalCased property path.
// - Mixed-type fields (e.g. a field with both String and Int32 observations)
//   fall back to `BsonValue` rather than guessing a wrong shape — matching
//   the POC's "when uncertain, prefer Bson*" guidance.
//
// Output is suitable for `wrapCSharp({ pocoSource })` and the LLM prompt's
// `## Available POCO` block.
export function inferPocoFromSchema(
  options: InferPocoFromSchemaOptions
): InferPocoResult {
  const rootClassName = options.className ?? 'Doc';
  const omit = new Set(options.omitFields ?? []);
  const classes: BuiltClass[] = [];
  const usedClassNames = new Set<string>([rootClassName]);

  buildClass({
    schema: options.schema,
    className: rootClassName,
    isRoot: true,
    omit,
    classes,
    usedClassNames,
  });

  const source = classes.map(renderClass).join('\n\n');
  return { source, className: rootClassName };
}

interface BuiltClass {
  name: string;
  fieldLines: string[];
}

interface BuildClassContext {
  schema: SimplifiedSchema;
  className: string;
  isRoot: boolean;
  omit: Set<string>;
  classes: BuiltClass[];
  usedClassNames: Set<string>;
}

function buildClass(ctx: BuildClassContext): void {
  const fieldLines: string[] = [];

  for (const [fieldName, field] of Object.entries(ctx.schema)) {
    if (ctx.omit.has(fieldName)) continue;

    if (ctx.isRoot && fieldName === '_id') {
      fieldLines.push('[BsonId] public ObjectId Id { get; set; }');
      continue;
    }

    const propName = toPascalCase(fieldName);
    const nestedHint = uniqueClassName(propName, ctx.usedClassNames);
    const csharpType = inferCSharpType(field.types, nestedHint, ctx);
    const initializer = defaultInitializerFor(csharpType);
    fieldLines.push(
      `[BsonElement("${escapeAttribute(
        fieldName
      )}")] public ${csharpType} ${propName} { get; set; }${initializer}`
    );
  }

  ctx.classes.push({ name: ctx.className, fieldLines });
}

function inferCSharpType(
  types: readonly SimplifiedSchemaType[],
  nestedHint: string,
  ctx: BuildClassContext
): string {
  const meaningful = types.filter((t) => t.bsonType !== 'Null');
  if (meaningful.length === 0) return 'BsonValue';
  if (meaningful.length > 1) return 'BsonValue';
  return mapSingleType(meaningful[0], nestedHint, ctx);
}

function mapSingleType(
  type: SimplifiedSchemaType,
  nestedHint: string,
  ctx: BuildClassContext
): string {
  switch (type.bsonType) {
    case 'String':
      return 'string';
    case 'Int32':
      return 'int';
    case 'Int64':
      return 'long';
    case 'Double':
      return 'double';
    case 'Decimal128':
      return 'decimal';
    case 'Boolean':
      return 'bool';
    case 'Date':
    case 'Timestamp':
      return 'DateTime';
    case 'ObjectId':
      return 'ObjectId';
    case 'Binary':
      return 'byte[]';
    case 'BSONRegExp':
      return 'BsonRegularExpression';
    case 'Array': {
      const arr = type;
      const elem = inferCSharpType(arr.types, nestedHint, ctx);
      return `List<${elem}>`;
    }
    case 'Document': {
      const doc = type;
      ctx.usedClassNames.add(nestedHint);
      buildClass({
        schema: doc.fields,
        className: nestedHint,
        isRoot: false,
        omit: ctx.omit,
        classes: ctx.classes,
        usedClassNames: ctx.usedClassNames,
      });
      return nestedHint;
    }
    default:
      return primitiveFallback(type.bsonType);
  }
}

function primitiveFallback(bsonType: SchemaBsonType): string {
  // Anything we don't have a concrete C# mapping for falls back to BsonValue.
  void bsonType;
  return 'BsonValue';
}

function renderClass(c: BuiltClass): string {
  const indentedFields = c.fieldLines.map((l) => `    ${l}`).join('\n');
  return `[BsonIgnoreExtraElements]
public class ${c.name}
{
${indentedFields}
}`;
}

// `field_name` / `field-name` / `fieldName` / `FieldName` → `FieldName`.
// Leading underscores are dropped (matters for `_id`-like internals; callers
// that want to keep them out of the class entirely should use `omitFields`).
function toPascalCase(field: string): string {
  const parts = field
    .replace(/^_+/, '')
    .split(/[_\-\s.]+/)
    .filter((p) => p.length > 0)
    .flatMap(splitCamelHumps);
  if (parts.length === 0) return 'Field';
  return parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join('');
}

function splitCamelHumps(s: string): string[] {
  return s.split(/(?=[A-Z])/).filter((p) => p.length > 0);
}

function uniqueClassName(base: string, used: Set<string>): string {
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}${i}`)) i += 1;
  return `${base}${i}`;
}

function defaultInitializerFor(csharpType: string): string {
  if (csharpType === 'string') return ' = "";';
  if (csharpType.startsWith('List<')) return ' = new();';
  // Nested POCO classes start with an uppercase letter and aren't one of the
  // value-type keywords. Initialise them too so `Doc d = new Doc();` doesn't
  // leave subdocuments at null.
  if (
    /^[A-Z]/.test(csharpType) &&
    !VALUE_TYPE_LIKE.has(csharpType) &&
    csharpType !== 'BsonValue'
  ) {
    return ' = new();';
  }
  return '';
}

const VALUE_TYPE_LIKE = new Set<string>([
  'DateTime',
  'ObjectId',
  'BsonRegularExpression',
]);

function escapeAttribute(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
