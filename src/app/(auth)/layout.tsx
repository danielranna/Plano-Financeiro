import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100 p-4">
      <Logo className="mb-6" />
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
