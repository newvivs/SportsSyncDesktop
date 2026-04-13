import { useState, useRef, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Bot, Send, User, Sparkles, Calendar, Trophy, Users, HelpCircle, CheckCircle2, Loader2, Wrench } from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "action";
  content: string;
  timestamp: Date;
  actionResult?: {
    tool: string;
    result: Record<string, unknown>;
  };
  toolCall?: {
    name: string;
    args: Record<string, unknown>;
  };
}

const suggestedPrompts = [
  {
    icon: Calendar,
    label: "Schedule a Class",
    prompt: "Schedule a weekly morning yoga class at 9am starting next Monday for my organization",
  },
  {
    icon: Trophy,
    label: "View My Events",
    prompt: "Show me all upcoming events for my organization",
  },
  {
    icon: Users,
    label: "Add a Team",
    prompt: "Create a new CrossFit team called 'Morning Warriors' in my organization",
  },
  {
    icon: HelpCircle,
    label: "Getting Started",
    prompt: "What organizations do I belong to and what can I manage?",
  },
];

const toolDisplayNames: Record<string, string> = {
  list_user_organizations: "Looking up your organizations",
  get_organization_details: "Getting organization details",
  list_organization_events: "Checking events",
  create_event: "Creating event",
  create_team: "Creating team",
  update_organization: "Updating organization",
  delete_event: "Deleting event",
  delete_recurring_events: "Deleting recurring event series",
};

