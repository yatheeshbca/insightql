"""
InsightQL Backend — FastAPI + SQLite + Google Gemini API
Converts natural language queries into SQL, executes them, and returns
chart-ready data with metadata for the frontend.
"""

import os
import json
import csv
import sqlite3
import re
import chardet
from typing import Optional
from pathlib import Path

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

# ──────────────────────────────────────────────
# Resolve all paths relative to THIS file, not CWD
# ──────────────────────────────────────────────
BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
DB_DIR = BASE_DIR / "data"
DB_PATH = Path(os.getenv("DB_PATH", str(DB_DIR / "insightql.db")))
DEFAULT_CSV = Path(os.getenv("DEFAULT_CSV", str(BASE_DIR.parent / "data" / "sales_data.csv")))

# Ensure the data directory exists so SQLite can create the file
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

# ──────────────────────────────────────────────
# Gemini — use the NEW google-genai SDK
# ──────────────────────────────────────────────
gemini_client = None
if GEMINI_API_KEY:
    try:
        from google import genai
        gemini_client = genai.Client(api_key=GEMINI_API_KEY)
        print("✓ Gemini client initialized (google-genai SDK)")
    except ImportError:
        try:
            import google.generativeai as genai_legacy
            genai_legacy.configure(api_key=GEMINI_API_KEY)
            gemini_client = "legacy"
            print("⚠ Using deprecated google-generativeai. Run: pip install google-genai")
        except ImportError:
            print("✗ No Gemini SDK found. Install with: pip install google-genai")
else:
    print("ℹ No GEMINI_API_KEY set — using built-in NLP engine (no LLM)")

