import { useEffect, useRef, useState } from "react";
import { Heart, Loader2, Plus, X, Upload, MessageCircle, AlertTriangle, Shield, Send, Bookmark, MoreHorizontal } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAddComment } from "@/hooks/useComments";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

interface ReelComment {
  id: string;
  content: string;
  is_hidden: boolean;
  hidden_reason: string | null;
  created_at: string;
  profiles: { username: string; avatar_url: string | null } | null;
}

interface Reel {
  id: string;
  profile_id: string;
  media_url: string;
  media_type: string;
  caption: string | null;
  created_at: string;
  profiles: { username: string; display_name: string; avatar_url: string | null };
  reel_likes: { count: number }[];
  comments: ReelComment[];
}

const Reels = () => {
  const { user } = useAuth();
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const fetchReels = async (isInitial = true) => {
    if (isInitial) setLoading(true);
    const { data } = await supabase
      .from("reels")
      .select("*, profiles(*), reel_likes(count), comments(*, profiles(*))")
      .order("created_at", { ascending: false });
    setReels((data as any) || []);
    if (user) {
      const { data: likes } = await supabase.from("reel_likes").select("reel_id").eq("profile_id", user.id);
      setLikedIds(new Set((likes || []).map((l: any) => l.reel_id)));
    }
    if (isInitial) setLoading(false);
  };

  useEffect(() => { fetchReels(true); }, [user]);

  useEffect(() => {
    const channel = supabase
      .channel("reel-comments-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, () => fetchReels(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "reel_likes" }, () => fetchReels(false))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  const toggleLike = async (reelId: string) => {
    if (!user) { toast.error("Sign in to like"); return; }
    const liked = likedIds.has(reelId);
    const next = new Set(likedIds);
    if (liked) {
      next.delete(reelId);
      await supabase.from("reel_likes").delete().eq("reel_id", reelId).eq("profile_id", user.id);
    } else {
      next.add(reelId);
      await supabase.from("reel_likes").insert({ reel_id: reelId, profile_id: user.id });
    }
    setLikedIds(next);
    fetchReels();
  };

  return (
    <div className="h-screen w-full flex justify-center bg-background">
      <div className="relative h-full w-full max-w-[450px] sm:py-4">
        {user && (
          <div className="absolute top-6 right-4 z-50">
             <CreateReelDialog onCreated={fetchReels} />
          </div>
        )}
        <div className="h-full w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar sm:rounded-xl sm:border border-border bg-black">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-white" />
            </div>
          ) : reels.length === 0 ? (
            <div className="h-full flex items-center justify-center text-white/50">
              No reels yet. Be the first!
            </div>
          ) : (
            reels.map((reel) => (
              <div key={reel.id} className="h-full w-full snap-start relative">
                <ReelItem
                  reel={reel}
                  liked={likedIds.has(reel.id)}
                  onLike={() => toggleLike(reel.id)}
                  currentUserId={user?.id}
                />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

function ReelItem({ reel, liked, onLike, currentUserId }: {
  reel: Reel; liked: boolean; onLike: () => void; currentUserId?: string;
}) {
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const addComment = useAddComment();

  // Auto-play / pause on intersection observer could be added here for production.
  // We'll use a simple click to toggle play/pause for now.
  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    addComment.mutate(
      { reelId: reel.id, content: commentText.trim() },
      { onSuccess: () => setCommentText("") }
    );
  };

  return (
    <div className="h-full w-full relative bg-black group overflow-hidden">
      {/* Video/Image Content */}
      <div className="absolute inset-0 flex items-center justify-center cursor-pointer" onClick={togglePlay}>
        {reel.media_type === "video" ? (
          <video
            ref={videoRef}
            src={reel.media_url}
            autoPlay
            loop
            muted // Muted by default to allow autoplay
            playsInline
            className="w-full h-full object-cover"
          />
        ) : (
          <img src={reel.media_url} alt={reel.caption || ""} className="w-full h-full object-cover" />
        )}
      </div>

      {/* Overlay Gradient for Text Readability */}
      <div className="absolute bottom-0 left-0 right-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />

      {/* Right Side Actions Overlay */}
      <div className="absolute right-4 bottom-20 flex flex-col items-center gap-6 z-10">
        <button onClick={onLike} className="flex flex-col items-center gap-1 hover:opacity-80 transition-opacity">
          <div className="p-2 bg-black/20 rounded-full backdrop-blur-sm">
            <Heart className={`h-7 w-7 ${liked ? "fill-red-500 text-red-500" : "text-white"}`} />
          </div>
          <span className="text-white text-xs font-semibold drop-shadow-md">{reel.reel_likes?.[0]?.count || 0}</span>
        </button>

        <button onClick={() => setShowComments(true)} className="flex flex-col items-center gap-1 hover:opacity-80 transition-opacity">
          <div className="p-2 bg-black/20 rounded-full backdrop-blur-sm">
            <MessageCircle className="h-7 w-7 text-white" />
          </div>
          <span className="text-white text-xs font-semibold drop-shadow-md">{(reel.comments || []).length}</span>
        </button>

        <button className="flex flex-col items-center gap-1 hover:opacity-80 transition-opacity" onClick={() => toast("Share feature coming soon!")}>
          <div className="p-2 bg-black/20 rounded-full backdrop-blur-sm">
            <Send className="h-7 w-7 text-white -rotate-12" />
          </div>
          <span className="text-white text-xs font-semibold drop-shadow-md">Share</span>
        </button>

        <button className="flex flex-col items-center gap-1 hover:opacity-80 transition-opacity">
          <div className="p-2 bg-black/20 rounded-full backdrop-blur-sm">
            <MoreHorizontal className="h-7 w-7 text-white" />
          </div>
        </button>
        
        <div className="mt-4 w-8 h-8 rounded-md border-2 border-white overflow-hidden bg-muted">
           <img src={reel.profiles?.avatar_url || "/placeholder.svg"} className="w-full h-full object-cover" />
        </div>
      </div>

      {/* Bottom Info Overlay */}
      <div className="absolute bottom-4 left-4 right-20 z-10">
        <div className="flex items-center gap-3 mb-3">
          <Avatar className="h-9 w-9 ring-2 ring-white/50 cursor-pointer">
            <AvatarImage src={reel.profiles?.avatar_url || ""} />
            <AvatarFallback>{reel.profiles?.username?.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="flex items-center gap-2">
            <span className="text-white font-bold text-sm drop-shadow-md hover:underline cursor-pointer">
              {reel.profiles?.username}
            </span>
            <span className="text-white/80 text-xs font-semibold px-2 py-0.5 rounded border border-white/50 hover:bg-white/20 transition-colors cursor-pointer">
              Follow
            </span>
          </div>
        </div>
        
        {reel.caption && (
          <p className="text-white text-sm drop-shadow-md line-clamp-2 pr-4">
            {reel.caption}
          </p>
        )}
      </div>
      
      {/* Comments Overlay */}
      <div 
        className={`absolute inset-x-0 bottom-0 bg-background z-50 rounded-t-xl flex flex-col shadow-2xl border-t border-border transition-all duration-300 ease-in-out ${
          showComments ? "h-[60%] translate-y-0" : "h-[60%] translate-y-full"
        }`}
      >
        <div className="p-3 border-b border-border flex items-center justify-between shrink-0 relative bg-background rounded-t-xl">
          <h3 className="text-sm font-semibold mx-auto">Comments</h3>
          <button onClick={() => setShowComments(false)} className="absolute right-4 p-1.5 hover:bg-muted rounded-full transition-colors">
             <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-background">
          {(reel.comments || []).length === 0 ? (
             <div className="text-center text-muted-foreground mt-10">No comments yet.</div>
          ) : (
             [...(reel.comments || [])]
             .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
             .map(c => {
               if (c.is_hidden) {
                 return (
                   <div key={c.id} className="border-2 border-destructive rounded-lg bg-destructive/10 p-3 space-y-1.5 mt-2">
                     <div className="flex items-center gap-2">
                       <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
                       <span className="text-xs font-bold text-destructive uppercase tracking-wide">
                         Flagged by AI
                       </span>
                     </div>
                     <div className="flex gap-2 text-sm">
                       <Avatar className="h-6 w-6 mt-0.5 shrink-0">
                         <AvatarImage src={c.profiles?.avatar_url || ""} />
                         <AvatarFallback>{c.profiles?.username?.slice(0, 2).toUpperCase()}</AvatarFallback>
                       </Avatar>
                       <div className="min-w-0">
                         <p>
                           <span className="font-semibold mr-1.5 text-destructive">{c.profiles?.username}</span>
                           <span className="italic text-destructive/70 line-through">{c.content}</span>
                         </p>
                         {c.hidden_reason && (
                           <div className="mt-1">
                             <span className="bg-destructive text-destructive-foreground text-[10px] px-2 py-0.5 rounded font-semibold">
                               {c.hidden_reason}
                             </span>
                           </div>
                         )}
                         <p className="text-xs text-destructive/50 mt-1">
                           {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                         </p>
                       </div>
                     </div>
                   </div>
                 );
               }
               
               return (
                 <div key={c.id} className="flex gap-3 text-sm mt-2">
                   <Avatar className="h-8 w-8 shrink-0">
                     <AvatarImage src={c.profiles?.avatar_url || ""} />
                     <AvatarFallback>{c.profiles?.username?.slice(0, 2).toUpperCase()}</AvatarFallback>
                   </Avatar>
                   <div>
                     <p>
                       <span className="font-semibold mr-2">{c.profiles?.username}</span>
                       {c.content}
                     </p>
                     <p className="text-xs text-muted-foreground mt-1">
                       {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                     </p>
                   </div>
                 </div>
               );
             })
          )}
        </div>
        <div className="p-3 border-t border-border shrink-0 bg-background">
          <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarFallback>U</AvatarFallback>
            </Avatar>
            <Input
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add a comment..."
              className="flex-1 rounded-full bg-muted/50 border-transparent h-9 px-4 text-sm focus-visible:ring-1 focus-visible:ring-primary"
            />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              disabled={!commentText.trim() || addComment.isPending}
              className="text-primary font-semibold text-sm hover:bg-transparent"
            >
              {addComment.isPending ? "..." : "Post"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function CreateReelDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("video/") && !f.type.startsWith("image/")) {
      toast.error("Pick a video or image"); return;
    }
    if (f.size > 50 * 1024 * 1024) { toast.error("Max 50MB"); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const ext = file.name.split(".").pop();
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("reels").upload(path, file);
      if (upErr) throw upErr;
      const url = supabase.storage.from("reels").getPublicUrl(path).data.publicUrl;
      const media_type = file.type.startsWith("video/") ? "video" : "image";
      const { error } = await supabase.from("reels").insert({
        profile_id: user.id, media_url: url, media_type, caption: caption.trim() || null,
      });
      if (error) throw error;
      toast.success("Reel posted!");
      setOpen(false); setFile(null); setPreview(null); setCaption("");
      onCreated();
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally { setUploading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="bg-white/20 hover:bg-white/30 text-white border-none backdrop-blur-md">
          <Plus className="h-4 w-4 mr-1" /> Create Reel
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Create Reel</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <input ref={fileRef} type="file" accept="video/*,image/*" onChange={onPick} className="hidden" />
          {preview ? (
            <div className="relative rounded-lg overflow-hidden bg-black aspect-[9/16]">
              {file?.type.startsWith("video/") ? (
                <video src={preview} controls className="w-full h-full object-contain" />
              ) : (
                <img src={preview} className="w-full h-full object-contain" alt="" />
              )}
              <button onClick={() => { setFile(null); setPreview(null); if (fileRef.current) fileRef.current.value=""; }}
                className="absolute top-2 right-2 bg-background/80 rounded-full p-1.5"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <button onClick={() => fileRef.current?.click()}
              className="w-full aspect-[9/16] rounded-lg border-2 border-dashed border-border hover:border-primary/50 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Upload className="h-10 w-10" />
              <span className="text-sm">Click to upload video or image</span>
            </button>
          )}
          <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Write a caption..." className="bg-muted/50 resize-none" rows={2} maxLength={300} />
          <Button onClick={submit} disabled={!file || uploading} className="w-full gradient-bg text-primary-foreground">
            {uploading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Uploading...</> : "Share Reel"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default Reels;