export default function AiAssistant() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content: `Hello! I'm your SportSync AI Assistant. I can help you manage your organization by:

- **Viewing your organizations**, teams, and events
- **Creating events and classes** (recurring or one-time)
- **Adding new teams** to your organization
- **Updating organization settings**

I can take actions directly on your behalf. Just tell me what you need!`,
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [activeToolCalls, setActiveToolCalls] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, activeToolCalls]);

  const handleSend = async (content?: string) => {
    const messageContent = content || input.trim();
    if (!messageContent || isLoading) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: "user",
      content: messageContent,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);
    setActiveToolCalls([]);

    try {
      const history = messages
        .filter((m) => m.id !== "welcome")
        .map((m) => {
          if (m.role === "action") {
            return { role: "assistant" as const, content: `[Action completed: ${m.content}]` };
          }
          return { role: m.role as "user" | "assistant", content: m.content };
        });

      const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ message: messageContent, history, timezone: userTimezone }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "Unknown error");
        throw new Error(response.status === 401 ? "Your session has expired. Please refresh the page and log in again." : `Request failed: ${errorText}`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let fullContent = "";
      const assistantMessageId = (Date.now() + 1).toString();
      let hasAssistantMessage = false;
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));

            if (data.toolCall) {
              const displayName = toolDisplayNames[data.toolCall.name] || data.toolCall.name;
              setActiveToolCalls((prev) => [...prev, displayName]);
            }

            if (data.actionResult) {
              setActiveToolCalls([]);
              const result = data.actionResult.result;
              setMessages((prev) => [
                ...prev,
                {
                  id: `action-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  role: "action",
                  content: result.message || "Action completed successfully.",
                  timestamp: new Date(),
                  actionResult: data.actionResult,
                },
              ]);
            }

            if (data.toolError) {
              setActiveToolCalls([]);
              const toolName = toolDisplayNames[data.toolError.tool] || data.toolError.tool;
              setMessages((prev) => [
                ...prev,
                {
                  id: `error-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  role: "assistant",
                  content: `Could not complete action (${toolName}): ${data.toolError.error}`,
                  timestamp: new Date(),
                },
              ]);
            }

            if (data.content) {
              setActiveToolCalls([]);
              if (!hasAssistantMessage) {
                hasAssistantMessage = true;
                setMessages((prev) => [
                  ...prev,
                  {
                    id: assistantMessageId,
                    role: "assistant",
                    content: data.content,
                    timestamp: new Date(),
                  },
                ]);
                fullContent = data.content;
              } else {
                fullContent += data.content;
                setMessages((prev) =>
                  prev.map((msg) =>
                    msg.id === assistantMessageId
                      ? { ...msg, content: fullContent }
                      : msg
                  )
                );
              }
            }

            if (data.error) {
              setMessages((prev) => [
                ...prev,
                {
                  id: `error-${Date.now()}`,
                  role: "assistant",
                  content: `Something went wrong: ${data.error}`,
                  timestamp: new Date(),
                },
              ]);
            }
          } catch {
            // skip malformed JSON
          }
        }
      }
      if (!hasAssistantMessage) {
        setMessages((prev) => {
          const hasRecentAction = prev.some(m => m.role === "action" && Date.now() - m.timestamp.getTime() < 10000);
          if (!hasRecentAction) {
            return [
              ...prev,
              {
                id: `fallback-${Date.now()}`,
                role: "assistant",
                content: "I completed your request but wasn't able to generate a text response. Please try asking again.",
                timestamp: new Date(),
              },
            ];
          }
          return prev;
        });
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : "Unknown error";
      console.error("[AI Chat] Error:", errorMsg);
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: "assistant",
          content: errorMsg.includes("session") ? errorMsg : `I encountered an error processing your request. Please try again. (${errorMsg})`,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
      setActiveToolCalls([]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const renderMessage = (message: ChatMessage) => {
    if (message.role === "action") {
      return (
        <div key={message.id} className="flex gap-3" data-testid={`ai-message-${message.id}`}>
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback className="bg-green-600 text-white">
              <CheckCircle2 className="h-4 w-4" />
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 rounded-lg p-3 sm:p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 mr-2 sm:mr-12">
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="secondary" className="bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300 text-xs">
                Action Completed
              </Badge>
            </div>
            <p className="text-sm text-green-800 dark:text-green-200">{message.content}</p>
          </div>
        </div>
      );
    }

    return (
      <div
        key={message.id}
        className={`flex gap-3 ${message.role === "user" ? "flex-row-reverse" : ""}`}
        data-testid={`ai-message-${message.id}`}
      >
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarFallback
            className={
              message.role === "assistant"
                ? "bg-primary text-primary-foreground"
                : "bg-muted"
            }
          >
            {message.role === "assistant" ? (
              <Bot className="h-4 w-4" />
            ) : (
              <User className="h-4 w-4" />
            )}
          </AvatarFallback>
        </Avatar>
        <div
          className={`flex-1 rounded-lg p-3 sm:p-4 ${
            message.role === "user"
              ? "bg-primary text-primary-foreground ml-2 sm:ml-12"
              : "bg-muted mr-2 sm:mr-12"
          }`}
        >
          <div className="prose prose-sm dark:prose-invert max-w-none">
            {message.content.split("\n").map((line, i) => (
              <p key={i} className="mb-2 last:mb-0">
                {line.startsWith("- **") ? (
                  <>
                    <span className="font-semibold">
                      {line.slice(4, line.indexOf("**", 4))}
                    </span>
                    {line.slice(line.indexOf("**", 4) + 2)}
                  </>
                ) : line.startsWith("- ") ? (
                  <span className="block ml-2">{line}</span>
                ) : (
                  line
                )}
              </p>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-3 sm:mb-6">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2" data-testid="text-page-title">
            <Sparkles className="h-8 w-8 text-primary" />
            AI Assistant
          </h1>
          <p className="text-muted-foreground">
            Your intelligent helper for sports management. I can take actions for you!
          </p>
        </div>
        <Badge variant="secondary" className="bg-primary/10 text-primary">
          <Bot className="mr-1 h-3 w-3" />
          Powered by AI
        </Badge>
      </div>

      <Card className="flex-1 flex flex-col overflow-hidden">
        <CardContent className="flex-1 flex flex-col p-0 overflow-hidden">
          <ScrollArea className="flex-1 p-4" ref={scrollRef}>
            <div className="space-y-6 max-w-3xl mx-auto">
              {messages.map(renderMessage)}

              {activeToolCalls.length > 0 && (
                <div className="flex gap-3">
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback className="bg-amber-500 text-white">
                      <Wrench className="h-4 w-4" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-3 sm:p-4 mr-2 sm:mr-12">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-amber-600 dark:text-amber-400" />
                      <span className="text-sm text-amber-800 dark:text-amber-200">
                        {activeToolCalls[activeToolCalls.length - 1]}...
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {isLoading && activeToolCalls.length === 0 && messages[messages.length - 1]?.role !== "assistant" && (
                <div className="flex gap-3">
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      <Bot className="h-4 w-4" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 rounded-lg bg-muted p-3 sm:p-4 mr-2 sm:mr-12">
                    <div className="flex gap-1">
                      <span className="w-2 h-2 bg-muted-foreground/50 rounded-full animate-bounce" />
                      <span className="w-2 h-2 bg-muted-foreground/50 rounded-full animate-bounce" style={{ animationDelay: "0.1s" }} />
                      <span className="w-2 h-2 bg-muted-foreground/50 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>

          {messages.length === 1 && (
            <div className="px-4 pb-4">
              <p className="text-sm text-muted-foreground mb-3">Try asking:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-3xl mx-auto">
                {suggestedPrompts.map((prompt) => (
                  <Button
                    key={prompt.label}
                    variant="outline"
                    className="justify-start h-auto py-3 px-4"
                    onClick={() => handleSend(prompt.prompt)}
                    data-testid={`prompt-${prompt.label.toLowerCase().replace(" ", "-")}`}
                  >
                    <prompt.icon className="h-4 w-4 mr-2 text-primary shrink-0" />
                    <span className="text-left truncate">{prompt.label}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="border-t p-2 sm:p-4">
            <div className="flex gap-2 max-w-3xl mx-auto">
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask me to create events, teams, or manage your organization..."
                disabled={isLoading}
                className="resize-none min-h-[44px] max-h-32"
                rows={1}
                data-testid="input-ai-message"
              />
              <Button
                onClick={() => handleSend()}
                disabled={!input.trim() || isLoading}
                data-testid="button-send-ai-message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground text-center mt-2">
              AI can make mistakes. Verify important information.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
