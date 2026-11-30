# Dziennik użycia LLM

Każda zmiana promptu lub modelu: data, model, cel, co zmieniono, wynik.

## 2026-11-30 — odpowiedzi zawsze po polsku

- **Model:** GroqCloud `openai/gpt-oss-120b` (`LLM_MODEL`)
- **Plik:** `Backend/app/quiz/prompts.py`
- **Cel:** quiz ma być po polsku także wtedy, gdy wgrany materiał (np. PDF) jest w innym języku.
- **Zmiana:** w `SYSTEM_PROMPT` reguła „JĘZYK”: pola `question`, `options`, `explanation`, `hint` zawsze po polsku,
  materiał w innym języku tłumaczony; w oryginale tylko nazwy własne, wzory, kod i terminy bez polskiego odpowiednika
  (oryginał można dodać w nawiasie). To samo przypomnienie w `build_user_prompt`.
- **Wynik (3 pytania na materiał, sprawdzenie słów obcych w każdym polu):**
  - angielski (fotosynteza): wszystko po polsku
  - niemiecki (rewolucja francuska): wszystko po polsku
  - długi angielski tekst techniczny (TCP/IP): wszystko po polsku, terminy w nawiasie, np. „okno przesuwne (sliding window)”
