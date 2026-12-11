import { AuthModal } from "./components/AuthModal";
import { MonitorModal } from "./components/MonitorModal";
import { Sidebar } from "./components/Sidebar";
import { WordDetailPanel } from "./components/WordDetailPanel";
import { WordListPanel } from "./components/WordListPanel";
import { useAppBootstrap } from "./hooks/useAppBootstrap";
import { AppStoreProvider } from "./store";

export default function App() {
  return (
    <AppStoreProvider>
      <AppShell />
    </AppStoreProvider>
  );
}

function AppShell() {
  useAppBootstrap();

  return (
    <>
      <main className="app-shell">
        <Sidebar />
        <WordListPanel />
        <WordDetailPanel />
      </main>
      <AuthModal />
      <MonitorModal />
    </>
  );
}
