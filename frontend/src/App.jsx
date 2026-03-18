import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Send, Upload, Database, Sparkles, ChevronDown,
  BarChart3, TrendingUp, PieChart as PieIcon, Table2,
  Zap, AlertCircle, Loader2, Terminal, X, MessageSquare
} from "lucide-react";
import ChartRenderer from "./components/ChartRenderer";
import { sendQuery, getSchema, uploadCSV, listTables } from "./utils/api";

/* ─────────── Insight generator (client-side) ─────────── */
function generateInsights(data, yAxis) {
  if (!data?.length || !yAxis?.length) return [];
  const insights = [];
  const metric = yAxis[0];
  const values = data.map(d => d[metric]).filter(v => typeof v === "number");
  if (!values.length) return [];

  const total = values.reduce((a, b) => a + b, 0);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const maxItem = data.find(d => d[metric] === max);
  const minItem = data.find(d => d[metric] === min);

  if (maxItem) insights.push({ label: "Highest", value: `${maxItem.name || maxItem[Object.keys(maxItem)[0]]} — ${max.toLocaleString()}`, type: "up" });
  if (minItem) insights.push({ label: "Lowest", value: `${minItem.name || minItem[Object.keys(minItem)[0]]} — ${min.toLocaleString()}`, type: "down" });
  insights.push({ label: "Total", value: total.toLocaleString(), type: "sum" });
  if (values.length > 1) {
    insights.push({ label: "Average", value: Math.round(total / values.length).toLocaleString(), type: "avg" });
  }
  if (values.length >= 2) {
    const growth = ((values[values.length - 1] - values[0]) / values[0] * 100).toFixed(1);
    insights.push({ label: "Change", value: `${growth > 0 ? "+" : ""}${growth}%`, type: growth > 0 ? "up" : "down" });
  }
  return insights;
}

