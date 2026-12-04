"use client";

import * as React from "react";
import { signIn } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

type GoogleButtonText =
  | "Sign in with Google"
  | "Sign up with Google"
  | "Continue with Google"
  | "Sign in";

type LoginButtonProps = {
  text?: GoogleButtonText;
  shape?: "pill" | "rectangular";
  width?: number | string;
  height?: number | string;
  className?: string;
};

function GoogleLogo() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      aria-hidden="true"
      className="size-5 shrink-0 block"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export const LoginButton = ({
  text = "Sign in with Google",
  shape = "rectangular",
  width,
  height,
  className,
}: LoginButtonProps) => {
  const [isLoading, setIsLoading] = React.useState(false);

  const handleSignIn = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      await signIn();
    } catch {
      setIsLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleSignIn}
      disabled={isLoading}
      aria-busy={isLoading}
      style={{ width, height }}
      className={cn(
        "group relative inline-flex h-10 max-w-[400px] min-w-min select-none items-center justify-center overflow-hidden border whitespace-nowrap align-middle transition-[background-color,border-color,box-shadow] duration-[218ms] cursor-pointer",
        "font-[family-name:var(--font-roboto),Roboto,arial,sans-serif] text-[14px] font-medium leading-[20px] tracking-[0.25px]",
        // Light theme (Google official specs)
        "bg-[#FFFFFF] border-[#747775] text-[#1F1F1F]",
        "hover:not-disabled:shadow-[0_1px_2px_0_rgba(60,64,67,0.30),0_1px_3px_1px_rgba(60,64,67,0.15)]",
        // Dark theme (Google official specs)
        "dark:bg-[#131314] dark:border-[#8E918F] dark:text-[#E3E3E3]",
        // Focus ring
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4] focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        // Disabled state (Google official specs)
        "disabled:cursor-default disabled:bg-[#ffffff61] disabled:border-[#1f1f1f1f] disabled:text-[#1f1f1f]/38",
        "dark:disabled:bg-[#13131461] dark:disabled:border-[#8e918f1f] dark:disabled:text-[#e3e3e3]/38",
        shape === "pill" ? "rounded-full px-4" : "rounded-[4px] px-3",
        className
      )}
    >
      {/* Google Material state overlay */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#303030] opacity-0 transition-opacity duration-[218ms] group-hover:opacity-[0.08] group-focus-visible:opacity-[0.12] group-active:opacity-[0.12] group-disabled:opacity-0 dark:bg-white"
      />
      <span className="relative flex w-full items-center justify-center gap-3">
        <span className="flex shrink-0 items-center justify-center group-disabled:opacity-38">
          <GoogleLogo />
        </span>
        <span className="truncate">{text}</span>
      </span>
    </button>
  );
};
