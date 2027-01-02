import { endDropCode } from "../src/wallets/drop-codes";
import { runScript } from "./cli";

let codes: string[];
await runScript(
  "Usage: end-drop-code <code>...",
  (argv) => {
    if (argv.length === 0) throw new Error("Pass at least one code.");
    codes = argv;
  },
  async (db) => {
    for (const code of codes) console.log(await endDropCode(db, code));
  },
);
