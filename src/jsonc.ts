import { readFile } from "node:fs/promises";
import type { ParsedConfig } from "./types.js";

export async function parseConfigFile(filePath: string): Promise<ParsedConfig> {
  const source = stripJsonComments(await readFile(filePath, "utf8"));
  try {
    return { filePath, value: JSON.parse(source), errors: [] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const offset = errorOffset(source, message);
    const errors = [message];
    if (offset === undefined) return { filePath, value: undefined, errors };

    const lines = source.slice(0, offset).split(/\r\n?|\n/);
    const errorLocation = { line: lines.length, column: (lines.at(-1) ?? "").length + 1 };
    return { filePath, value: undefined, errors, errorLocation };
  }
}

function errorOffset(source: string, message: string): number | undefined {
  const position = / at position (\d+)(?: \(line \d+ column \d+\))?$/.exec(message);
  if (position) return Number(position[1]);
  if (message === "Unexpected end of JSON input") return source.length;
  if (!message.startsWith("Unexpected token")) return undefined;

  // Some Node versions report a token and a snippet without a position.
  // Find the first prefix that hits that token, even when it appears more than once.
  let low = 0;
  let high = source.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    try {
      JSON.parse(source.slice(0, mid + 1));
    } catch (error) {
      if (error instanceof SyntaxError && error.message.startsWith("Unexpected token")) {
        high = mid;
        continue;
      }
    }
    low = mid + 1;
  }
  return low;
}

export function stripJsonComments(input: string): string {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] ?? "";
    const next = input[index + 1] ?? "";

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }
      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    // Mask comments rather than removing them so parser offsets match the source.
    if (char === "/" && next === "/") {
      const start = index;
      while (index < input.length && input[index] !== "\n" && input[index] !== "\r") {
        index += 1;
      }
      output += " ".repeat(index - start);
      index -= 1;
      continue;
    }

    if (char === "/" && next === "*") {
      const end = input.indexOf("*/", index + 2);
      const stop = end === -1 ? input.length : end + 2;
      output += input.slice(index, stop).replace(/[^\r\n]/g, " ");
      index = stop - 1;
      continue;
    }

    output += char;
  }

  return removeTrailingCommas(output);
}

function removeTrailingCommas(input: string): string {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] ?? "";

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }
      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === ",") {
      let cursor = index + 1;
      while (/\s/.test(input[cursor] ?? "")) {
        cursor += 1;
      }
      if (input[cursor] === "}" || input[cursor] === "]") {
        output += " ";
        continue;
      }
    }

    output += char;
  }

  return output;
}
