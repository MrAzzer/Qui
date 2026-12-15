import { createElement, useState } from "react";

// formularz edycji jednego pytania, onSave dostaje gotowe pola do PATCH
export default function QuestionEditor({ question, busy, onSave, onCancel }) {
  const [text, setText] = useState(question.text);
  // zawsze 4 pola odpowiedzi (backend przy zmianie odpowiedzi wymaga dokładnie 4)
  const [choices, setChoices] = useState(() => [...question.choices, "", "", "", ""].slice(0, 4));
  const [correct, setCorrect] = useState(question.correct);
  const [explanation, setExplanation] = useState(question.explanation ?? "");
  const [hint, setHint] = useState(question.hint ?? "");
  const [error, setError] = useState("");

  function setChoice(i, value) {
    setChoices(choices.map((c, j) => (j === i ? value : c)));
  }

  // sprawdzamy to samo co backend żeby od razu pokazać błąd
  function handleSubmit(e) {
    e.preventDefault();
    const cleaned = choices.map((c) => c.trim());
    if (!text.trim()) return setError("Wpisz treść pytania.");
    if (cleaned.some((c) => !c)) return setError("Uzupełnij wszystkie 4 odpowiedzi.");
    if (new Set(cleaned.map((c) => c.toLowerCase())).size !== 4) return setError("Odpowiedzi muszą być różne.");
    setError("");
    onSave({ text: text.trim(), choices: cleaned, correct, explanation: explanation.trim(), hint: hint.trim() });
  }

  return (
    <form className="q-editor" onSubmit={handleSubmit}>
      <Field label="Pytanie" multiline value={text} onChange={setText} />
      <fieldset>
        <legend>Odpowiedzi (zaznacz poprawną)</legend>
        {choices.map((choice, i) => (
          <div className="q-editor-choice" key={i}>
            {createElement("input", {
              type: "radio",
              name: `correct-${question.id}`,
              checked: correct === i,
              onChange: () => setCorrect(i),
              "aria-label": `Odpowiedź ${i + 1} jest poprawna`,
            })}
            <Field label={`Odpowiedź ${i + 1}`} hideLabel value={choice} onChange={(v) => setChoice(i, v)} />
          </div>
        ))}
      </fieldset>
      <Field label="Wyjaśnienie (pokazuje się po odsłonięciu)" multiline required={false}
        value={explanation} onChange={setExplanation} />
      <Field label="Podpowiedź, jak zapamiętać" required={false} value={hint} onChange={setHint} />
      {error && <p className="q-editor-error" role="alert">{error}</p>}
      <div className="q-editor-actions">
        <button type="submit" disabled={busy}>{busy ? "Zapisuję…" : "Zapisz"}</button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Anuluj</button>
      </div>
    </form>
  );
}

function Field({ label, multiline = false, hideLabel = false, required = true, onChange, ...rest }) {
  const field = createElement(multiline ? "textarea" : "input", {
    ...rest,
    ...(multiline ? { rows: 3 } : { type: "text" }),
    required,
    onChange: (e) => onChange(e.target.value),
  });
  return (
    <label className="q-editor-field">
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      {field}
    </label>
  );
}
