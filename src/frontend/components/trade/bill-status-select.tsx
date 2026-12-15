type BillStatusSelectProps = {
  pending: boolean;
  onChange: (pending: boolean) => void;
  completedLabel: "Received" | "Delivered";
  disabled?: boolean;
  className: string;
};

export function BillStatusSelect({
  pending,
  onChange,
  completedLabel,
  disabled,
  className,
}: BillStatusSelectProps) {
  return (
    <select
      aria-label="Bill status"
      value={pending ? "PENDING" : "COMPLETE"}
      onChange={(e) => onChange(e.target.value === "PENDING")}
      disabled={disabled}
      className={className}
    >
      <option value="PENDING">Pending</option>
      <option value="COMPLETE">{completedLabel}</option>
    </select>
  );
}
