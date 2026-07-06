export default function ComingSoon({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-primary">{title}</h1>
        <p className="text-sm text-muted">{description}</p>
      </div>
      <div className="card p-12 text-center">
        <div className="text-primary font-medium">Coming in {phase}</div>
        <p className="text-sm text-muted mt-1">
          This module is scaffolded and will be implemented in {phase}.
        </p>
      </div>
    </div>
  );
}
