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
      <main className="flex-1 overflow-y-auto p-6 lg:p-8 main-content-bg">
        <div className="max-w-7xl mx-auto animate-fadeIn">{children}</div>
      </main>
    </div>
  );
}
