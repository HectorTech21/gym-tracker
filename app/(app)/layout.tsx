import { RestTimerProvider } from "@/components/RestTimer";
import { Suspense } from "react";
import { TabBar, TabBarView } from "@/components/TabBar";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <RestTimerProvider>
      <main className="pb-tabbar mx-auto max-w-lg">{children}</main>
      <Suspense fallback={<TabBarView path={null} />}>
        <TabBar />
      </Suspense>
    </RestTimerProvider>
  );
}
