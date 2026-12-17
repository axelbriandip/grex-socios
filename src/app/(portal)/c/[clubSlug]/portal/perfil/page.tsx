import { requireMemberSession } from "@/lib/auth/session";
import { PortalProfileClient } from "@/components/portal/portal-profile-client";

interface MemberPortalProfilePageProps {
  params: Promise<{ clubSlug: string }>;
}

export default async function MemberPortalProfilePage({
  params,
}: MemberPortalProfilePageProps) {
  const { clubSlug } = await params;
  const { member, club } = await requireMemberSession(clubSlug);

  return (
    <PortalProfileClient
      clubSlug={club.slug}
      fullName={`${member.first_name} ${member.last_name}`}
      dni={member.dni}
      memberNumber={member.member_number}
      email={member.email}
      phoneWhatsapp={member.phone_whatsapp}
      mustChangePassword={member.must_change_password}
    />
  );
}
