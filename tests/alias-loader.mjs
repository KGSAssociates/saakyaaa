import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base = path.join(src, specifier.slice(2));
    for (const c of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), base]) {
      if (existsSync(c) && /\.(tsx?)$/.test(c)) return nextResolve(pathToFileURL(c).href, context);
    }
  }
  try {
    return await nextResolve(specifier, context);
  } catch (e) {
    // CJS-style subpath imports such as "next/server" need an explicit extension under strict ESM.
    if (e?.code === "ERR_MODULE_NOT_FOUND" && !specifier.startsWith(".") && !specifier.startsWith("node:") && !/\.[a-z]+$/.test(specifier)) {
      return nextResolve(`${specifier}.js`, context);
    }
    throw e;
  }
}
