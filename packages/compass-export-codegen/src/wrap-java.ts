import type { JavaStyle } from './types';

export interface WrapJavaOptions {
  // The method body that goes inside Query.run(...). Indentation is
  // added by the wrapper.
  body: string;
  style: JavaStyle;
  // Optional POJO source(s) that go in the same package. Ignored for
  // `document` style; required for `pojo` style.
  pocoSource?: string;
  // Optional output POJO source. When provided the wrapper emits it next
  // to the input POJO and the run signature returns `List<Result>`
  // instead of `List<Document>`. Ignored for `document` style.
  outputPocoSource?: string;
  // Type argument for the input MongoCollection. Defaults to 'Doc' for
  // `pojo` style, 'Document' for `document` style.
  collectionTypeName?: string;
  // Element type for the returned List. Defaults to 'Result' when an
  // output POJO is supplied, 'Doc' when the pipeline is shape-preserving,
  // 'Document' otherwise.
  resultTypeName?: string;
}

// Wraps a Java method body into a compilable single-class program. Mirrors
// `wrapCSharp` line-for-line in spirit, adapted to Java's syntax:
//
//   package compass.generated;
//   ...imports...
//   <pojo classes, if any>
//   public class Query {
//     public static List<Element> run(MongoCollection<Element> collection) {
//       <body>
//     }
//   }
//
// The package is fixed at `compass.generated` so the validator's Maven
// project knows where to find the entry class.
export function wrapJava(options: WrapJavaOptions): string {
  const typeArg =
    options.style === 'document'
      ? 'Document'
      : options.collectionTypeName ?? 'Doc';

  const hasInputPoco =
    options.style !== 'document' &&
    !!options.pocoSource &&
    options.pocoSource.trim().length > 0;
  const hasOutputPoco =
    options.style !== 'document' &&
    !!options.outputPocoSource &&
    options.outputPocoSource.trim().length > 0;

  const resultArg =
    options.resultTypeName ??
    (hasOutputPoco
      ? 'Result'
      : options.style === 'document'
      ? 'Document'
      : 'Doc');

  const pocoParts: string[] = [];
  if (hasInputPoco) pocoParts.push(options.pocoSource!.trim());
  if (hasOutputPoco) pocoParts.push(options.outputPocoSource!.trim());
  const pocoBlock = pocoParts.length > 0 ? pocoParts.join('\n\n') + '\n\n' : '';

  return `// auto-generated
package compass.generated;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.bson.Document;
import org.bson.codecs.pojo.annotations.BsonId;
import org.bson.codecs.pojo.annotations.BsonProperty;
import org.bson.types.ObjectId;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.Aggregates;
import com.mongodb.client.model.Filters;
import com.mongodb.client.model.Sorts;
import com.mongodb.client.model.Projections;
import com.mongodb.client.model.Accumulators;

${pocoBlock}public class Query {
  public static List<${resultArg}> run(MongoCollection<${typeArg}> collection) {
${indent(options.body, 4)}
  }
}
`;
}

function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line.length === 0 ? line : pad + line))
    .join('\n');
}
