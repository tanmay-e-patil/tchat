import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { db } from "@/lib/db/db";
import { user, session, account, verification } from "@/lib/db/schema";
import { isDevAuthEnabled } from "@/lib/env-guards";

function parseTrustedOrigins(): string[] {
  const origins = new Set<string>();
  if (process.env.NEXT_PUBLIC_APP_URL) {
    origins.add(process.env.NEXT_PUBLIC_APP_URL);
  }
  const extra = process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "";
  for (const entry of extra.split(",")) {
    const trimmed = entry.trim();
    if (trimmed) origins.add(trimmed);
  }
  return [...origins];
}

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const devAuthEnabled = isDevAuthEnabled();

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
  }),
  emailAndPassword: {
    enabled: devAuthEnabled,
  },
  ...(devAuthEnabled
    ? {
        rateLimit: {
          enabled: false,
        },
      }
    : {}),
  ...(googleClientId && googleClientSecret
    ? {
        socialProviders: {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        },
      }
    : {}),
  trustedOrigins: parseTrustedOrigins(),
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // Cache duration in seconds
    },
  },
});

export type Session = typeof auth.$Infer.Session;
