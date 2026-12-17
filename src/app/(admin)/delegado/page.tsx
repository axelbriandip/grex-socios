import { redirect } from "next/navigation";

export default function LegacyDelegateRedirectPage() {
  redirect("/admin/delegado");
}
