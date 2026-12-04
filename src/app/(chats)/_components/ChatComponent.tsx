"use client";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputActionAddAttachments,
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuTrigger,
  PromptInputAttachment,
  PromptInputAttachments,
  PromptInputBody,
  PromptInputButton,
  type PromptInputMessage,
  PromptInputModelSelect,
  PromptInputModelSelectContent,
  PromptInputModelSelectItem,
  PromptInputModelSelectTrigger,
  PromptInputModelSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputToolbar,
  PromptInputTools,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import { Actions, Action } from "@/components/ai-elements/actions";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useChat } from "@ai-sdk/react";
import type { ChatStatus, UIMessage } from "ai";
import { Response } from "@/components/ai-elements/response";
import {
  CheckIcon,
  CopyIcon,
  GitBranchIcon,
  GlobeIcon,
  RefreshCcwIcon,
  SparklesIcon,
} from "lucide-react";
import {
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
} from "@/components/ai-elements/sources";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import { TypingIndicator } from "@/components/ui/typing-indicator";
import { useChatContext } from "@/contexts/ChatContext";
import { toast } from "sonner";
import { limitMessage, parseLimitError } from "@/lib/usage/contract";

const MODELS = [
  {
    name: "Gemini 3.5 Flash Lite",
    value: "google/gemini-3.5-flash-lite",
  },
];

const STARTER_PROMPTS = [
  {
    label: "Explain a tricky concept",
    prompt: "Explain how IndexedDB works under the hood like I'm a curious engineer.",
  },
  {
    label: "Review & tighten code",
    prompt: "Give me 5 high-leverage ways to make a React chat UI feel instant.",
  },
  {
    label: "Brainstorm ideas",
    prompt: "Brainstorm 4 playful micro-interactions for a keyboard-first web app.",
  },
  {
    label: "Draft something crisp",
    prompt: "Write a short, punchy changelog entry announcing instant local-first chat.",
  },
];

function extractMessageText(message: UIMessage): string {
  return message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("\n\n");
}

function getImmediateTitle(text: string): string {
  const firstLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "";
  if (!firstLine) return "New Chat";
  return firstLine.length > 60 ? `${firstLine.slice(0, 60).trimEnd()}…` : firstLine;
}

interface ComposerSubmitButtonProps {
  input: string;
  status: ChatStatus;
  onStop: () => void;
}

function ComposerSubmitButton({
  input,
  status,
  onStop,
}: ComposerSubmitButtonProps) {
  const { files } = usePromptInputAttachments();
  const isBusy = status === "streaming" || status === "submitted";

  if (isBusy) {
    return (
      <PromptInputSubmit
        type="button"
        status={status}
        onClick={(e) => {
          e.preventDefault();
          onStop();
        }}
        aria-label="Stop generating"
      />
    );
  }

  return (
    <PromptInputSubmit
      disabled={!input.trim() && files.length === 0}
      status={status}
    />
  );
}

interface ChatComposerProps {
  status: ChatStatus;
  model: string;
  webSearch: boolean;
  onModelChange: (model: string) => void;
  onWebSearchToggle: () => void;
  onSubmitMessage: (message: PromptInputMessage) => void;
  onStop: () => void;
}

