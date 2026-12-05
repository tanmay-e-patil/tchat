import { createAuthClient } from "better-auth/client";

const authClient = createAuthClient();

export const signIn = async () => {
  await authClient.signIn.social({
    provider: "google",
  });
};

export const signInWithEmail = async (email: string, password: string) => {
  return authClient.signIn.email({
    email,
    password,
    callbackURL: "/",
  });
};

export const signOut = async () => {
  await authClient.signOut();
};
