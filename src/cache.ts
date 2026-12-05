// Tiny on-disk JSON cache: everything fetched is kept under cache/ so runs are resumable and re-runs are free.
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

export const CACHE_DIR = process.env.RP_CACHE ?? "cache";

export async function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  const file = join(CACHE_DIR, `${key}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;
  const v = await make();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + ".tmp", JSON.stringify(v));
  renameSync(file + ".tmp", file); // atomic: an interrupted run never leaves half a file
  return v;
}