const ChatComposer = memo(function ChatComposer({
  status,
  model,
  webSearch,
  onModelChange,
  onWebSearchToggle,
  onSubmitMessage,
  onStop,
}: ChatComposerProps) {
  const [input, setInput] = useState("");

  const handleFormSubmit = useCallback(
    (message: PromptInputMessage) => {
      const text = message.text ?? "";
      const hasText = Boolean(text.trim());
      const hasAttachments = Boolean(message.files?.length);
      if (!(hasText || hasAttachments)) {
        return;
      }
      onSubmitMessage(message);
      setInput("");
    },
    [onSubmitMessage]
  );

  return (
    <div className="flex-shrink-0 p-3 sm:p-6">
      <PromptInput
        onSubmit={handleFormSubmit}
        className="max-w-4xl mx-auto rounded-xl bg-card shadow-md shadow-primary/5 ring-6 ring-primary/8"
        globalDrop
        multiple
      >
        <PromptInputBody>
          <PromptInputAttachments>
            {(attachment) => <PromptInputAttachment data={attachment} />}
          </PromptInputAttachments>
          <PromptInputTextarea
            onChange={(e) => setInput(e.target.value)}
            value={input}
          />
        </PromptInputBody>
        <PromptInputToolbar className="flex items-center justify-evenly sm:justify-between">
          <PromptInputTools className="flex items-center gap-1 min-w-0 flex-1 sm:flex-1">
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger />
              <PromptInputActionMenuContent>
                <PromptInputActionAddAttachments />
              </PromptInputActionMenuContent>
            </PromptInputActionMenu>
            <PromptInputButton
              variant={webSearch ? "default" : "ghost"}
              onClick={onWebSearchToggle}
              className="hidden sm:flex"
            >
              <GlobeIcon size={16} />
              <span>Search</span>
            </PromptInputButton>
            <div className="hidden sm:block">
              <PromptInputModelSelect
                onValueChange={onModelChange}
                value={model}
              >
                <PromptInputModelSelectTrigger>
                  <PromptInputModelSelectValue />
                </PromptInputModelSelectTrigger>
                <PromptInputModelSelectContent>
                  {MODELS.map((m) => (
                    <PromptInputModelSelectItem key={m.value} value={m.value}>
                      {m.name}
                    </PromptInputModelSelectItem>
                  ))}
                </PromptInputModelSelectContent>
              </PromptInputModelSelect>
            </div>
          </PromptInputTools>
          <div className="flex items-center gap-1 sm:gap-1">
            <PromptInputButton
              variant={webSearch ? "default" : "ghost"}
              onClick={onWebSearchToggle}
              className="sm:hidden"
            >
              <GlobeIcon size={16} />
            </PromptInputButton>
            <div className="sm:hidden">
              <PromptInputModelSelect
                onValueChange={onModelChange}
                value={model}
              >
                <PromptInputModelSelectTrigger>
                  <PromptInputModelSelectValue />
                </PromptInputModelSelectTrigger>
                <PromptInputModelSelectContent>
                  {MODELS.map((m) => (
                    <PromptInputModelSelectItem key={m.value} value={m.value}>
                      {m.name}
                    </PromptInputModelSelectItem>
                  ))}
                </PromptInputModelSelectContent>
              </PromptInputModelSelect>
            </div>
            <ComposerSubmitButton
              input={input}
              status={status}
              onStop={onStop}
            />
          </div>
        </PromptInputToolbar>
      </PromptInput>
    </div>
  );
});

interface ChatComponentProps {
  userId: string;
  chatId: string;
}

