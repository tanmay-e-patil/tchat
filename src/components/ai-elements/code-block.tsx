"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useTheme } from "next-themes";
import type { ComponentProps, HTMLAttributes, ReactNode } from "react";
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import SyntaxHighlighter from "react-syntax-highlighter/dist/esm/prism-light";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";
import oneLight from "react-syntax-highlighter/dist/esm/styles/prism/one-light";
import { highlightInWorker, type HighlightNodes } from "./highlight-client";
import { PRISM_LANGUAGES } from "./prism-languages";

for (const language of PRISM_LANGUAGES) {
  SyntaxHighlighter.registerLanguage("", language);
}

type Highlighted = {
  code: string;
  language: string;
  nodes: HighlightNodes | null;
};

/**
 * Re-highlights `code` in a web worker whenever it changes, keeping at most one
 * request in flight per block. The first render (and any worker failure) falls
 * back to main-thread highlighting by returning undefined.
 */
function useWorkerAstGenerator(code: string, language: string) {
  const [highlighted, setHighlighted] = useState<Highlighted | null>(null);
  const [useMainThread, setUseMainThread] = useState(false);
  const latest = useRef({ code, language });
  const done = useRef({ code, language });
  const busy = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    latest.current = { code, language };
    if (busy.current || useMainThread) return;

    const run = () => {
      const target = latest.current;
      if (
        target.code === done.current.code &&
        target.language === done.current.language
      ) {
        busy.current = false;
        return;
      }
      busy.current = true;
      void highlightInWorker(target.code, target.language).then((response) => {
        if (!mounted.current) return;
        done.current = target;
        if (!response || response.failed) {
          busy.current = false;
          setUseMainThread(true);
          return;
        }
        setHighlighted({ ...target, nodes: response.nodes });
        run();
      });
    };
    run();
  }, [code, language, useMainThread]);

  return useMemo(() => {
    if (
      useMainThread ||
      !highlighted ||
      highlighted.language !== language ||
      !code.startsWith(highlighted.code)
    ) {
      return undefined;
    }
    const tail = code.slice(highlighted.code.length);
    const tree =
      highlighted.nodes === null
        ? [{ type: "text", value: code }]
        : tail
          ? [...highlighted.nodes, { type: "text", value: tail }]
          : highlighted.nodes;
    return { highlight: () => tree };
  }, [code, language, highlighted, useMainThread]);
}

type CodeBlockContextType = {
  code: string;
};

const CodeBlockContext = createContext<CodeBlockContextType>({
  code: "",
});

const CODE_TAG_PROPS = {
  className: "font-mono text-sm",
};

const CUSTOM_STYLE = {
  margin: 0,
  padding: "1rem",
  fontSize: "0.875rem",
  background: "hsl(var(--background))",
  color: "hsl(var(--foreground))",
};

const LINE_NUMBER_STYLE = {
  color: "hsl(var(--muted-foreground))",
  paddingRight: "1rem",
  minWidth: "2.5rem",
};

export type CodeBlockProps = HTMLAttributes<HTMLDivElement> & {
  code: string;
  language: string;
  showLineNumbers?: boolean;
  children?: ReactNode;
};

export const CodeBlock = memo(
  ({
    code,
    language,
    showLineNumbers = false,
    className,
    children,
    ...props
  }: CodeBlockProps) => {
    const { resolvedTheme } = useTheme();
    const syntaxStyle = resolvedTheme === "light" ? oneLight : oneDark;
    const contextValue = useMemo(() => ({ code }), [code]);
    const astGenerator = useWorkerAstGenerator(code, language);

    return (
      <CodeBlockContext.Provider value={contextValue}>
        <div
          className={cn(
            "relative w-full overflow-hidden rounded-md border bg-background text-foreground",
            className
          )}
          {...props}
        >
          <div className="relative">
            <SyntaxHighlighter
              astGenerator={astGenerator}
              className="overflow-hidden"
              codeTagProps={CODE_TAG_PROPS}
              customStyle={CUSTOM_STYLE}
              language={language}
              lineNumberStyle={LINE_NUMBER_STYLE}
              showLineNumbers={showLineNumbers}
              style={syntaxStyle}
            >
              {code}
            </SyntaxHighlighter>
            {children && (
              <div className="absolute top-2 right-2 flex items-center gap-2">
                {children}
              </div>
            )}
          </div>
        </div>
      </CodeBlockContext.Provider>
    );
  }
);

CodeBlock.displayName = "CodeBlock";

export type CodeBlockCopyButtonProps = ComponentProps<typeof Button> & {
  onCopy?: () => void;
  onError?: (error: Error) => void;
  timeout?: number;
};

export const CodeBlockCopyButton = ({
  onCopy,
  onError,
  timeout = 2000,
  children,
  className,
  ...props
}: CodeBlockCopyButtonProps) => {
  const [isCopied, setIsCopied] = useState(false);
  const { code } = useContext(CodeBlockContext);

  const copyToClipboard = async () => {
    if (typeof window === "undefined" || !navigator.clipboard.writeText) {
      onError?.(new Error("Clipboard API not available"));
      return;
    }

    try {
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
      onCopy?.();
      setTimeout(() => setIsCopied(false), timeout);
    } catch (error) {
      onError?.(error as Error);
    }
  };

  const Icon = isCopied ? CheckIcon : CopyIcon;

  return (
    <Button
      className={cn("shrink-0", className)}
      onClick={copyToClipboard}
      size="icon"
      variant="ghost"
      {...props}
    >
      {children ?? <Icon size={14} />}
    </Button>
  );
};
