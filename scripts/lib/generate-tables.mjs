import { readFile, writeFile } from "node:fs/promises";

// Emit literals, never PHP expressions from source text.
function php(value, depth = 0) {
  if (typeof value === "string") return "'" + value.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const elements = Object.entries(value).map(([key, child]) =>
    (Array.isArray(value) ? "" : php(key) + " => ") + php(child, depth + 1));
  if (elements.join(", ").length < 120) return "[" + elements.join(", ") + "]";
  const pad = "    ".repeat(depth + 1);
  return "[\n" + elements.map(row => pad + "    " + row + ",\n").join("") + pad + "]";
}

function phpModule(tables, name, banner) {
  const constants = Object.entries(tables).map(([name, data]) =>
    "    public const " + (typeof data === "string" ? "string" : typeof data === "number" ? "int" : "array") +
    " " + name + " = " + php(data) + ";");
  return "<?php\n" + banner + "declare(strict_types=1);\n\nnamespace USTaxAdvantagedParams;\n\nfinal class " + name + "\n{\n" +
    constants.join("\n\n") + "\n}\n";
}

function tsModule(tables, banner) {
  return banner + Object.entries(tables).map(([name, data]) =>
    "export const " + name + " = " + JSON.stringify(data, null, 2) + " as const;\n").join("\n");
}

export async function generateTables({ name, file, tables, banner, rustModule, checkOnly }) {
  for (const [path, render] of [
    [`php/src/${name}.php`, data => phpModule(data, name, banner)],
    [`src/${name}.ts`, data => tsModule(data, banner)],
    [`rust/${file}.rs`, rustModule],
  ]) {
    const target = new URL("../../" + path, import.meta.url);
    const expected = render(tables);
    const current = await readFile(target, "utf8").catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (current === expected) continue;
    if (checkOnly) throw new Error(path + " is stale or missing. Run npm run generate.");
    await writeFile(target, expected);
  }
}
