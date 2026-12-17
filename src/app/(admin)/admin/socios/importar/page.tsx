import { requireClubUser } from "@/lib/auth/session";
import { ImportMembersClient } from "@/components/members/import-members-client";

export default async function ImportMembersPage() {
  const { club } = await requireClubUser(["admin", "secretary"]);

  return <ImportMembersClient clubName={club.name} clubSlug={club.slug} />;
}
