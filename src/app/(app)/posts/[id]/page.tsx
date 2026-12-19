import { PostDetail } from "@/components/posts/post-detail";

export const metadata = { title: "Post" };

export default async function Page({ params }: PageProps<"/posts/[id]">) {
  const { id } = await params;
  return <PostDetail id={id} />;
}
