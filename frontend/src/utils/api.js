import axios from "axios";

const api = axios.create({
  baseURL: "/api",
  timeout: 30000,
});

export async function sendQuery(query, table = "sales", useLlm = true) {
  const res = await api.post("/query", {
    query,
    table,
    use_llm: useLlm,
  });
  return res.data;
}

export async function getSchema(table = "sales") {
  const res = await api.get("/schema", { params: { table } });
  return res.data;
}

export async function uploadCSV(file, tableName = "uploaded_data") {
  const form = new FormData();
  form.append("file", file);
  const res = await api.post(`/upload?table_name=${encodeURIComponent(tableName)}`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function listTables() {
  const res = await api.get("/tables");
  return res.data;
}

export async function getSample(table = "sales", limit = 10) {
  const res = await api.get("/sample", { params: { table, limit } });
  return res.data;
}

export default api;
