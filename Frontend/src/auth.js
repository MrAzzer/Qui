import { API_URL } from "./config.js";

const KEY = "qui-token";

export const getToken = () => localStorage.getItem(KEY);
export const logout = () => localStorage.removeItem(KEY);

// wspólna część logowania i rejestracji
async function send(path, options, errors) {
  const res = await fetch(`${API_URL}/api/auth/${path}`, { method: "POST", ...options });
  if (!res.ok) throw new Error(errors[res.status] || "Coś poszło nie tak, spróbuj jeszcze raz.");
  const data = await res.json();
  localStorage.setItem(KEY, data.access_token);
}

// logowanie backend formularz, email w polu „username”
export function login(email, password) {
  return send("login",
    { body: new URLSearchParams({ username: email, password }) },
    { 401: "Zły email lub hasło." });
}

// rejestracja json
export function register(email, password, name) {
  return send("register",
    {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, display_name: name }),
    },
    { 409: "Ten email jest już zajęty.", 422: "Sprawdź email i nazwę, hasło musi mieć min. 8 znaków." });
}