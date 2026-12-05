"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { signInWithEmail } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DevLoginForm() {
  const router = useRouter();
  const [email, setEmail] = React.useState("dev@tchat.local");
  const [password, setPassword] = React.useState("dev-password-1234");
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await signInWithEmail(email.trim(), password);
      if (result.error) {
        setError(result.error.message ?? "Sign in failed");
        setIsSubmitting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-[300px] space-y-3 border-t pt-4"
      aria-label="Local development sign in"
    >
      <p className="text-center text-xs font-medium text-muted-foreground">
        Local Dev Preview Login
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="dev-email">Email</Label>
        <Input
          id="dev-email"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dev-password">Password</Label>
        <Input
          id="dev-password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Signing in..." : "Sign in with Dev Account"}
      </Button>
    </form>
  );
}
