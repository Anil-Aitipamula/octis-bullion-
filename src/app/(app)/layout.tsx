import { redirect } from "next/navigation";
import { getCurrentUser } from "@/backend/auth/session";
import { Sidebar } from "@/frontend/components/layout/sidebar";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentUser();

  if (!session) {
    redirect("/login");
  }

  const user = {
    name: session.name,
    email: session.email,
    role: session.role,
  };

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "var(--cream)" }}>
      <Sidebar user={user} />
      <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pt-16 pb-4 sm:px-6 sm:pt-6 lg:p-8 main-content-bg">
        <div className="mx-auto w-full min-w-0 max-w-7xl animate-fadeIn">{children}</div>
      </main>
    </div>
  );
}