const ChatComponent = (props: ChatComponentProps) => {
  const {
    chats,
    messagesByChatId,
    addChat,
    updateChat,
    setMessagesForChat,
    branchChat,
  } = useChatContext();

  const cachedMessages = messagesByChatId[props.chatId];

  const [model, setModel] = useState<string>(MODELS[0].value);
  const [webSearch, setWebSearch] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  const { messages, sendMessage, stop, regenerate, status, setMessages, error } =
    useChat({
      id: props.chatId,
      messages: cachedMessages,
      experimental_throttle: 50,
    });

  const chatsRef = useRef(chats);
  chatsRef.current = chats;

  const modelRef = useRef(model);
  modelRef.current = model;

  const webSearchRef = useRef(webSearch);
  webSearchRef.current = webSearch;

  const hasInteractedRef = useRef(false);
  const lastHydratedRef = useRef<UIMessage[] | undefined>(cachedMessages);
  const latestMessagesRef = useRef<UIMessage[]>(messages);
  latestMessagesRef.current = messages;
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const chatId = props.chatId;
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      if (
        latestMessagesRef.current.length > 0 &&
        latestMessagesRef.current !== lastHydratedRef.current
      ) {
        setMessagesForChat(chatId, latestMessagesRef.current);
      }
    };
  }, [props.chatId, setMessagesForChat]);

  useEffect(() => {
    if (!cachedMessages || cachedMessages.length === 0) return;
    if (cachedMessages === lastHydratedRef.current) return;
    if (status === "streaming" || status === "submitted") return;

    if (messages.length === 0 || !hasInteractedRef.current) {
      lastHydratedRef.current = cachedMessages;
      setMessages(cachedMessages);
    }
  }, [cachedMessages, messages.length, setMessages, status]);

  useEffect(() => {
    if (status === "streaming") return;
    if (messages.length === 0) return;
    if (messages === lastHydratedRef.current) return;
    lastHydratedRef.current = messages;
    setMessagesForChat(props.chatId, messages);
  }, [messages, props.chatId, setMessagesForChat, status]);

  useEffect(() => {
    if (!error) return;
    const limit = parseLimitError(error.message);
    if (limit) toast.error(limitMessage(limit), { duration: 6000 });
  }, [error]);

  const requestAutoTitle = useCallback(
    (chatId: string, firstMessage: string) => {
      const attempt = async (retryOnNotFound: boolean) => {
        try {
          const response = await fetch("/api/chat/title", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chatId, firstMessage }),
          });

          if (response.status === 404 && retryOnNotFound) {
            setTimeout(() => {
              void attempt(false);
            }, 1000);
            return;
          }

          if (!response.ok) return;
          const data = (await response.json()) as { title?: string };
          if (data.title) {
            updateChat(chatId, { title: data.title });
          }
        } catch {
          // Silently ignore auto-title errors
        }
      };

      void attempt(true);
    },
    [updateChat]
  );

  const submitPrompt = useCallback(
    (message: PromptInputMessage) => {
      const rawText = message.text ?? "";
      const hasText = Boolean(rawText.trim());
      const hasAttachments = Boolean(message.files?.length);

      if (!(hasText || hasAttachments)) {
        return;
      }

      hasInteractedRef.current = true;
      const isNewChat = !chatsRef.current.some((c) => c.id === props.chatId);
      const textToSend = rawText || "Sent with attachments";

      if (isNewChat) {
        const now = new Date();
        addChat({
          id: props.chatId,
          title: getImmediateTitle(textToSend),
          userId: props.userId,
          createdAt: now,
          updatedAt: now,
        });

        if (typeof window !== "undefined") {
          window.history.pushState(null, "", `/chat/${props.chatId}`);
        }
      }

      void sendMessage(
        {
          text: textToSend,
          files: message.files,
        },
        {
          body: {
            model: modelRef.current,
            webSearch: webSearchRef.current,
            chatId: props.chatId,
          },
        }
      );

      if (isNewChat && hasText) {
        requestAutoTitle(props.chatId, rawText.trim());
      }
    },
    [addChat, props.chatId, props.userId, requestAutoTitle, sendMessage]
  );

  const handleStop = useCallback(() => {
    void stop();
  }, [stop]);

  const handleWebSearchToggle = useCallback(() => {
    setWebSearch((prev) => !prev);
  }, []);

  const handleCopy = useCallback((message: UIMessage) => {
    const text = extractMessageText(message);
    void navigator.clipboard.writeText(text);
    setCopiedMessageId(message.id);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedMessageId((prev) => (prev === message.id ? null : prev));
    }, 1500);
  }, []);

  const handleRetry = useCallback(
    (messageId: string) => {
      hasInteractedRef.current = true;
      void regenerate({
        messageId,
        body: {
          model: modelRef.current,
          webSearch: webSearchRef.current,
          chatId: props.chatId,
        },
      });
    },
    [props.chatId, regenerate]
  );

  const handleBranch = useCallback(
    (messageIndex: number) => {
      branchChat(props.chatId, messageIndex);
      toast.success("Branched conversation");
    },
    [branchChat, props.chatId]
  );

  const isStreaming = status === "streaming" || status === "submitted";
  const isExistingChat = chats.some((c) => c.id === props.chatId);

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-hidden">
        <Conversation className="h-full">
          <ConversationContent className="max-w-[80%] mx-auto min-h-full flex flex-col">
            {messages.length === 0 && !isExistingChat ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                <div className="mb-3 flex size-10 items-center justify-center rounded-xl border bg-secondary text-primary">
                  <SparklesIcon className="size-5" />
                </div>
                <h2 className="text-xl font-semibold tracking-tight">
                  What are we building today?
                </h2>
                <p className="mt-1 text-sm text-muted-foreground max-w-md">
                  Pick a starter below or start typing. Press{" "}
                  <kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs font-mono">
                    ⌘K
                  </kbd>{" "}
                  to search threads anytime.
                </p>
                <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => submitPrompt({ text: chip.prompt })}
                      className="group rounded-xl border bg-card/60 px-4 py-3 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <div className="text-sm font-medium">{chip.label}</div>
                      <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground group-hover:text-accent-foreground/80">
                        {chip.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, messageIndex) => {
                const isLastMessage = messageIndex === messages.length - 1;
                const isThisMessageStreaming = isStreaming && isLastMessage;
                const sourceParts = message.parts.filter(
                  (part) => part.type === "source-url"
                );

                return (
                  <div key={message.id}>
                    {message.role === "assistant" && sourceParts.length > 0 && (
                      <Sources>
                        <SourcesTrigger count={sourceParts.length} />
                        {sourceParts.map((part, i) => (
                          <SourcesContent key={`${message.id}-src-${i}`}>
                            <Source href={part.url} title={part.url} />
                          </SourcesContent>
                        ))}
                      </Sources>
                    )}
                    {message.parts.map((part, i) => {
                      switch (part.type) {
                        case "text":
                          return (
                            <Fragment key={`${message.id}-${i}`}>
                              <Message from={message.role}>
                                <MessageContent variant="flat">
                                  <Response>{part.text}</Response>
                                </MessageContent>
                              </Message>
                            </Fragment>
                          );
                        case "reasoning":
                          return (
                            <Reasoning
                              key={`${message.id}-${i}`}
                              className="w-full"
                              isStreaming={
                                status === "streaming" &&
                                i === message.parts.length - 1 &&
                                isLastMessage
                              }
                            >
                              <ReasoningTrigger />
                              <ReasoningContent>{part.text}</ReasoningContent>
                            </Reasoning>
                          );
                        default:
                          return null;
                      }
                    })}
                    {message.role === "assistant" && !isThisMessageStreaming && (
                      <Actions className="mt-1">
                        <Action
                          onClick={() => handleCopy(message)}
                          label={
                            copiedMessageId === message.id ? "Copied" : "Copy"
                          }
                          tooltip={
                            copiedMessageId === message.id ? "Copied" : "Copy"
                          }
                        >
                          {copiedMessageId === message.id ? (
                            <CheckIcon className="size-3.5 text-emerald-500" />
                          ) : (
                            <CopyIcon className="size-3.5" />
                          )}
                        </Action>
                        <Action
                          onClick={() => handleRetry(message.id)}
                          label="Retry"
                          tooltip="Retry"
                          disabled={isStreaming}
                        >
                          <RefreshCcwIcon className="size-3.5" />
                        </Action>
                        <Action
                          onClick={() => handleBranch(messageIndex)}
                          label="Branch off"
                          tooltip="Branch off"
                        >
                          <GitBranchIcon className="size-3.5" />
                        </Action>
                      </Actions>
                    )}
                  </div>
                );
              })
            )}
            {status === "submitted" && <TypingIndicator />}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      </div>

      <ChatComposer
        status={status}
        model={model}
        webSearch={webSearch}
        onModelChange={setModel}
        onWebSearchToggle={handleWebSearchToggle}
        onSubmitMessage={submitPrompt}
        onStop={handleStop}
      />
    </div>
  );
};

export default ChatComponent;
