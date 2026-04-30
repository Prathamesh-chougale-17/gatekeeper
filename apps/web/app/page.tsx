import { GatekeeperOverview } from "@/components/gatekeeper-overview";
import { publicEnv } from "@/lib/env";

export default function HomePage() {
  return <GatekeeperOverview environment={publicEnv.NEXT_PUBLIC_APP_ENV} />;
}