app = FastAPI(title="InsightQL API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ──────────────────────────────────────────────
# Database helpers
# ──────────────────────────────────────────────

def get_db():
    """Connect to the SQLite database, creating the file if needed."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def read_csv_with_encoding(csv_path: str) -> list[dict]:
    """Read a CSV file, auto-detecting encoding if UTF-8 fails."""
    path = Path(csv_path)
    raw_bytes = path.read_bytes()

    # Detect encoding with chardet
    encodings_to_try = []
    try:
        detected = chardet.detect(raw_bytes)
        if detected and detected.get("encoding"):
            encodings_to_try.append(detected["encoding"])
    except Exception:
        pass

    # Add common fallbacks
    encodings_to_try.extend(["utf-8-sig", "utf-8", "latin-1", "cp1252", "iso-8859-1"])

    last_error = None
    for enc in encodings_to_try:
        try:
            text = raw_bytes.decode(enc)
            reader = csv.DictReader(text.splitlines())
            rows = list(reader)
            if rows:
                print(f"  CSV decoded with encoding: {enc}")
                return rows
        except (UnicodeDecodeError, UnicodeError) as e:
            last_error = e
            continue

    raise ValueError(
        f"Could not decode CSV file with any supported encoding. Last error: {last_error}"
    )


def init_db_from_csv(csv_path: str, table_name: str = "sales"):
    """Load a CSV file into SQLite, replacing the existing table."""
    conn = get_db()
    cursor = conn.cursor()

    rows = read_csv_with_encoding(csv_path)

    if not rows:
        raise ValueError("CSV file is empty or has no data rows")

    columns = list(rows[0].keys())

    # Infer types from sample values
    col_types = {}
    for col in columns:
        sample_vals = [r[col] for r in rows[:50] if r.get(col) and r[col].strip()]
        is_numeric = True
        is_float = False
        for v in sample_vals:
            try:
                float(v)
                if "." in v:
                    is_float = True
            except ValueError:
                is_numeric = False
                break
        if not sample_vals:
            col_types[col] = "TEXT"
        elif is_numeric and is_float:
            col_types[col] = "REAL"
        elif is_numeric:
            col_types[col] = "INTEGER"
        else:
            col_types[col] = "TEXT"

    # Sanitize names
    safe_name = re.sub(r"[^a-zA-Z0-9_]", "_", table_name)
    safe_cols = [re.sub(r"[^a-zA-Z0-9_]", "_", c) for c in columns]

    # Create table
    col_defs = ", ".join(f'"{sc}" {col_types[columns[i]]}' for i, sc in enumerate(safe_cols))
    cursor.execute(f'DROP TABLE IF EXISTS "{safe_name}"')
    cursor.execute(f'CREATE TABLE "{safe_name}" ({col_defs})')

    # Insert rows
    placeholders = ", ".join(["?"] * len(columns))
    col_list = ", ".join(f'"{c}"' for c in safe_cols)
    insert_sql = f'INSERT INTO "{safe_name}" ({col_list}) VALUES ({placeholders})'

    for row in rows:
        vals = []
        for i, col in enumerate(columns):
            v = (row.get(col) or "").strip()
            ctype = col_types[col]
            if ctype == "INTEGER":
                try:
                    vals.append(int(v) if v else None)
                except ValueError:
                    vals.append(None)
            elif ctype == "REAL":
                try:
                    vals.append(float(v) if v else None)
                except ValueError:
                    vals.append(None)
            else:
                vals.append(v if v else None)
        cursor.execute(insert_sql, vals)

    conn.commit()
    conn.close()
    return {
        "table": safe_name,
        "columns": safe_cols,
        "types": {safe_cols[i]: col_types[columns[i]] for i in range(len(columns))},
        "row_count": len(rows),
    }


def get_schema_description(table_name: str = "sales") -> str:
    """Build a human-readable schema description for the LLM prompt."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(f'PRAGMA table_info("{table_name}")')
    cols = cursor.fetchall()

    schema_lines = [f'Table: "{table_name}"', "Columns:"]
    for col in cols:
        name, dtype = col["name"], col["type"]
        line = f'  - "{name}" ({dtype})'
        if dtype == "TEXT":
            cursor.execute(
                f'SELECT DISTINCT "{name}" FROM "{table_name}" LIMIT 15'
            )
            vals = [r[0] for r in cursor.fetchall() if r[0]]
            if vals:
                line += f' — distinct values: {", ".join(str(v) for v in vals)}'
        elif dtype in ("INTEGER", "REAL"):
            cursor.execute(
                f'SELECT MIN("{name}"), MAX("{name}"), AVG("{name}") FROM "{table_name}"'
            )
            row = cursor.fetchone()
            if row:
                line += f" — range: {row[0]} to {row[1]}, avg: {round(row[2], 2) if row[2] else 'N/A'}"
        schema_lines.append(line)

    cursor.execute(f'SELECT COUNT(*) FROM "{table_name}"')
    count = cursor.fetchone()[0]
    schema_lines.append(f"Total rows: {count}")

    conn.close()
    return "\n".join(schema_lines)


# ──────────────────────────────────────────────
# Gemini LLM integration
# ──────────────────────────────────────────────

SYSTEM_PROMPT = """You are InsightQL, an expert data analyst AI. Your job is to convert
natural language questions about data into actionable SQL queries and chart recommendations.

You will be given:
1. A database schema description
2. A user's natural language query

You must respond with ONLY a valid JSON object (no markdown, no backticks) with these fields:
{
  "sql": "SELECT ... FROM ... (valid SQLite query)",
  "chart_type": "bar|line|pie|area|scatter|radar|table|dashboard",
  "title": "A concise dashboard title for this visualization",
  "x_axis": "column name for X axis / category axis",
  "y_axis": ["column name(s) for Y axis / value axis"],
  "explanation": "1-2 sentence explanation of what this query shows",
  "insights_query": "An optional follow-up SQL to generate a key insight (or null)",
  "error": null
}

RULES:
- Generate ONLY SELECT queries. Never INSERT, UPDATE, DELETE, DROP, or ALTER.
- Always use double quotes around column and table names.
- If the user asks for "top N", use ORDER BY ... DESC LIMIT N.
- For time-series data (months, quarters), order chronologically.
- Choose chart_type intelligently:
  * "line" for trends over time
  * "bar" for comparisons across categories
  * "pie" for parts-of-a-whole (use only when ≤ 7 categories)
  * "area" for cumulative / stacked time trends
  * "scatter" for correlations between two numeric columns
  * "radar" for multi-dimensional comparisons
  * "table" when raw data is requested
  * "dashboard" when the user asks for an overview (generate 1 primary query)
- If the query is ambiguous, make a reasonable assumption and explain it.
- If the query CANNOT be answered from the available data, set "error" to a helpful message
  explaining what data is missing, and set "sql" to null.
- Never fabricate data. Only query what exists in the schema.
- For aggregations, default to SUM unless the user specifies AVG, COUNT, MIN, MAX.
- Always alias aggregated columns clearly (e.g., AS total_revenue).
"""


def ask_gemini(user_query: str, schema: str) -> dict:
    """Send a query to Gemini and parse the structured JSON response."""
    if not GEMINI_API_KEY or not gemini_client:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY not configured. Add it to your .env file.",
        )

    prompt = f"""{SYSTEM_PROMPT}

DATABASE SCHEMA:
{schema}

USER QUERY: "{user_query}"

Respond with ONLY valid JSON. No markdown fences, no explanation outside the JSON."""

    try:
        if gemini_client == "legacy":
            import google.generativeai as genai_legacy
            model = genai_legacy.GenerativeModel("gemini-2.5-flash")
            response = model.generate_content(prompt)
            text = response.text.strip()
        else:
            response = gemini_client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
            )
            text = response.text.strip()

        # Strip markdown fences if present
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
        return json.loads(text)

    except json.JSONDecodeError as e:
        return {
            "sql": None,
            "chart_type": "table",
            "title": "Parse Error",
            "x_axis": None,
            "y_axis": [],
            "explanation": f"Failed to parse LLM response: {str(e)}",
            "error": "The AI returned an invalid response. Please rephrase your query.",
        }
    except Exception as e:
        return {
            "sql": None,
            "chart_type": "table",
            "title": "Error",
            "x_axis": None,
            "y_axis": [],
            "explanation": str(e),
            "error": f"LLM request failed: {str(e)}",
        }


