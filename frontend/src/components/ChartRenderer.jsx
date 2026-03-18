import React from "react";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, RadarChart, Radar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ScatterChart, Scatter,
} from "recharts";

const COLORS = [
  "#6366f1", "#f59e0b", "#10b981", "#f43f5e",
  "#8b5cf6", "#06b6d4", "#ec4899", "#f97316",
];

const AREA_GRADIENTS = [
  { id: "aGrad0", c1: "#6366f1", c2: "#818cf8" },
  { id: "aGrad1", c1: "#f59e0b", c2: "#fbbf24" },
  { id: "aGrad2", c1: "#10b981", c2: "#34d399" },
  { id: "aGrad3", c1: "#f43f5e", c2: "#fb7185" },
];

const axisStyle = { fontSize: 11, fill: "#8890b5", fontFamily: "Outfit" };
const fmtVal = (v) => (typeof v === "number" && v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : v);

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: "rgba(10,10,20,0.94)", border: "1px solid rgba(99,102,241,0.25)",
      borderRadius: 10, padding: "10px 14px", backdropFilter: "blur(16px)",
      boxShadow: "0 8px 40px rgba(0,0,0,0.5)",
    }}>
      <p style={{ color: "#a5b4fc", fontWeight: 600, fontSize: 12, marginBottom: 4 }}>{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color || "#e8eaf6", fontSize: 12, margin: "2px 0" }}>
          <span style={{ opacity: 0.7 }}>{p.name}:</span>{" "}
          <strong>{typeof p.value === "number" ? p.value.toLocaleString() : p.value}</strong>
        </p>
      ))}
    </div>
  );
}

