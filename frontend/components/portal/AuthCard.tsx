import { WEBSITE_URL } from "@/components/Brand";

export default function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-md mx-auto">
      <div className="mb-6 text-center">
        <h1 className="text-xl font-semibold text-primary">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
      </div>
      <div className="card p-6 space-y-4">{children}</div>
      <p className="mt-6 text-center text-xs">
        <a href={WEBSITE_URL} className="text-muted hover:text-accent transition-colors">
          ← Back to usecta.com
        </a>
      </p>
    </div>
  );
}
