import { seedDevDatabase } from "../src/lib/db/devseed";

function parseExtraArg(argv: string[]): number {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--extra" && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid --extra value: ${argv[i + 1]}`);
      }
      return Math.floor(n);
    }
    if (arg.startsWith("--extra=")) {
      const n = Number(arg.slice("--extra=".length));
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid --extra value: ${arg}`);
      }
      return Math.floor(n);
    }
  }
  return 0;
}

const extra = parseExtraArg(process.argv.slice(2));
const result = await seedDevDatabase({ extra });

console.log(
  `[devseed] Seeded ${result.users} users, ${result.chats} chats, ${result.messages} messages.`
);
console.log(
  `[devseed] Dev credentials: ${result.devEmail} / ${result.devPassword}`
);
