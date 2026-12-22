export function LedBoard({ value }: { value: string }) {
  return <span className="led-board"><span key={value}>{value}</span></span>;
}
