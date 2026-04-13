import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MessageSquare, Send, Users, Search, ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import type { Team, User, DirectMessage, TeamMember } from "@shared/schema";

interface DirectMessageWithSender extends DirectMessage {
  sender?: User;
}

interface ConversationPartner {
  teamId: number;
  partnerId: string;
  partner?: User;
  teamName?: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
}

interface TeamMemberWithUser extends TeamMember {
  user?: User;
}

export default function Messages() {
  const { user: currentUser } = useAuth();
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [selectedPartner, setSelectedPartner] = useState<{ teamId: number; userId: string; name: string } | null>(null);
  const [messageContent, setMessageContent] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showMemberList, setShowMemberList] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const { data: teams, isLoading: teamsLoading } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const { data: conversations } = useQuery<ConversationPartner[]>({
    queryKey: ["/api/dm/conversations"],
  });

  const { data: teamMembers, isLoading: membersLoading } = useQuery<TeamMemberWithUser[]>({
    queryKey: ["/api/teams", parseInt(selectedTeamId), "members"],
    enabled: !!selectedTeamId,
  });

  const { data: directMessages, isLoading: messagesLoading } = useQuery<DirectMessageWithSender[]>({
    queryKey: ["/api/dm", selectedPartner?.teamId, selectedPartner?.userId],
    enabled: !!selectedPartner,
  });

  const sendMutation = useMutation({
    mutationFn: async (content: string) => {
      if (!selectedPartner) throw new Error("No partner selected");
      return apiRequest("POST", "/api/dm", {
        teamId: selectedPartner.teamId,
        receiverId: selectedPartner.userId,
        content,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dm", selectedPartner?.teamId, selectedPartner?.userId] });
      queryClient.invalidateQueries({ queryKey: ["/api/dm/conversations"] });
      setMessageContent("");
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to send message. Please try again.",
        variant: "destructive",
      });
    },
  });

  useEffect(() => {
    if (teams && teams.length > 0 && !selectedTeamId) {
      setSelectedTeamId(teams[0].id.toString());
    }
  }, [teams, selectedTeamId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [directMessages]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (messageContent.trim() && selectedPartner) {
      sendMutation.mutate(messageContent.trim());
    }
  };

  const getInitials = (firstName?: string, lastName?: string) => {
    const f = firstName?.[0] || "";
    const l = lastName?.[0] || "";
    return (f + l).toUpperCase() || "U";
  };

  const selectPartner = (teamId: number, userId: string, firstName: string, lastName: string) => {
    setSelectedPartner({ teamId, userId, name: `${firstName} ${lastName}` });
    setShowMemberList(false);
  };

  const filteredMembers = teamMembers?.filter((m) => {
    if (m.userId === currentUser?.id) return false;
    if (!searchQuery) return true;
    const name = `${m.user?.firstName || ""} ${m.user?.lastName || ""}`.toLowerCase();
    return name.includes(searchQuery.toLowerCase());
  });

  const getUnreadForPartner = (teamId: number, partnerId: string) => {
    return conversations?.find((c) => c.teamId === teamId && c.partnerId === partnerId)?.unreadCount || 0;
  };

  const recentConversations = conversations?.filter((c) => {
    if (!selectedTeamId) return false;
    return c.teamId === parseInt(selectedTeamId);
  });

  const getRoleBadge = (role: string) => {
    const labels: Record<string, string> = {
      coach: "Coach",
      head_coach: "Head Coach",
      assistant_coach: "Asst. Coach",
      team_manager: "Manager",
      player: "Player",
      parent: "Parent",
    };
    return labels[role] || role;
  };

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" data-testid="text-page-title">Messages</h1>
          <p className="text-muted-foreground">
            Chat directly with your team members and coaches.
          </p>
        </div>
      </div>

      <div className="flex-1 flex gap-2 sm:gap-4 overflow-hidden">
        {/* Left Panel: Team Members / Conversations */}
        <div className={`flex flex-col w-full md:w-80 md:flex-shrink-0 ${!showMemberList && selectedPartner ? "hidden md:flex" : "flex"}`}>
          <Card className="flex-1 flex flex-col overflow-hidden">
            <div className="p-3 border-b space-y-3">
              <Select value={selectedTeamId} onValueChange={(val) => { setSelectedTeamId(val); setSelectedPartner(null); setShowMemberList(true); }}>
                <SelectTrigger data-testid="select-team-chat">
                  <SelectValue placeholder="Select a team" />
                </SelectTrigger>
                <SelectContent>
                  {teams?.map((team) => (
                    <SelectItem key={team.id} value={team.id.toString()}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search members..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                  data-testid="input-search-members"
                />
              </div>
            </div>
            <CardContent className="flex-1 p-0 overflow-hidden">
              <ScrollArea className="h-full">
                {teamsLoading || membersLoading ? (
                  <div className="p-3 space-y-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="flex gap-3 items-center">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="space-y-1 flex-1">
                          <Skeleton className="h-4 w-28" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : !selectedTeamId ? (
                  <div className="flex flex-col items-center justify-center h-full text-center p-6">
                    <Users className="h-12 w-12 text-muted-foreground/50" />
                    <p className="mt-2 text-sm text-muted-foreground">Select a team to see members</p>
                  </div>
                ) : (
                  <div className="py-1">
                    {recentConversations && recentConversations.length > 0 && !searchQuery && (
                      <>
                        <div className="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Recent Conversations</div>
                        {recentConversations.map((conv) => {
                          const isActive = selectedPartner?.teamId === conv.teamId && selectedPartner?.userId === conv.partnerId;
                          return (
                            <button
                              key={`${conv.teamId}-${conv.partnerId}`}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover-elevate ${isActive ? "bg-accent" : ""}`}
                              onClick={() => selectPartner(conv.teamId, conv.partnerId, conv.partner?.firstName || "", conv.partner?.lastName || "")}
                              data-testid={`conversation-${conv.partnerId}`}
                            >
                              <Avatar className="h-10 w-10 flex-shrink-0">
                                <AvatarFallback className="bg-primary/10 text-primary text-sm">
                                  {getInitials(conv.partner?.firstName, conv.partner?.lastName)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-sm truncate">
                                    {conv.partner?.firstName} {conv.partner?.lastName}
                                  </span>
                                  {(conv.unreadCount ?? 0) > 0 && (
                                    <Badge variant="default" className="text-xs h-5 min-w-5 flex items-center justify-center">
                                      {conv.unreadCount}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground truncate">{conv.lastMessage}</p>
                              </div>
                            </button>
                          );
                        })}
                        <div className="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider border-t mt-1 pt-2">All Members</div>
                      </>
                    )}
                    {filteredMembers && filteredMembers.length > 0 ? (
                      filteredMembers.map((member) => {
                        const isActive = selectedPartner?.teamId === parseInt(selectedTeamId) && selectedPartner?.userId === member.userId;
                        const unread = getUnreadForPartner(parseInt(selectedTeamId), member.userId);
                        return (
                          <button
                            key={member.id}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover-elevate ${isActive ? "bg-accent" : ""}`}
                            onClick={() => selectPartner(parseInt(selectedTeamId), member.userId, member.user?.firstName || "", member.user?.lastName || "")}
                            data-testid={`member-${member.userId}`}
                          >
                            <Avatar className="h-10 w-10 flex-shrink-0">
                              <AvatarFallback className="bg-primary/10 text-primary text-sm">
                                {getInitials(member.user?.firstName, member.user?.lastName)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm truncate">
                                  {member.user?.firstName} {member.user?.lastName}
                                </span>
                                {unread > 0 && (
                                  <Badge variant="default" className="text-xs h-5 min-w-5 flex items-center justify-center">
                                    {unread}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Badge variant="secondary" className="text-xs">{getRoleBadge(member.role)}</Badge>
                              </div>
                            </div>
                          </button>
                        );
                      })
                    ) : searchQuery ? (
                      <div className="p-4 text-center text-sm text-muted-foreground">No members found</div>
                    ) : null}
                  </div>
                )}
              </ScrollArea>
            </CardContent>
          </Card>
        </div>

        {/* Right Panel: Chat */}
        <Card className={`flex-1 flex flex-col overflow-hidden ${showMemberList && !selectedPartner ? "hidden md:flex" : "flex"}`}>
          {!selectedPartner ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
              <MessageSquare className="h-16 w-16 text-muted-foreground/50" />
              <h3 className="mt-4 text-lg font-semibold" data-testid="text-no-conversation">Select a Conversation</h3>
              <p className="mt-1 text-muted-foreground max-w-sm">
                Choose a team member from the list to start a conversation.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b px-4 py-3">
                <Button
                  size="icon"
                  variant="ghost"
                  className="md:hidden"
                  onClick={() => { setShowMemberList(true); setSelectedPartner(null); }}
                  data-testid="button-back-to-members"
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>
                <Avatar className="h-9 w-9">
                  <AvatarFallback className="bg-primary/10 text-primary text-sm">
                    {getInitials(selectedPartner.name.split(" ")[0], selectedPartner.name.split(" ")[1])}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-medium text-sm" data-testid="text-chat-partner-name">{selectedPartner.name}</p>
                  <p className="text-xs text-muted-foreground">{teams?.find(t => t.id === selectedPartner.teamId)?.name}</p>
                </div>
              </div>
              <CardContent className="flex-1 flex flex-col p-0 overflow-hidden">
                <ScrollArea className="flex-1 p-4" ref={scrollRef}>
                  {messagesLoading ? (
                    <div className="space-y-4">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="flex gap-3">
                          <Skeleton className="h-8 w-8 rounded-full" />
                          <div className="space-y-1">
                            <Skeleton className="h-4 w-24" />
                            <Skeleton className="h-12 w-48" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : directMessages && directMessages.length > 0 ? (
                    <div className="space-y-3">
                      {directMessages.map((dm) => {
                        const isMe = dm.senderId === currentUser?.id;
                        return (
                          <div
                            key={dm.id}
                            className={`flex gap-2 ${isMe ? "flex-row-reverse" : ""}`}
                            data-testid={`dm-${dm.id}`}
                          >
                            <Avatar className="h-8 w-8 flex-shrink-0">
                              <AvatarFallback className={`text-xs ${isMe ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}>
                                {getInitials(dm.sender?.firstName, dm.sender?.lastName)}
                              </AvatarFallback>
                            </Avatar>
                            <div className={`max-w-[85%] sm:max-w-[70%] ${isMe ? "items-end" : ""}`}>
                              <div className={`rounded-lg p-3 ${isMe ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                                <p className="text-sm break-words">{dm.content}</p>
                              </div>
                              <p className={`text-xs text-muted-foreground mt-1 ${isMe ? "text-right" : ""}`}>
                                {format(new Date(dm.createdAt), "h:mm a")}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-center">
                      <MessageSquare className="h-12 w-12 text-muted-foreground/50" />
                      <p className="mt-2 text-sm text-muted-foreground">
                        No messages yet. Say hello!
                      </p>
                    </div>
                  )}
                </ScrollArea>

                <form
                  onSubmit={handleSend}
                  className="flex gap-2 border-t p-3"
                >
                  <Input
                    value={messageContent}
                    onChange={(e) => setMessageContent(e.target.value)}
                    placeholder={`Message ${selectedPartner.name}...`}
                    disabled={sendMutation.isPending}
                    data-testid="input-message"
                  />
                  <Button
                    type="submit"
                    disabled={!messageContent.trim() || sendMutation.isPending}
                    data-testid="button-send-message"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
