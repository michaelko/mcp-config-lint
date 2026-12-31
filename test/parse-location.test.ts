import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { stripJsonComments } from "../src/jsonc.js";
import { renderJson, renderSarif, renderText } from "../src/output.js";
import { scan } from "../src/scanner.js";

it.each([
  ["missing colon", "{\n  \"name\" 123\n}", 2, 10],
  ["same-line comment and trailing comma", "{\r\n  /* note */ \"a\": [1,], \"b\" 2\r\n}", 2, 29],
  ["missing nested value", "{\n  // A comment\n  \"a\": {\"b\": }\n}", 3, 14],
  ["truncated value", "{\n  \"a\":", 2, 7],
  ["bare token after a block comment", "{\n  /* first\n   second */ \"x\": invalid\n}", 3, 19]
] as const)("points to the original source for a %s", async (_, source, line, column) => {
  const dir = await mkdtemp(join(tmpdir(), "mcp-lint-parse-"));
  try {
    await writeFile(join(dir, "mcp.jsonc"), source);
    const result = await scan(["mcp.jsonc"], dir);
    expect(result.parseErrors).toMatchObject([{ ruleId: "MCP000", line, column }]);
    expect(renderText(result, dir)).toContain(`mcp.jsonc:${line}:${column}`);
    expect(JSON.parse(renderJson(result)).findings[0]).toMatchObject({ line, column });
    const sarif = JSON.parse(renderSarif(result, dir));
    expect(sarif.runs[0].results[0].locations[0].physicalLocation.region).toEqual({
      startLine: line,
      startColumn: column
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("keeps source offsets across JSONC comments and trailing commas", () => {
  const source = "{\r\n // comment\r\n /*one\r\ntwo*/ \"a\": [\"//literal\",],\r\n}";
  const stripped = stripJsonComments(source);
  expect(stripped).toHaveLength(source.length);
  expect(stripped.indexOf('"a"')).toBe(source.indexOf('"a"'));
  expect(JSON.parse(stripped)).toEqual({ a: ["//literal"] });
});
