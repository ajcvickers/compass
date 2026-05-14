export type CSharpStyle = 'bson' | 'builders' | 'linq';

// One entry in the few-shot corpus driving the LLM translator. The POC
// scores examples by operator tags during retrieval — we keep the same
// shape so the corpus can be ported verbatim.
export interface FewShotExample {
  id: string;
  style: CSharpStyle;
  operators: string[];
  mql: string;
  csharp: string;
  notes: string;
}