/* ─────────── Main App ─────────── */
export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [schema, setSchema] = useState(null);
  const [activeTable, setActiveTable] = useState("sales");
  const [tables, setTables] = useState(["sales"]);
  const [showSchema, setShowSchema] = useState(false);
  const [error, setError] = useState(null);

  const chatEndRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Load schema on mount / table change
  useEffect(() => {
    loadSchema();
    loadTables();
  }, [activeTable]);

  async function loadSchema() {
    try {
      const s = await getSchema(activeTable);
      setSchema(s);
    } catch (e) {
      console.warn("Schema load failed:", e);
    }
  }

  async function loadTables() {
    try {
      const t = await listTables();
      setTables(t.tables || ["sales"]);
    } catch (e) {
      console.warn("Tables load failed:", e);
    }
  }

  /* ── Handle query ── */
  const handleSubmit = useCallback(async (queryText) => {
    const q = (queryText || input).trim();
    if (!q || loading) return;
    setInput("");
    setError(null);

    // Add user message
    setMessages(prev => [...prev, { role: "user", content: q }]);
    setLoading(true);

    try {
      const result = await sendQuery(q, activeTable, true);

      if (result.error) {
        setMessages(prev => [...prev, {
          role: "assistant",
          type: "error",
          content: result.error,
          explanation: result.explanation,
          sql: result.sql,
        }]);
      } else {
        const insights = generateInsights(result.data, result.y_axis);
        setMessages(prev => [...prev, {
          role: "assistant",
          type: "chart",
          chartType: result.chart_type,
          title: result.title,
          data: result.data,
          xAxis: result.x_axis,
          yAxis: result.y_axis,
          explanation: result.explanation,
          sql: result.sql,
          columns: result.columns,
          insights,
        }]);
      }
    } catch (e) {
      const detail = e.response?.data?.detail || e.message || "Request failed";
      setMessages(prev => [...prev, {
        role: "assistant",
        type: "error",
        content: `Connection error: ${detail}. Is the backend running on port 8000?`,
      }]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }, [input, loading, activeTable]);

  /* ── Handle file upload ── */
  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const tableName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_]/g, "_");
    setLoading(true);

    try {
      const result = await uploadCSV(file, tableName);
      setActiveTable(result.table);
      await loadTables();
      setMessages(prev => [...prev, {
        role: "system",
        content: `Loaded "${file.name}" → table "${result.table}" — ${result.row_count} rows, ${result.columns.length} columns (${result.columns.join(", ")}). You can now query this data.`,
      }]);
    } catch (e) {
      const detail = e.response?.data?.detail || e.message;
      setMessages(prev => [...prev, {
        role: "system",
        type: "error",
        content: `Upload failed: ${detail}`,
      }]);
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  }

  /* ── Suggestions ── */
  const suggestions = [
    { text: "Show me a dashboard overview", icon: <BarChart3 size={14} /> },
    { text: "Top 3 brands by revenue in a bar chart", icon: <TrendingUp size={14} /> },
    { text: "Monthly revenue trend as a line chart", icon: <TrendingUp size={14} /> },
    { text: "Revenue by region as a pie chart", icon: <PieIcon size={14} /> },
    { text: "Revenue and units by month area chart", icon: <BarChart3 size={14} /> },
    { text: "Show all data as a table", icon: <Table2 size={14} /> },
  ];

  const followUps = [
    "Now filter to North region only",
    "Show this as a bar chart instead",
    "Break it down by brand",
    "What about Q2 only?",
    "Compare revenue vs cost",
  ];

  /* ── Render ── */
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>

      {/* ═══ HEADER ═══ */}
      <header style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "12px 20px", borderBottom: "1px solid var(--border-dim)",
        background: "rgba(6,6,14,0.95)", backdropFilter: "blur(16px)",
        position: "sticky", top: 0, zIndex: 50,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 34, height: 34, borderRadius: 9,
            background: "var(--gradient-brand)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Zap size={18} color="#fff" />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.02em" }}>InsightQL</div>
            <div style={{ fontSize: 10, color: "var(--text-muted)", letterSpacing: "0.04em" }}>
              CONVERSATIONAL BI · GEMINI-POWERED
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Table selector */}
          <div style={{
            display: "flex", alignItems: "center", gap: 6,
            background: "rgba(99,102,241,0.06)", border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-sm)", padding: "5px 12px", fontSize: 12,
          }}>
            <Database size={13} color="var(--accent-indigo)" />
            <select
              value={activeTable}
              onChange={e => setActiveTable(e.target.value)}
              style={{
                background: "transparent", border: "none", color: "var(--text-secondary)",
                fontSize: 12, fontFamily: "var(--font-mono)", cursor: "pointer", outline: "none",
              }}
            >
              {tables.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          {/* Schema toggle */}
          <button
            onClick={() => setShowSchema(!showSchema)}
            style={{
              background: showSchema ? "rgba(99,102,241,0.15)" : "transparent",
              border: `1px solid ${showSchema ? "var(--border-accent)" : "var(--border-subtle)"}`,
              borderRadius: "var(--radius-sm)", padding: "5px 10px",
              color: "var(--text-secondary)", cursor: "pointer", fontSize: 12,
              display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit",
              transition: "all 0.2s",
            }}
          >
            <Terminal size={13} />
            Schema
          </button>

          {/* Upload */}
          <button
            onClick={() => fileInputRef.current?.click()}
            style={{
              background: "transparent",
              border: "1px dashed var(--border-accent)",
              borderRadius: "var(--radius-sm)", padding: "5px 12px",
              color: "var(--accent-indigo)", cursor: "pointer", fontSize: 12,
              display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit",
              transition: "all 0.2s",
            }}
          >
            <Upload size={13} />
            Upload CSV
          </button>
          <input ref={fileInputRef} type="file" accept=".csv,.tsv"
            onChange={handleUpload} style={{ display: "none" }} />
        </div>
      </header>

      {/* ═══ SCHEMA PANEL ═══ */}
      {showSchema && schema && (
        <div style={{
          background: "var(--bg-secondary)", borderBottom: "1px solid var(--border-dim)",
          padding: "14px 20px", animation: "slideDown 0.2s ease-out",
        }}>
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            marginBottom: 10,
          }}>
            <span style={{
              fontSize: 11, fontWeight: 600, color: "var(--text-accent)",
              textTransform: "uppercase", letterSpacing: "0.06em",
            }}>
              Table: {schema.table} · {schema.row_count} rows
            </span>
            <button onClick={() => setShowSchema(false)} style={{
              background: "none", border: "none", color: "var(--text-muted)",
              cursor: "pointer", padding: 2,
            }}>
              <X size={14} />
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {schema.columns?.map(col => (
              <div key={col.name} style={{
                fontSize: 11, padding: "4px 10px", borderRadius: 6,
                fontFamily: "var(--font-mono)",
                background: col.type === "TEXT" ? "rgba(245,158,11,0.08)" : "rgba(16,185,129,0.08)",
                color: col.type === "TEXT" ? "#fbbf24" : "#6ee7b7",
                border: `1px solid ${col.type === "TEXT" ? "rgba(245,158,11,0.15)" : "rgba(16,185,129,0.15)"}`,
              }}>
                {col.name}
                <span style={{ opacity: 0.5, marginLeft: 4, fontSize: 10 }}>
                  {col.type === "TEXT" ? `(${col.distinct_values?.length || 0} vals)` : `${col.min}–${col.max}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ═══ CHAT AREA ═══ */}
      <div style={{
        flex: 1, overflowY: "auto", padding: "20px 16px 130px",
      }}>
        <div style={{ maxWidth: 880, margin: "0 auto" }}>

          {/* Welcome screen */}
          {messages.length === 0 && (
            <div className="fade-up" style={{ textAlign: "center", paddingTop: 50 }}>
              <div style={{
                width: 64, height: 64, borderRadius: 16, margin: "0 auto 20px",
                background: "var(--gradient-brand)", display: "flex",
                alignItems: "center", justifyContent: "center",
                boxShadow: "0 8px 32px rgba(99,102,241,0.2)",
              }}>
                <Sparkles size={30} color="#fff" />
              </div>
              <h1 style={{
                fontSize: 30, fontWeight: 800, letterSpacing: "-0.04em",
                marginBottom: 8,
                background: "linear-gradient(135deg, #e8eaf6, #6366f1)",
                WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
              }}>
                Ask anything about your data
              </h1>
              <p style={{
                color: "var(--text-secondary)", fontSize: 14, maxWidth: 480,
                margin: "0 auto 36px", lineHeight: 1.6,
              }}>
                Type natural language queries to generate interactive charts and insights.
                Powered by Google Gemini AI with a fallback rule-based engine.
              </p>

              <div style={{
                display: "flex", flexWrap: "wrap", gap: 8,
                justifyContent: "center", maxWidth: 680, margin: "0 auto",
              }}>
                {suggestions.map((s, i) => (
                  <button key={i} onClick={() => handleSubmit(s.text)} style={{
                    display: "flex", alignItems: "center", gap: 6,
                    background: "rgba(99,102,241,0.06)",
                    border: "1px solid rgba(99,102,241,0.15)",
                    color: "var(--text-accent)", padding: "8px 16px",
                    borderRadius: "var(--radius-xl)", cursor: "pointer",
                    fontSize: 13, fontFamily: "inherit", transition: "all 0.2s",
                  }}
                    onMouseOver={e => { e.currentTarget.style.background = "rgba(99,102,241,0.14)"; e.currentTarget.style.borderColor = "rgba(99,102,241,0.3)"; }}
                    onMouseOut={e => { e.currentTarget.style.background = "rgba(99,102,241,0.06)"; e.currentTarget.style.borderColor = "rgba(99,102,241,0.15)"; }}
                  >
                    {s.icon}
                    {s.text}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg, idx) => (
            <div key={idx} className="fade-up" style={{ marginBottom: 20 }}>

              {/* User message */}
              {msg.role === "user" && (
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <div style={{
                    background: "linear-gradient(135deg, rgba(99,102,241,0.15), rgba(139,92,246,0.15))",
                    border: "1px solid rgba(99,102,241,0.2)",
                    padding: "11px 18px", borderRadius: "16px 16px 4px 16px",
                    maxWidth: "70%", fontSize: 14, color: "#c7d2fe",
                  }}>
                    {msg.content}
                  </div>
                </div>
              )}

              {/* System message */}
              {msg.role === "system" && (
                <div style={{
                  background: msg.type === "error" ? "rgba(244,63,94,0.06)" : "rgba(16,185,129,0.06)",
                  border: `1px solid ${msg.type === "error" ? "rgba(244,63,94,0.15)" : "rgba(16,185,129,0.15)"}`,
                  padding: "12px 18px", borderRadius: "var(--radius-md)",
                  fontSize: 13, color: msg.type === "error" ? "#fda4af" : "#6ee7b7",
                }}>
                  {msg.type === "error" ? <AlertCircle size={14} style={{ marginRight: 6, verticalAlign: -2 }} /> : "✓ "}
                  {msg.content}
                </div>
              )}

              {/* Error response */}
              {msg.role === "assistant" && msg.type === "error" && (
                <div style={{
                  background: "rgba(244,63,94,0.06)",
                  border: "1px solid rgba(244,63,94,0.12)",
                  padding: "14px 18px", borderRadius: "var(--radius-md)",
                  fontSize: 13,
                }}>
                  <div style={{ color: "#fda4af", display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <AlertCircle size={14} />
                    {msg.content}
                  </div>
                  {msg.explanation && (
                    <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 4 }}>
                      {msg.explanation}
                    </div>
                  )}
                  {msg.sql && (
                    <div style={{
                      marginTop: 8, padding: "8px 12px", background: "rgba(0,0,0,0.2)",
                      borderRadius: 6, fontFamily: "var(--font-mono)", fontSize: 11,
                      color: "#8890b5", overflowX: "auto",
                    }}>
                      {msg.sql}
                    </div>
                  )}
                </div>
              )}

              {/* Chart response */}
              {msg.role === "assistant" && msg.type === "chart" && (
                <div style={{
                  background: "var(--bg-card)", border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-lg)", padding: 24,
                  boxShadow: "var(--shadow-card)", animation: "glow-pulse 3s ease infinite",
                }}>
                  {/* Header */}
                  <div style={{
                    display: "flex", justifyContent: "space-between",
                    alignItems: "flex-start", marginBottom: 18,
                  }}>
                    <div>
                      <h3 style={{ fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em", marginBottom: 4 }}>
                        {msg.title}
                      </h3>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        {msg.explanation}
                      </div>
                    </div>
                    <div style={{
                      fontSize: 10, padding: "3px 10px", borderRadius: 6,
                      background: "rgba(99,102,241,0.08)", color: "#818cf8",
                      border: "1px solid rgba(99,102,241,0.15)",
                      fontFamily: "var(--font-mono)", fontWeight: 500,
                      textTransform: "uppercase", letterSpacing: "0.05em",
                    }}>
                      {msg.chartType}
                    </div>
                  </div>

                  {/* Chart */}
                  <ChartRenderer
                    chartType={msg.chartType}
                    data={msg.data}
                    xAxis={msg.xAxis}
                    yAxis={msg.yAxis}
                  />

                  {/* Insights */}
                  {msg.insights?.length > 0 && (
                    <div style={{
                      marginTop: 16, paddingTop: 14,
                      borderTop: "1px solid var(--border-dim)",
                      display: "flex", flexWrap: "wrap", gap: 6,
                    }}>
                      {msg.insights.map((ins, j) => (
                        <span key={j} style={{
                          display: "inline-flex", alignItems: "center", gap: 5,
                          fontSize: 11, padding: "4px 12px", borderRadius: 10,
                          background: ins.type === "up" ? "rgba(16,185,129,0.08)" :
                            ins.type === "down" ? "rgba(244,63,94,0.08)" : "rgba(99,102,241,0.08)",
                          color: ins.type === "up" ? "#6ee7b7" :
                            ins.type === "down" ? "#fda4af" : "#a5b4fc",
                          border: `1px solid ${ins.type === "up" ? "rgba(16,185,129,0.15)" :
                            ins.type === "down" ? "rgba(244,63,94,0.15)" : "rgba(99,102,241,0.15)"}`,
                        }}>
                          <strong>{ins.label}:</strong> {ins.value}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Generated SQL */}
                  {msg.sql && (
                    <details style={{ marginTop: 14 }}>
                      <summary style={{
                        fontSize: 11, color: "var(--text-muted)", cursor: "pointer",
                        userSelect: "none",
                      }}>
                        View generated SQL
                      </summary>
                      <div style={{
                        marginTop: 6, padding: "10px 14px", borderRadius: 8,
                        background: "rgba(0,0,0,0.25)", fontFamily: "var(--font-mono)",
                        fontSize: 11, color: "#8890b5", lineHeight: 1.6, overflowX: "auto",
                        border: "1px solid rgba(99,102,241,0.06)",
                      }}>
                        {msg.sql}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Loading indicator */}
          {loading && (
            <div className="fade-up" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0" }}>
              <Loader2 size={16} color="var(--accent-indigo)" style={{ animation: "spin 1s linear infinite" }} />
              <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>Analyzing your query...</span>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>
      </div>

      {/* ═══ INPUT BAR ═══ */}
      <div style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        padding: "10px 16px 18px",
        background: "linear-gradient(to top, var(--bg-primary) 50%, transparent)",
      }}>
        <div style={{ maxWidth: 880, margin: "0 auto" }}>

          {/* Follow-up suggestions */}
          {messages.length > 0 && messages[messages.length - 1]?.role === "assistant" && (
            <div style={{
              display: "flex", gap: 6, marginBottom: 8, overflowX: "auto",
              paddingBottom: 2,
            }}>
              {followUps.map((s, i) => (
                <button key={i} onClick={() => handleSubmit(s)} style={{
                  background: "rgba(99,102,241,0.05)", border: "1px solid rgba(99,102,241,0.12)",
                  color: "var(--text-accent)", padding: "5px 12px",
                  borderRadius: "var(--radius-xl)", cursor: "pointer",
                  fontSize: 11, fontFamily: "inherit", whiteSpace: "nowrap",
                  transition: "all 0.2s",
                }}
                  onMouseOver={e => e.currentTarget.style.background = "rgba(99,102,241,0.12)"}
                  onMouseOut={e => e.currentTarget.style.background = "rgba(99,102,241,0.05)"}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <div style={{
            display: "flex", alignItems: "center", gap: 4,
            background: "var(--bg-input)", border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-lg)", padding: 4,
            transition: "border-color 0.2s, box-shadow 0.2s",
          }}
            onFocus={e => { e.currentTarget.style.borderColor = "var(--border-accent)"; e.currentTarget.style.boxShadow = "var(--shadow-glow)"; }}
            onBlur={e => { e.currentTarget.style.borderColor = "var(--border-subtle)"; e.currentTarget.style.boxShadow = "none"; }}
          >
            <MessageSquare size={16} color="var(--text-muted)" style={{ marginLeft: 12, flexShrink: 0 }} />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(); } }}
              placeholder="Ask about your data... e.g. 'Top 3 brands by revenue in a bar chart'"
              style={{
                flex: 1, background: "transparent", border: "none", outline: "none",
                color: "var(--text-primary)", fontSize: 14, padding: "10px 8px",
                fontFamily: "inherit",
              }}
            />
            <button
              onClick={() => handleSubmit()}
              disabled={!input.trim() || loading}
              style={{
                background: input.trim() && !loading ? "var(--gradient-brand)" : "rgba(99,102,241,0.15)",
                border: "none", color: "#fff", width: 38, height: 38,
                borderRadius: "var(--radius-md)", cursor: input.trim() && !loading ? "pointer" : "not-allowed",
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "all 0.2s", flexShrink: 0,
                opacity: input.trim() && !loading ? 1 : 0.4,
              }}
            >
              <Send size={16} />
            </button>
          </div>

          <div style={{
            textAlign: "center", fontSize: 10, color: "var(--text-muted)",
            marginTop: 6, letterSpacing: "0.02em",
          }}>
            Supports line · bar · pie · area · radar · scatter · table charts &nbsp;|&nbsp; Upload your own CSV &nbsp;|&nbsp; Powered by Gemini + SQLite
          </div>
        </div>
      </div>
    </div>
  );
}
