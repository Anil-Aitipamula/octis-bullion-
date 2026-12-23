"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function DaybookMetalFilter({
  metals,
  metalId,
}: {
  metals: Array<{ id: string; name: string }>;
  metalId: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <select
      aria-label="Metal"
      value={metalId || ""}
      onChange={(event) => {
        const params = new URLSearchParams(searchParams.toString());
        if (event.target.value) params.set("metalId", event.target.value);
        else params.delete("metalId");
        const query = params.toString();
        router.push(query ? `${pathname}?${query}` : pathname);
      }}
      className="h-8 w-[7.5rem] shrink-0 rounded-xl border border-[var(--gs-border)] bg-[#fdf8f0] px-1.5 text-xs font-bold text-[var(--brown)] focus:outline-none focus:ring-1 focus:ring-[var(--gs-primary)]"
    >
      <option value="">All metals</option>
      {metals.map((metal) => (
        <option key={metal.id} value={metal.id}>
          {metal.name}
        </option>
      ))}
    </select>
  );
}
