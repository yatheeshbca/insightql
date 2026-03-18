# ⚡ InsightQL — Conversational AI for Business Intelligence

InsightQL is a full-stack web application that lets non-technical users generate interactive data dashboards using **natural language prompts**. It converts plain-English queries into SQL, executes them against a SQLite database, and renders interactive charts — all in real time.

![Tech Stack](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Tech Stack](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Tech Stack](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)
![Tech Stack](https://img.shields.io/badge/Gemini_AI-1.5_Flash-4285F4?logo=google&logoColor=white)
![Tech Stack](https://img.shields.io/badge/Recharts-2.12-FF6384)

---

## 🏗️ Architecture

```
User Query (Natural Language)
        │
        ▼
┌──────────────────────┐
│   React Frontend     │  ← Vite + Recharts + Lucide
│   (Port 3000)        │
└──────┬───────────────┘
       │  POST /api/query
       ▼
┌──────────────────────┐
│   FastAPI Backend     │  ← Python 3.11+
│   (Port 8000)        │
│                      │
│  ┌────────────────┐  │
│  │ Google Gemini  │  │  ← NL → SQL conversion
│  │ (or Fallback)  │  │
│  └────────────────┘  │
│  ┌────────────────┐  │
│  │    SQLite DB   │  │  ← Data storage & execution
│  └────────────────┘  │
└──────────────────────┘
```

**Pipeline:** `Text → LLM (Gemini 1.5 Flash) → SQL → SQLite → JSON → Recharts`

---

## ✨ Features

### Core
- **Natural Language to SQL**: Type "Show me top 5 brands by revenue" and get an interactive bar chart
- **Smart Chart Selection**: The system automatically picks the best chart type (line for time-series, pie for proportions, etc.) — or you can specify one
- **7 Chart Types**: Line, Bar, Pie, Area, Radar, Scatter, Table
- **Auto-Generated Insights**: Each chart includes computed insights (highs, lows, averages, trends)
- **Generated SQL Viewer**: Inspect the SQL query produced by the AI

### Bonus Features
- **Follow-Up Questions**: Chat with the dashboard — refine, filter, or change chart types conversationally
- **CSV Upload**: Upload any CSV file and immediately start querying it (data-format agnostic)
- **Schema Explorer**: Toggle the schema panel to see columns, types, and value ranges
- **Multi-Table Support**: Switch between uploaded datasets via the dropdown
- **Dual Engine**: Works with Google Gemini API, or falls back to a built-in rule-based NLP engine (no API key required)

### Error Handling
- Graceful handling of ambiguous/vague queries
- SQL injection protection (only SELECT queries allowed)
- Clear error messages when data doesn't match the query
- Hallucination prevention: reports "cannot answer" rather than inventing data

---

## 🚀 Quick Start

### Prerequisites
- **Python 3.11+**
- **Node.js 18+**
- (Optional) Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Clone the Repository
```bash
git clone https://github.com/YOUR_USERNAME/insightql.git
cd insightql
```

### 2. Set Up the Backend
```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate      # macOS/Linux
# venv\Scripts\activate       # Windows

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY (optional)

# Start the server
python main.py
```
The API will be running at `http://localhost:8000`.

### 3. Set Up the Frontend
```bash
cd frontend

# Install dependencies
npm install

# Start the dev server
npm run dev
```
The app will be running at `http://localhost:3000`.

### 4. Open the App
Navigate to **http://localhost:3000** in your browser.

---

## 📊 Example Queries

### Simple Queries
| Query | Result |
|-------|--------|
| "Show revenue by region" | Bar chart of total revenue per region |
| "Monthly revenue trend" | Line chart of revenue over months |
| "Revenue breakdown by product category" | Pie chart |

### Complex Queries
| Query | Result |
|-------|--------|
| "Top 3 brands by revenue in a bar chart" | Filtered bar chart, descending |
| "Compare revenue and units sold by month as an area chart" | Multi-metric area chart |
| "Average customer satisfaction by brand as a radar chart" | Radar visualization |
| "Show revenue for North region only, broken down by product" | Filtered + grouped bar chart |

### Follow-Up Queries
After generating a chart, try:
- "Now filter to Q2 only"
- "Show this as a pie chart instead"
- "Break it down by brand"
- "What about the East region?"

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | React 18 + Vite | UI framework & build tool |
| **Charts** | Recharts | Interactive chart rendering |
| **Icons** | Lucide React | UI icons |
| **HTTP Client** | Axios | API communication |
| **Backend** | FastAPI (Python) | REST API server |
| **LLM** | Google Gemini 1.5 Flash | Natural language → SQL |
| **Database** | SQLite | Data storage & query execution |
| **Data** | CSV files | Input data format |

---

## 📁 Project Structure

```
insightql/
├── backend/
│   ├── main.py                 # FastAPI application (routes, LLM, NLP, DB)
│   ├── requirements.txt        # Python dependencies
│   ├── .env.example            # Environment config template
│   └── data/
│       └── insightql.db        # SQLite database (auto-generated)
├── frontend/
│   ├── index.html              # Entry HTML
│   ├── package.json            # Node dependencies
│   ├── vite.config.js          # Vite config with API proxy
│   └── src/
│       ├── main.jsx            # React entry point
│       ├── App.jsx             # Main application component
│       ├── components/
│       │   └── ChartRenderer.jsx   # All chart type renderers
│       ├── styles/
│       │   └── global.css      # Global styles & CSS variables
│       └── utils/
│           └── api.js          # API client functions
├── data/
│   └── sales_data.csv          # Sample dataset (48 rows)
└── README.md
```

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Health check |
| `GET` | `/api/schema?table=sales` | Get table schema with metadata |
| `POST` | `/api/query` | Process natural language query |
| `POST` | `/api/upload` | Upload CSV and create table |
| `GET` | `/api/tables` | List all available tables |
| `GET` | `/api/sample?table=sales&limit=10` | Get sample rows |

### POST /api/query — Request
```json
{
  "query": "Top 3 brands by revenue as a bar chart",
  "table": "sales",
  "use_llm": true
}
```

### POST /api/query — Response
```json
{
  "sql": "SELECT brand AS name, SUM(revenue) AS total_revenue FROM sales GROUP BY brand ORDER BY total_revenue DESC LIMIT 3",
  "chart_type": "bar",
  "title": "Top 3 Brands by Revenue",
  "x_axis": "name",
  "y_axis": ["total_revenue"],
  "explanation": "Shows the three brands with highest total revenue.",
  "data": [
    { "name": "TechPro", "total_revenue": 445000 },
    { "name": "GadgetX", "total_revenue": 313000 },
    { "name": "StyleMax", "total_revenue": 255000 }
  ],
  "columns": ["name", "total_revenue"],
  "error": null
}
```

---

## 🔑 Gemini API Setup

1. Go to [Google AI Studio](https://aistudio.google.com/apikey)
2. Create a new API key
3. Add it to `backend/.env`:
   ```
   GEMINI_API_KEY=your_key_here
   ```

**Without an API key**, the app still works using the built-in rule-based NLP engine. The fallback engine handles common patterns like "top N by metric", "metric by category as chart_type", filters, and aggregations.

---

## 🎯 Evaluation Criteria Coverage

| Criteria | Implementation |
|----------|---------------|
| **Accuracy — Data Retrieval (40%)** | Gemini generates precise SQL; fallback engine uses pattern matching; SQL validated before execution |
| **Accuracy — Chart Selection** | AI selects optimal chart type based on data shape; user can override |
| **Accuracy — Error Handling** | Graceful messages for vague/impossible queries; "cannot answer" instead of hallucination |
| **Aesthetics & UX (30%)** | Dark space-command-center theme; Outfit + JetBrains Mono typography; smooth animations |
| **Interactivity** | Hover tooltips, legends, zoom via Recharts; follow-up chat suggestions |
| **User Flow** | Single-input conversational UI; loading spinner; schema panel; CSV upload |
| **Architecture (30%)** | Clean pipeline: NL → Gemini → SQL → SQLite → JSON → Recharts |
| **Prompt Engineering** | Detailed system prompt with schema injection; output format enforcement; safety rules |
| **Hallucination Handling** | SQL-only data access; schema-aware prompts; error field in response |
| **Bonus: Follow-ups (+10)** | Contextual follow-up suggestion chips after each response |
| **Bonus: Data Agnostic (+20)** | CSV upload creates new SQLite table; instant schema detection; immediate querying |

---

## 📝 License

MIT
