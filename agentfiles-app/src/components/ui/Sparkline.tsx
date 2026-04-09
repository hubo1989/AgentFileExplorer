interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
}

export function Sparkline(props: SparklineProps) {
  const width = () => props.width ?? 48;
  const height = () => props.height ?? 16;

  const points = () => {
    const d = props.data;
    if (d.length === 0) return "";
    const max = Math.max(...d, 1);
    return d
      .map((value, index) => {
        const x = (index / (d.length - 1 || 1)) * width();
        const y = height() - (value / max) * height();
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <svg
      viewBox={`0 0 ${width()} ${height()}`}
      width={width()}
      height={height()}
      class="as-sparkline"
    >
      <polyline
        points={points()}
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}
