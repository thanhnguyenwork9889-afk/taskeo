import { GmailCard } from "@/modules/gmail";
import { ActivityCard } from "../components/activity/activity-card";
import { Hero } from "../components/hero";
import { MyTasksCard } from "../components/my-tasks-card";
import { OnboardingCard } from "../components/onboarding-card";
import { QuickAccess } from "../components/quick-access";
import { RecentDocsCard } from "../components/recent-docs-card";
import { SpacesCard } from "../components/spaces-card";
import { TodayCalendar } from "../components/today-calendar/today-calendar";

export function DashboardView() {
  return (
    <div className="space-y-6">
      <Hero />
      <OnboardingCard />
      <QuickAccess />
      <div className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-[minmax(0,.95fr)_minmax(0,1.35fr)_minmax(0,1fr)]">
        <TodayCalendar />
        <MyTasksCard />
        <ActivityCard />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <RecentDocsCard />
        <SpacesCard />
      </div>
      <GmailCard />
    </div>
  );
}
