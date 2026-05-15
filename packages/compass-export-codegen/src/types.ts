export type Language = 'csharp' | 'python' | 'java';

export type CSharpStyle = 'bson' | 'builders' | 'linq';
// Python `typed` will land in a follow-up once we settle on a Pydantic vs
// dataclass vs codec_options story. For now only `dict` (raw pymongo) is
// supported.
export type PythonStyle = 'dict';
// Java offers two styles: `document` is the deterministic-eligible raw
// `Document` flavour; `pojo` uses typed `MongoCollection<Doc>` with
// `@BsonId`/`@BsonProperty` annotations on a generated POJO. Java has no
// LINQ equivalent, so there's no third style.
export type JavaStyle = 'document' | 'pojo';
export type Style = CSharpStyle | PythonStyle | JavaStyle;

// One entry in the few-shot corpus driving the LLM translator. The POC
// scores examples by operator tags during retrieval — we keep the same
// shape so the corpus can be ported verbatim. `language` discriminates
// which target the example belongs to.
export interface FewShotExample {
  id: string;
  language: Language;
  style: Style;
  operators: string[];
  mql: string;
  // The generated source — C# or Python depending on `language`.
  source: string;
  notes: string;
}
