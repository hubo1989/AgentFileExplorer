import { createHash } from "node:crypto";
export {
  extractName,
  IGNORED_FILES,
  mergeScannedItems,
  parseFrontmatter,
} from "../core/scannerSemantics";

export function hashPath(filePath: string): string {
  return createHash("sha256").update(filePath).digest("hex").slice(0, 12);
}
