// Registers the "@/..." path alias so server modules can be imported directly by node:test.
import { register } from "node:module";
register("./alias-loader.mjs", import.meta.url);
