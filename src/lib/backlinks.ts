import type { VaultNote } from "./vault.js";

export interface BacklinkEntry {
  /** The note that contains the link */
  source: VaultNote;
  /** Context line where the link appears */
  context: string;
}
