export type { SerializedPost as Post } from "@/lib/posts";
export type { SerializedAsset as Asset } from "@/lib/media/service";
export type { Issue } from "@/lib/platforms/validate";
import type { SerializedPost } from "@/lib/posts";
export type PostTarget = SerializedPost["platforms"][number];
