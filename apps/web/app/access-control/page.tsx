import { redirect } from "next/navigation";

import { AccessControlWorkspace } from "@/components/access-control-workspace";
import { getRequiredUser } from "@/lib/auth";

export default async function AccessControlPage() {
  const viewer = await getRequiredUser("/access-control");

  if (!viewer.organization) {
    redirect("/onboarding?redirectTo=/access-control" as never);
  }

  return <AccessControlWorkspace viewer={viewer} />;
}
