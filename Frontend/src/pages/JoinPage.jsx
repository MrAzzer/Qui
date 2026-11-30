import { createElement, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { WS_URL } from "../config.js";

const COLORS = ["#e21b3c", "#1368ce", "#d89e00", "#26890c"];

export default function JoinPage() {
  const params = useParams();
  const [code, setCode] = useState(params.code ?? "");
  const [nick, setNick] = useState("");
  // Łączymy się, gdy gracz kliknie „Dołącz” albo gdy po odświeżeniu mamy zapisany bilet powrotu
  const [joining, setJoining] = useState(
    () => Boolean(params.code && localStorage.getItem(`qui-player-${params.code}`))
  );
  const [me, setMe] = useState(null);            // dane gracza od serwera
  const [players, setPlayers] = useState([]);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState(null); // aktualne pytanie
  const [answered, setAnswered] = useState(false); // czy gracz już odpowiedział
  const [reveal, setReveal] = useState(null); // wynik po pytaniu
  const [gameOver, setGameOver] = useState(null); // wyniki końcowe
  const [reconnecting, setReconnecting] = useState(false); // trwa ponowne łączenie

  const wsRef = useRef(null);

  useEffect(() => {
    if (!joining) return;
    const key = `qui-player-${code}`;
    let token = localStorage.getItem(key); // bilet powrotu jeśli już graliśmy
    let ws;
    let closedByUs = false;
    let finished = false;
    let retryTimer;

    function connect() {
      const query = token
        ? `reconnect_token=${encodeURIComponent(token)}`
        : `nick=${encodeURIComponent(nick)}`;
      ws = new WebSocket(`${WS_URL}/ws/party/${code}/player?${query}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === "joined") {
          setMe(msg.data);
          setError("");
          setReconnecting(false);
          token = msg.data.reconnect_token;
          localStorage.setItem(key, token); // zapisujemy bilet na wypadek zerwania
        }
        if (msg.type === "lobby_update") setPlayers(msg.data.players);
        if (msg.type === "error") setError(msg.data.message);
        if (msg.type === "question") {
          setQuestion(msg.data);
          setAnswered(false);
          setReveal(null);
        }
        if (msg.type === "answer_ack") setAnswered(true);
        if (msg.type === "reveal") setReveal(msg.data);
        if (msg.type === "game_over") {
          setGameOver(msg.data);
          finished = true;
          localStorage.removeItem(key); // gra skończona, bilet niepotrzebny
          token = null;
        }
      };

      ws.onclose = (event) => {
        if (closedByUs || finished) return;
        setReconnecting(false);
        // 4400: zły nick albo gra już trwa, 4403: usunięty przez hosta, 4404: nie ma takiej gry
        if ([4400, 4403, 4404].includes(event.code)) {
          localStorage.removeItem(key);
          setJoining(false);
          setMe(null);
          if (event.code === 4403) setError("Host usunął Cię z gry.");
          if (event.code === 4404) setError("Nie ma gry o takim kodzie.");
          return;
        }
        if (event.code === 4409) {
          setError("Grasz już w innej karcie.");
          return;
        }
        // Inny powód (zgasł ekran, słaby internet) próbujemy wrócić za 1,5 s
        if (token) {
          setReconnecting(true);
          retryTimer = setTimeout(connect, 1500);
        } else {
          setJoining(false);
          setMe(null);
        }
      };
    }

    connect();
    return () => {
      closedByUs = true;
      clearTimeout(retryTimer);
      ws?.close();
    };
  }, [joining]);

  function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setReconnecting(false);
    setJoining(true);
  }

  const banner = reconnecting && (
    <div className="reconnect-banner" role="status">Łączenie ponownie…</div>
  );

  if (!me) {
    return (
      <div className="lobby" style={{ justifyContent: "center" }}>
        {banner}
        <h1 style={{ fontSize: 64, margin: 0 }}>qui?</h1>
        <form className="lobby-card" onSubmit={handleSubmit}>
          <TextField placeholder="Kod gry" inputMode="numeric" autoComplete="off" value={code} onChange={setCode} maxLength={6} />
          <TextField placeholder="Twój nick" autoComplete="off" value={nick} onChange={setNick} maxLength={20} />
          <button type="submit" className="start-btn" disabled={joining}>{joining ? "Łączę…" : "Dołącz"}</button>
          {error && <p style={{ color: "#e21b3c", margin: 0 }}>{error}</p>}
        </form>
      </div>
    );
  }

  // Ekran końcowy u gracza: jego miejsce, wynik i podium
  if (gameOver) {
    const myResult = gameOver.leaderboard.find((p) => p.id === me.player_id);
    const medals = ["🥇", "🥈", "🥉"];
    return (
      <div className="lobby" style={{ justifyContent: "center" }}>
        <h1 style={{ margin: 0 }}>Koniec gry! 🏆</h1>
        {myResult && (
          <div className="lobby-card">
            <div style={{ fontSize: 64 }}>{medals[myResult.rank - 1] ?? `#${myResult.rank}`}</div>
            <h2 style={{ margin: "8px 0" }}>Zajmujesz {myResult.rank}. miejsce</h2>
            <div className="player-points">{myResult.score} pkt</div>
          </div>
        )}
        <div className="lobby-card">
          <h2 style={{ marginTop: 0 }}>Podium</h2>
          <ol className="rank-list">
            {gameOver.podium.map((p, i) => (
              <li key={p.id}><span>{medals[i]} {p.nick}</span><strong>{p.score} pkt</strong></li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  // Ekran pytania u gracza
  if (question) {
    function answer(i) {
      wsRef.current?.send(JSON.stringify({
        type: "answer",
        data: { question_id: question.question_id, choice: i },
      }));
    }

    // po odsłonięciu zielony ekran gdy dobrze, czerwony gdy źle
    if (reveal) {
      const isCorrect = reveal.your_answer === reveal.correct;
      return (
        <div className="lobby" style={{ justifyContent: "center", background: isCorrect ? "#26890c" : "#e21b3c" }}>
          {banner}
          <h1 style={{ fontSize: 48, margin: 0 }}>
            {reveal.your_answer === null ? "Brak odpowiedzi" : isCorrect ? "Dobrze! ✓" : "Źle ✗"}
          </h1>
          <div className="lobby-card player-points">+{reveal.your_points} pkt</div>
        </div>
      );
    }

    return (
      <div className="lobby" style={{ justifyContent: "center" }}>
        {banner}
        <strong>Pytanie {question.index + 1} / {question.total}</strong>
        <div className="lobby-card" style={{ maxWidth: 900 }}>
          <h2 style={{ margin: 0 }}>{question.text}</h2>
        </div>
        {answered ? (
          <>
            <h2 style={{ margin: 0 }}>Odpowiedź wysłana!</h2>
            <div className="waiting"><span></span><span></span><span></span></div>
          </>
        ) : (
          <div className="q-tiles">
            {question.choices.map((choice, i) => (
              <button key={i} className="tile player-tile" disabled={reconnecting}
                onClick={() => answer(i)} style={{ background: COLORS[i] }}>
                {choice}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="lobby" style={{ justifyContent: "center" }}>
      {banner}
      <h1 style={{ margin: 0 }}>Cześć, {me.nick}!</h1>
      <div className="lobby-card">
        {me.state === "lobby" ? "Czekamy, aż host wystartuje grę…" : "Wróciłeś do gry! Poczekaj na następne pytanie…"}
      </div>
      <div className="waiting"><span></span><span></span><span></span></div>
      <h2 style={{ margin: 0 }}>W lobby: {players.length}</h2>
      <div className="lobby-chips">
        {players.map((p, i) => (
          <div className="chip" key={p.id}>
            <span className="chip-avatar" style={{ background: COLORS[i % COLORS.length] }}>
              {p.nick[0]?.toUpperCase()}
            </span>
            {p.nick}
          </div>
        ))}
      </div>
    </div>
  );
}

//pole tekstowe (to samo co zwykły tag input w JSX)
function TextField({ value, onChange, ...rest }) {
  return createElement("input", {
    ...rest,
    value,
    required: true,
    onChange: (e) => onChange(e.target.value),
  });
}