export default function ChartRenderer({ chartType, data, xAxis, yAxis, height = 340 }) {
  if (!data?.length) {
    return (
      <div style={{
        height, display: "flex", alignItems: "center", justifyContent: "center",
        color: "#5a6080", fontSize: 14,
      }}>
        No data available for this query.
      </div>
    );
  }

  const metrics = yAxis?.length ? yAxis : Object.keys(data[0]).filter(k => k !== (xAxis || "name") && typeof data[0][k] === "number");
  const xKey = xAxis || "name" || Object.keys(data[0])[0];

  switch (chartType) {
    case "line":
      return (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={data} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,102,241,0.06)" />
            <XAxis dataKey={xKey} tick={axisStyle} axisLine={{ stroke: "rgba(99,102,241,0.1)" }} />
            <YAxis tick={axisStyle} tickFormatter={fmtVal} axisLine={{ stroke: "rgba(99,102,241,0.1)" }} />
            <Tooltip content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "Outfit", paddingTop: 8 }} />
            {metrics.map((m, i) => (
              <Line key={m} type="monotone" dataKey={m} stroke={COLORS[i % COLORS.length]}
                strokeWidth={2.5} dot={{ r: 3.5, fill: COLORS[i % COLORS.length], strokeWidth: 0 }}
                activeDot={{ r: 6, stroke: "#fff", strokeWidth: 2 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      );

    case "bar":
      return (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={data} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,102,241,0.06)" />
            <XAxis dataKey={xKey} tick={axisStyle} axisLine={{ stroke: "rgba(99,102,241,0.1)" }} />
            <YAxis tick={axisStyle} tickFormatter={fmtVal} axisLine={{ stroke: "rgba(99,102,241,0.1)" }} />
            <Tooltip content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "Outfit", paddingTop: 8 }} />
            {metrics.map((m, i) => (
              <Bar key={m} dataKey={m} fill={COLORS[i % COLORS.length]}
                radius={[6, 6, 0, 0]} fillOpacity={0.85} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      );

    case "pie": {
      const metric = metrics[0];
      return (
        <ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie data={data} dataKey={metric} nameKey={xKey} cx="50%" cy="50%"
              outerRadius={Math.min(height * 0.38, 120)} innerRadius={Math.min(height * 0.2, 55)}
              paddingAngle={3} strokeWidth={0}
              label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              labelLine={{ stroke: "#5a6080", strokeWidth: 1 }}>
              {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "Outfit" }} />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    case "area":
      return (
        <ResponsiveContainer width="100%" height={height}>
          <AreaChart data={data} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <defs>
              {AREA_GRADIENTS.map((g) => (
                <linearGradient key={g.id} id={g.id} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={g.c1} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={g.c2} stopOpacity={0.03} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,102,241,0.06)" />
            <XAxis dataKey={xKey} tick={axisStyle} axisLine={{ stroke: "rgba(99,102,241,0.1)" }} />
            <YAxis tick={axisStyle} tickFormatter={fmtVal} axisLine={{ stroke: "rgba(99,102,241,0.1)" }} />
            <Tooltip content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "Outfit", paddingTop: 8 }} />
            {metrics.map((m, i) => (
              <Area key={m} type="monotone" dataKey={m}
                stroke={COLORS[i % COLORS.length]} strokeWidth={2}
                fill={`url(#${AREA_GRADIENTS[i % AREA_GRADIENTS.length].id})`} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      );

    case "radar":
      return (
        <ResponsiveContainer width="100%" height={height}>
          <RadarChart data={data} cx="50%" cy="50%" outerRadius={Math.min(height * 0.35, 110)}>
            <PolarGrid stroke="rgba(99,102,241,0.12)" />
            <PolarAngleAxis dataKey={xKey} tick={axisStyle} />
            <PolarRadiusAxis tick={{ ...axisStyle, fontSize: 10 }} />
            <Tooltip content={<ChartTooltip />} />
            {metrics.map((m, i) => (
              <Radar key={m} name={m} dataKey={m}
                stroke={COLORS[i % COLORS.length]} fill={COLORS[i % COLORS.length]}
                fillOpacity={0.15} strokeWidth={2} />
            ))}
            <Legend wrapperStyle={{ fontSize: 12, fontFamily: "Outfit" }} />
          </RadarChart>
        </ResponsiveContainer>
      );

    case "scatter": {
      const xMetric = metrics[0];
      const yMetric = metrics.length > 1 ? metrics[1] : metrics[0];
      return (
        <ResponsiveContainer width="100%" height={height}>
          <ScatterChart margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,102,241,0.06)" />
            <XAxis dataKey={xMetric} name={xMetric} tick={axisStyle} tickFormatter={fmtVal} />
            <YAxis dataKey={yMetric} name={yMetric} tick={axisStyle} tickFormatter={fmtVal} />
            <Tooltip content={<ChartTooltip />} cursor={{ strokeDasharray: "3 3" }} />
            <Scatter name="Data" data={data} fill={COLORS[0]}>
              {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      );
    }

    case "table":
      return (
        <div style={{ overflowX: "auto", maxHeight: height }}>
          <table style={{
            width: "100%", borderCollapse: "collapse", fontSize: 13,
            fontFamily: "var(--font-display)",
          }}>
            <thead>
              <tr>
                {Object.keys(data[0]).map(col => (
                  <th key={col} style={{
                    padding: "10px 14px", textAlign: "left", borderBottom: "1px solid rgba(99,102,241,0.15)",
                    color: "#a5b4fc", fontWeight: 600, fontSize: 11, textTransform: "uppercase",
                    letterSpacing: "0.05em", position: "sticky", top: 0,
                    background: "var(--bg-secondary)",
                  }}>
                    {col.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row, ri) => (
                <tr key={ri} style={{ borderBottom: "1px solid rgba(99,102,241,0.05)" }}>
                  {Object.values(row).map((val, ci) => (
                    <td key={ci} style={{
                      padding: "8px 14px", color: "#c7cee8",
                      fontFamily: typeof val === "number" ? "var(--font-mono)" : "inherit",
                      fontSize: typeof val === "number" ? 12 : 13,
                    }}>
                      {typeof val === "number" ? val.toLocaleString() : val}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    default:
      return (
        <div style={{ color: "#5a6080", textAlign: "center", padding: 40 }}>
          Unsupported chart type: {chartType}
        </div>
      );
  }
}
