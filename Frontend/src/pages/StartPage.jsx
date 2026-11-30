import { createElement, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { API_URL } from "../config.js";
import { getToken, logout } from "../auth.js";
 
export default function StartPage() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState("medium");
  const [timeLimit, setTimeLimit] = useState(20);
  const [quiz, setQuiz] = useState(null); // { id, questions }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [material, setMaterial] = useState(null); // wgrany plik: { id, filename, char_count }
  const [uploading, setUploading] = useState(false);
 
  // zapytanie POST z tokenem logowania
  async function post(path, body) {
    const isFile = body instanceof FormData; // przy pliku przeglądarka sama ustawia Content-Type
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${getToken()}`,
        ...(isFile ? {} : { "Content-Type": "application/json" }),
      },
      body: isFile ? body : JSON.stringify(body),
    });
    if (res.status === 401) { // token wygasł
      logout();
      navigate("/login");
    }
    return res;
  }

  // wgrywamy plik: backend wyciąga z niego tekst i oddaje id materiału
  async function upload(file) {
    if (!file) return;
    setUploading(true); setError(""); setMaterial(null); setQuiz(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await post("/api/materials", form);
      if (res.status === 413) throw new Error("Plik jest za duży (maks. 5 MB).");
      if (res.status === 422) throw new Error("Nie da się odczytać tego pliku. Wybierz .txt, .pdf .md z tekstem.");
      if (!res.ok) throw new Error("Nie udało się wgrać pliku, spróbuj jeszcze raz.");
      setMaterial(await res.json());
    } catch (e) { setError(e.message); }
    setUploading(false);
  }

  // wysyłamy materiał do modułu AI dostajemy pytania do podglądu
  async function generate() {
    setLoading(true); setError(""); setQuiz(null);
    try {
      const res = await post("/api/quizzes/generate", {
        ...(material ? { material_id: material.id } : { text }),
        count, difficulty, time_limit: timeLimit,
      });
      if (!res.ok) throw new Error(res.status === 422 ? "Sprawdź tekst (od 30 do 60 000 znaków) i ustawienia." : "Nie udało się wygenerować quizu, spróbuj jeszcze raz.");
      setQuiz(await res.json());
    } catch (e) { setError(e.message); }
    setLoading(false);
  }

  // tworzymy grę z wygenerowanym quizem i idziemy do lobby hosta
  async function createGame() {
    setLoading(true); setError("");
    try {
      const res = await post("/api/parties", { quiz_id: quiz.id });
      if (!res.ok) throw new Error("Nie udało się utworzyć gry.");
      sessionStorage.setItem("qui-host", JSON.stringify(await res.json()));
      navigate("/");
    } catch (e) { setError(e.message); setLoading(false); }
  }

  if (!getToken()) return <Navigate to="/login" replace />;

  return (
    <div className="lobby">
      <div className="lobby-card">
        <h1>Nowy quiz</h1>
        <FileField onPick={upload} disabled={uploading || loading} />
        {uploading && <p>Wgrywam plik…</p>}
        {material && (
          <p>
            📄 {material.filename} ({material.char_count} znaków){" "}
            <button onClick={() => setMaterial(null)} disabled={loading}>Usuń</button>
          </p>
        )}
        <p className="lobby-url">{material ? "Quiz powstanie z pliku." : "albo wklej tekst:"}</p>
        <textarea
          rows={8}
          placeholder="Wklej tu materiał (notatki, fragment wykładu)…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ width: "100%", borderRadius: 12, padding: 12, boxSizing: "border-box" }}
        />
        <p className="lobby-url">{text.length} znaków (min. 30)</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", margin: "12px 0" }}>
          <label>Pytań <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(+e.target.value)} style={{ width: 50 }} /></label>
          <label>Trudność <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="easy">łatwy</option><option value="medium">średni</option><option value="hard">trudny</option>
          </select></label>
          <label>Czas (s) <input type="number" min={5} max={120} value={timeLimit} onChange={(e) => setTimeLimit(+e.target.value)} style={{ width: 55 }} /></label>
        </div>
        <button onClick={generate} disabled={loading || uploading || (!material && text.trim().length < 30)}>
          {loading && !quiz ? "Generuję…" : "Generuj pytania"}
        </button>
        {error && <p style={{ color: "#e21b3c" }}>{error}</p>}
      </div>
 
      {quiz && (
        <div className="lobby-card" style={{ textAlign: "left" }}>
          <h2>Podgląd ({quiz.questions.length} pytań)</h2>
          <ol>
            {quiz.questions.map((q) => (
              <li key={q.id} style={{ marginBottom: 12 }}>
                <b>{q.text}</b>
                <ul>{q.choices.map((c, i) => <li key={i} style={{ fontWeight: i === q.correct ? 700 : 400 }}>{i === q.correct ? "✅ " : ""}{c}</li>)}</ul>
              </li>
            ))}
          </ol>
          <button onClick={createGame} disabled={loading}>Utwórz grę z tym quizem</button>
          <button onClick={generate} disabled={loading} style={{ marginLeft: 8 }}>Wygeneruj ponownie</button>
        </div>
      )}
    </div>
  );
}

function FileField({ onPick, ...rest }) {
  return createElement("input", {
    ...rest,
    type: "file",
    accept: ".txt,.md,.pdf",
    "aria-label": "Plik z materiałem (.txt, .md lub .pdf)",
    style: { maxWidth: "100%" },
    onChange: (e) => {
      onPick(e.target.files[0]);
      e.target.value = ""; // pozwala wybrać ten sam plik drugi raz
    },
  });
}