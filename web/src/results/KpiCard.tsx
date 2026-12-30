type KpiCardProps = Readonly<{
	label: string;
	value: string;
}>;

export function KpiCard({ label, value }: KpiCardProps) {
	return (
		<div className="rounded border border-line bg-surface p-4">
			<dt className="text-muted">{label}</dt>
			<dd className="m-0 text-2xl font-bold">{value}</dd>
		</div>
	);
}