def execute_query(sql: str, table_name: str = "sales") -> list[dict]:
    """Safely execute a SELECT query and return results as list of dicts."""
    if not sql:
        return []

    normalized = sql.strip().upper()
    if not normalized.startswith("SELECT"):
        raise HTTPException(status_code=400, detail="Only SELECT queries are allowed.")

    forbidden = ["INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "CREATE", "EXEC", "TRUNCATE"]
    for word in forbidden:
        if re.search(rf"\b{word}\b", normalized):
            raise HTTPException(status_code=400, detail=f"Forbidden SQL operation: {word}")

    conn = get_db()
    try:
        cursor = conn.cursor()
        cursor.execute(sql)
        columns = [desc[0] for desc in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
        return rows
    except sqlite3.Error as e:
        raise HTTPException(status_code=400, detail=f"SQL execution error: {str(e)}")
    finally:
        conn.close()


# ──────────────────────────────────────────────
# Fallback NLP engine (no API key needed)
# ──────────────────────────────────────────────

def fallback_nlp(user_query: str, table_name: str = "sales") -> dict:
    """A rule-based NLP parser that works without any LLM API key."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(f'PRAGMA table_info("{table_name}")')
    cols_info = cursor.fetchall()

    if not cols_info:
        conn.close()
        return {
            "sql": None, "chart_type": "table", "title": "Error",
            "x_axis": None, "y_axis": [], "explanation": "",
            "error": f'Table "{table_name}" not found. Upload a CSV or check the table name.',
        }

    col_names = [c["name"] for c in cols_info]
    numeric_cols = [c["name"] for c in cols_info if c["type"] in ("INTEGER", "REAL")]
    text_cols = [c["name"] for c in cols_info if c["type"] == "TEXT"]

    q = user_query.lower().strip()

    # Detect chart type
    chart_type = None
    if "line" in q and ("chart" in q or "graph" in q or "trend" in q):
        chart_type = "line"
    elif "bar" in q and ("chart" in q or "graph" in q):
        chart_type = "bar"
    elif "pie" in q and ("chart" in q or "graph" in q):
        chart_type = "pie"
    elif "area" in q:
        chart_type = "area"
    elif "radar" in q:
        chart_type = "radar"
    elif "scatter" in q:
        chart_type = "scatter"
    elif "table" in q:
        chart_type = "table"
    elif "dashboard" in q or "overview" in q or "summary" in q:
        chart_type = "dashboard"

    # Detect metrics
    metrics = [c for c in numeric_cols if c.lower() in q]
    if not metrics:
        metrics = ["revenue"] if "revenue" in numeric_cols else numeric_cols[:1] if numeric_cols else []

    if not metrics:
        return {
            "sql": None, "chart_type": "table", "title": "Error",
            "x_axis": None, "y_axis": [], "explanation": "",
            "error": "No numeric columns found in the data to visualize.",
        }

    # Detect group by
    group_by = None
    for col in text_cols:
        if f"by {col.lower()}" in q or f"per {col.lower()}" in q or f"each {col.lower()}" in q or f"across {col.lower()}" in q:
            group_by = col
            break
    if not group_by:
        for col in text_cols:
            if col.lower() in q:
                group_by = col
                break
    if not group_by:
        group_by = "month" if "month" in text_cols else text_cols[0] if text_cols else None

    # Detect aggregation
    agg = "SUM"
    if any(w in q for w in ["average", "avg", "mean"]):
        agg = "AVG"
    elif any(w in q for w in ["count", "how many", "number of"]):
        agg = "COUNT"
    elif any(w in q for w in ["minimum", "min"]):
        agg = "MIN"
    elif any(w in q for w in ["maximum", "max"]):
        agg = "MAX"

    # Detect top N / bottom N
    top_n = None
    sort_dir = "DESC"
    top_match = re.search(r"top\s*(\d+)", q)
    if top_match:
        top_n = int(top_match.group(1))
    bottom_match = re.search(r"bottom\s*(\d+)", q)
    if bottom_match:
        top_n = int(bottom_match.group(1))
        sort_dir = "ASC"

    if any(w in q for w in ["lowest", "bottom", "worst", "least"]):
        sort_dir = "ASC"

    # Detect filters
    filters = []
    for col in text_cols:
        cursor.execute(f'SELECT DISTINCT "{col}" FROM "{table_name}"')
        distinct_vals = [r[0] for r in cursor.fetchall() if r[0]]
        for val in distinct_vals:
            if val.lower() in q:
                filters.append((col, val))
    conn.close()

    # Smart chart type if not specified
    if not chart_type:
        if group_by and group_by.lower() in ("month", "quarter", "date", "year", "week"):
            chart_type = "line"
        elif top_n:
            chart_type = "bar"
        else:
            chart_type = "bar"

    # Build SQL
    if group_by:
        select_parts = [f'"{group_by}" AS name']
    else:
        select_parts = []

    for m in metrics:
        alias = f"{agg.lower()}_{m}"
        if agg == "COUNT":
            select_parts.append(f'COUNT("{m}") AS "{alias}"')
        else:
            select_parts.append(f'{agg}("{m}") AS "{alias}"')

    sql = f'SELECT {", ".join(select_parts)} FROM "{table_name}"'

    if filters:
        where_parts = [f'"{col}" = \'{val}\'' for col, val in filters]
        sql += f' WHERE {" AND ".join(where_parts)}'

    if group_by:
        sql += f' GROUP BY "{group_by}"'

    sort_col = f"{agg.lower()}_{metrics[0]}"
    if top_n or bottom_match:
        sql += f' ORDER BY "{sort_col}" {sort_dir}'
    elif group_by and group_by.lower() == "month":
        sql += f""" ORDER BY CASE "{group_by}"
            WHEN 'Jan' THEN 1 WHEN 'Feb' THEN 2 WHEN 'Mar' THEN 3
            WHEN 'Apr' THEN 4 WHEN 'May' THEN 5 WHEN 'Jun' THEN 6
            WHEN 'Jul' THEN 7 WHEN 'Aug' THEN 8 WHEN 'Sep' THEN 9
            WHEN 'Oct' THEN 10 WHEN 'Nov' THEN 11 WHEN 'Dec' THEN 12
            ELSE 13 END"""
    elif group_by and group_by.lower() == "quarter":
        sql += f' ORDER BY "{group_by}"'
    else:
        sql += f' ORDER BY "{sort_col}" DESC'

    if top_n:
        sql += f" LIMIT {top_n}"

    metric_label = " & ".join(metrics)
    agg_label = {"SUM": "Total", "AVG": "Average", "COUNT": "Count of", "MIN": "Minimum", "MAX": "Maximum"}[agg]
    title = f"{agg_label} {metric_label.replace('_', ' ').title()} by {group_by.replace('_', ' ').title() if group_by else 'Category'}"
    if top_n:
        title = f"Top {top_n} — {title}"
    if filters:
        title += f" ({', '.join(v for _, v in filters)})"

    y_axis = [f"{agg.lower()}_{m}" for m in metrics]

    return {
        "sql": sql,
        "chart_type": chart_type,
        "title": title,
        "x_axis": "name",
        "y_axis": y_axis,
        "explanation": f"Showing {agg.lower()} of {', '.join(metrics)} grouped by {group_by or 'all'}"
            + (f", filtered to {', '.join(v for _, v in filters)}" if filters else "")
            + (f", limited to top {top_n}" if top_n else ""),
        "error": None,
    }


# ──────────────────────────────────────────────
# API Routes
# ──────────────────────────────────────────────

class QueryRequest(BaseModel):
    query: str
    table: str = "sales"
    use_llm: bool = True


class QueryResponse(BaseModel):
    sql: Optional[str]
    chart_type: str
    title: str
    x_axis: Optional[str]
    y_axis: list[str]
    explanation: str
    data: list[dict]
    columns: list[str]
    error: Optional[str]


@app.on_event("startup")
async def startup():
    """Initialize the database with default CSV on startup."""
    candidates = [
        DEFAULT_CSV,
        BASE_DIR / "data" / "sales_data.csv",
        BASE_DIR.parent / "data" / "sales_data.csv",
    ]
    csv_found = None
    for p in candidates:
        if p.exists():
            csv_found = p
            break

    if csv_found:
        try:
            info = init_db_from_csv(str(csv_found), "sales")
            print(f"✓ Loaded default dataset from {csv_found}")
            print(f"  {info['row_count']} rows, {len(info['columns'])} columns: {', '.join(info['columns'])}")
        except Exception as e:
            print(f"✗ Failed to load default CSV: {e}")
    else:
        print("⚠ Default CSV not found. Searched:")
        for p in candidates:
            print(f"    {p}")
        print("  You can upload a CSV via the web interface.")


@app.get("/")
async def root():
    return {"status": "ok", "service": "InsightQL API", "version": "1.0.0"}


@app.get("/api/schema")
async def get_schema(table: str = "sales"):
    """Return the schema of the specified table."""
    try:
        conn = get_db()
        cursor = conn.cursor()

        cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table,))
        if not cursor.fetchone():
            conn.close()
            return {"table": table, "columns": [], "row_count": 0}

        cursor.execute(f'PRAGMA table_info("{table}")')
        cols = cursor.fetchall()

        schema = []
        for col in cols:
            col_info = {"name": col["name"], "type": col["type"]}
            if col["type"] == "TEXT":
                cursor.execute(f'SELECT DISTINCT "{col["name"]}" FROM "{table}" LIMIT 20')
                col_info["distinct_values"] = [r[0] for r in cursor.fetchall() if r[0]]
            elif col["type"] in ("INTEGER", "REAL"):
                cursor.execute(
                    f'SELECT MIN("{col["name"]}"), MAX("{col["name"]}"), ROUND(AVG("{col["name"]}"), 2) FROM "{table}"'
                )
                row = cursor.fetchone()
                col_info["min"] = row[0]
                col_info["max"] = row[1]
                col_info["avg"] = row[2]
            schema.append(col_info)

        cursor.execute(f'SELECT COUNT(*) FROM "{table}"')
        row_count = cursor.fetchone()[0]
        conn.close()

        return {"table": table, "columns": schema, "row_count": row_count}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/query", response_model=QueryResponse)
async def process_query(req: QueryRequest):
    """Process a natural language query and return chart data."""
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")

    if req.use_llm and gemini_client:
        try:
            schema_desc = get_schema_description(req.table)
            llm_result = ask_gemini(req.query, schema_desc)
        except HTTPException:
            llm_result = fallback_nlp(req.query, req.table)
    else:
        llm_result = fallback_nlp(req.query, req.table)

    if llm_result.get("error"):
        return QueryResponse(
            sql=llm_result.get("sql"),
            chart_type=llm_result.get("chart_type", "table"),
            title=llm_result.get("title", "Error"),
            x_axis=llm_result.get("x_axis"),
            y_axis=llm_result.get("y_axis", []),
            explanation=llm_result.get("explanation", ""),
            data=[],
            columns=[],
            error=llm_result["error"],
        )

    sql = llm_result.get("sql")
    if not sql:
        return QueryResponse(
            sql=None, chart_type="table", title="No Query Generated",
            x_axis=None, y_axis=[],
            explanation="Could not generate a query for this request.",
            data=[], columns=[],
            error="No SQL query was generated. Please try rephrasing.",
        )

    try:
        data = execute_query(sql, req.table)
        columns = list(data[0].keys()) if data else []
    except HTTPException as e:
        return QueryResponse(
            sql=sql,
            chart_type=llm_result.get("chart_type", "table"),
            title=llm_result.get("title", "Query Error"),
            x_axis=llm_result.get("x_axis"),
            y_axis=llm_result.get("y_axis", []),
            explanation=f"SQL Error: {e.detail}",
            data=[], columns=[],
            error=f"SQL execution failed: {e.detail}",
        )

    return QueryResponse(
        sql=sql,
        chart_type=llm_result.get("chart_type", "bar"),
        title=llm_result.get("title", "Query Results"),
        x_axis=llm_result.get("x_axis", columns[0] if columns else None),
        y_axis=llm_result.get("y_axis", []),
        explanation=llm_result.get("explanation", ""),
        data=data, columns=columns, error=None,
    )


@app.post("/api/upload")
async def upload_csv(file: UploadFile = File(...), table_name: str = "uploaded_data"):
    """Upload a CSV file and load it into the database."""
    if not file.filename.endswith((".csv", ".tsv")):
        raise HTTPException(status_code=400, detail="Only CSV and TSV files are supported.")

    content = await file.read()

    upload_dir = DB_PATH.parent
    upload_dir.mkdir(parents=True, exist_ok=True)
    temp_path = upload_dir / file.filename

    with open(temp_path, "wb") as f:
        f.write(content)

    try:
        info = init_db_from_csv(str(temp_path), table_name)
        return {
            "status": "ok",
            "table": info["table"],
            "columns": info["columns"],
            "types": info["types"],
            "row_count": info["row_count"],
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to process CSV: {str(e)}")


@app.get("/api/tables")
async def list_tables():
    """List all available tables."""
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [r[0] for r in cursor.fetchall()]
        conn.close()
        return {"tables": tables if tables else []}
    except Exception:
        return {"tables": []}


@app.get("/api/sample")
async def sample_data(table: str = "sales", limit: int = 10):
    """Get sample rows from a table."""
    try:
        data = execute_query(f'SELECT * FROM "{table}" LIMIT {limit}', table)
        return {"data": data, "count": len(data)}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
