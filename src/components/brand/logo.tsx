import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="32" height="32" rx="7" fill="#172033" />
      <path
        fill="#3dba7a"
        d="M10.5 7.5h6.8c3.4 0 5.7 2 5.7 5.05 0 3.05-2.3 5.05-5.7 5.05H13.6V24.5h-3.1V7.5zm3.1 2.5v5.1h3.5c1.6 0 2.6-.8 2.6-2.55S18.7 10 17.1 10h-3.5z"
      />
    </svg>
  );
}

export function Logo({
  compact = false,
  tone = "dark",
  className,
}: {
  compact?: boolean;
  tone?: "dark" | "light";
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)} title="Plano Financeiro">
      <BrandMark />
      {compact ? null : (
        <span
          className={cn(
            "truncate text-base font-semibold tracking-tight",
            tone === "light" ? "text-white" : "text-foreground"
          )}
        >
          Plano Financeiro
        </span>
      )}
    </div>
  );
}
