import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/topbar";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { PinGate } from "@/components/auth/pin-gate";
import { Assistant } from "@/components/ai/assistant";
import { CommandPalette } from "@/components/layout/command-palette";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <PinGate>
      {/* Window shell: black in both themes (md+); the nav and top bar sit on it
          and pages render inside a rounded panel in the page theme. */}
      <div className="flex h-dvh w-full overflow-hidden bg-background md:bg-shell">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <div className="min-h-0 flex-1 md:pb-3 md:pr-3">
            <main
              id="main-content"
              className="app-scroll relative safe-area-content-top safe-area-content-bottom h-full overflow-y-auto overflow-x-hidden overscroll-y-contain px-4 md:rounded-panel md:bg-background md:px-6 md:pb-8 md:pt-6 md:shadow-card lg:px-8"
            >
              <div className="mx-auto w-full max-w-[1480px]">{children}</div>
            </main>
          </div>
          <MobileBottomNav />
          {/* Phones: a frosted strip behind the status bar so content scrolls under it cleanly. */}
          <div
            aria-hidden
            className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-background/80 backdrop-blur-xl md:hidden"
          />
        </div>
      </div>
      <Assistant />
      <CommandPalette />
    </PinGate>
  );
}
