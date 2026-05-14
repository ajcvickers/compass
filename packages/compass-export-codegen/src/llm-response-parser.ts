// Matches a fenced ```csharp / ```cs / ```c# block. Lazy on the body so we
// stop at the first closing fence rather than spanning all of them.
const FENCED_BLOCK = /```(?:csharp|cs|c#)?\s*\n([\s\S]*?)\n```/i;

// Extracts the first fenced C# block from an LLM response. Falls back to the
// entire trimmed response when no fence is present — LLMs occasionally omit
// the fence and a downstream compile will still surface the failure clearly.
//
// Throws on empty input so callers don't quietly forward a no-op string into
// the repair loop or the validator.
export function extractCSharp(response: string): string {
  if (!response || response.trim().length === 0) {
    throw new Error('Empty LLM response.');
  }

  const match = FENCED_BLOCK.exec(response);
  if (match) {
    return match[1].trim();
  }

  return response.trim();
}
