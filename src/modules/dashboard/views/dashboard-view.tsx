import { GmailCard } from "@/modules/gmail";
import { ActivityCard } from "../components/activity/activity-card";
import { Hero } from "../components/hero";
import { MyTasksCard } from "../components/my-tasks-card";
import { OnboardingCard } from "../components/onboarding-card";
import { RecentDocsCard } from "../components/recent-docs-card";

export function DashboardView() {
  return (
    <div className="space-y-7">
      <Hero />
      <OnboardingCard />
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-10">
        <MyTasksCard />
        <aside className="flex min-w-0 flex-col gap-7">
          <RecentDocsCard />
          <GmailCard />
          <ActivityCard />
        </aside>
      </div>
    </div>
  );
}
