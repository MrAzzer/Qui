import { createElement, useState } from "react";
import { useNavigate } from "react-router-dom";
import { login, register } from "../auth.js";

export default function LoginPage() {
  const navigate = useNavigate();
  const [isNew, setIsNew] = useState(false); // false = logowanie, true = rejestracja
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault(); // bez przeładowania strony
    setLoading(true);
    setError("");
    try {
      if (isNew) await register(email, password, name);
      else await login(email, password);
      navigate("/start"); // udało się: idziemy do tworzenia quizu
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <div className="lobby" style={{ justifyContent: "center" }}>
      <form className="lobby-card" onSubmit={handleSubmit}>
        <h1 style={{ marginTop: 0 }}>{isNew ? "Załóż konto" : "Zaloguj się"}</h1>
        {isNew && <Field placeholder="Imię lub nazwa" autoComplete="name" maxLength={40} value={name} onChange={setName} />}
        <Field type="email" placeholder="Email" autoComplete="email" value={email} onChange={setEmail} />
        <Field type="password" placeholder="Hasło (min. 8 znaków)" minLength={8} maxLength={128}
          autoComplete={isNew ? "new-password" : "current-password"} value={password} onChange={setPassword} />
        <button type="submit" className="start-btn" disabled={loading}>
          {loading ? "Chwila…" : isNew ? "Załóż konto" : "Zaloguj"}
        </button>
        {error && <p style={{ color: "#e21b3c" }}>{error}</p>}
      </form>
      <button type="button" onClick={() => { setIsNew(!isNew); setError(""); }}>
        {isNew ? "Mam już konto" : "Nie mam konta, chcę założyć"}
      </button>
    </div>
  );
}

function Field({ onChange, ...rest }) {
  return createElement("input", {
    ...rest,
    required: true,
    "aria-label": rest.placeholder,
    onChange: (e) => onChange(e.target.value),
    style: { width: "100%", boxSizing: "border-box", padding: 14, marginBottom: 12, borderRadius: 12, border: "1px solid #ccc", fontSize: 16 },
  });
}
