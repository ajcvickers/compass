import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

const execFileAsync = promisify(execFile);

export interface RunGeneratedJavaOptions {
  // The wrapped Java source as produced by runCodegen (already contains
  // `package compass.generated;` and `public class Query`).
  source: string;
  uri: string;
  dbName: string;
  collectionName: string;
  timeoutMs?: number;
}

export interface RunGeneratedJavaResult {
  success: boolean;
  results: string[];
  rawOutput: string;
}

const DEFAULT_TIMEOUT_MS = 240_000;
const RESULT_PREFIX = 'COMPASS_RESULT:';

// Mirror of dotnet-runner / python-runner for Java. Writes the generated
// `Query.java` alongside a Maven `pom.xml` and a tiny `Main.java` that
// connects via the sync driver, calls `Query.run(collection)`, and emits
// each result document as canonical extended JSON (line-delimited, prefixed
// with `COMPASS_RESULT:`).
//
// Built and executed via `mvn -q exec:java`. Maven's exec plugin runs the
// generated `Main` against the compiled classpath without us having to
// assemble it manually.
export async function runGeneratedJava(
  options: RunGeneratedJavaOptions
): Promise<RunGeneratedJavaResult> {
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const projectDir = await mkdtemp(join(tmpdir(), 'compass-java-runner-'));

  try {
    await writeFile(join(projectDir, 'pom.xml'), POM, 'utf8');

    const queryPath = join(
      projectDir,
      'src',
      'main',
      'java',
      'compass',
      'generated',
      'Query.java'
    );
    await mkdir(dirname(queryPath), { recursive: true });
    await writeFile(queryPath, options.source, 'utf8');

    const mainPath = join(
      projectDir,
      'src',
      'main',
      'java',
      'compass',
      'generated',
      'Main.java'
    );
    await writeFile(mainPath, MAIN, 'utf8');

    try {
      const run = await execFileAsync(
        'mvn',
        [
          '-q',
          '-e',
          '-DskipTests',
          // `exec:java` runs against the compiled-classes directory and
          // doesn't trigger `compile` itself. Without an explicit
          // `compile` phase ahead of it the JVM bails with
          // ClassNotFoundException for the entry class.
          'compile',
          'exec:java',
          '-Dexec.mainClass=compass.generated.Main',
          `-Dexec.args=${options.uri} ${options.dbName} ${options.collectionName}`,
        ],
        {
          timeout,
          cwd: projectDir,
          maxBuffer: 16 * 1024 * 1024,
        }
      );
      const stdout = run.stdout.toString();
      const stderr = run.stderr.toString();
      const results = stdout
        .split('\n')
        .filter((line) => line.startsWith(RESULT_PREFIX))
        .map((line) => line.slice(RESULT_PREFIX.length));
      return {
        success: true,
        results,
        rawOutput: stdout + stderr,
      };
    } catch (err) {
      const e = err as { stdout?: string | Buffer; stderr?: string | Buffer };
      return {
        success: false,
        results: [],
        rawOutput:
          (e.stdout?.toString() ?? '') + '\n' + (e.stderr?.toString() ?? ''),
      };
    }
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
}

const POM = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>compass.generated</groupId>
  <artifactId>compass-java-runner</artifactId>
  <version>0.0.1</version>
  <packaging>jar</packaging>
  <properties>
    <maven.compiler.release>21</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <dependencies>
    <dependency>
      <groupId>org.mongodb</groupId>
      <artifactId>mongodb-driver-sync</artifactId>
      <version>5.6.0</version>
    </dependency>
  </dependencies>
  <build>
    <plugins>
      <plugin>
        <groupId>org.codehaus.mojo</groupId>
        <artifactId>exec-maven-plugin</artifactId>
        <version>3.5.1</version>
      </plugin>
    </plugins>
  </build>
</project>
`;

const MAIN = `package compass.generated;

import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import com.mongodb.client.MongoCollection;
import org.bson.Document;
import org.bson.json.JsonMode;
import org.bson.json.JsonWriterSettings;

public class Main {
    public static void main(String[] args) {
        String uri = args[0];
        String dbName = args[1];
        String collectionName = args[2];

        JsonWriterSettings settings = JsonWriterSettings.builder()
            .outputMode(JsonMode.EXTENDED)
            .build();

        try (MongoClient client = MongoClients.create(uri)) {
            MongoCollection<Document> collection = client
                .getDatabase(dbName)
                .getCollection(collectionName);
            for (Document doc : Query.run(collection)) {
                System.out.println("${RESULT_PREFIX}" + doc.toJson(settings));
            }
        }
    }
}
`;
