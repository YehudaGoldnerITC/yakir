import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import "./whatsapp.css";

const ACCESS_CODE = "yakir";
const CSV_URL = "/messages.csv";
const SELF_SENDERS = new Set(["Yehuda Goldner"]);
const YAKIR_SENDERS = new Set(["יקיר"]);

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (quoted && next === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if (char === "," && !quoted) {
      row.push(field);
      field = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = "";
      continue;
    }

    field += char;
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  const [headers, ...data] = rows;
  return data.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] || ""]))
  );
}

function formatDate(dateText) {
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return dateText;
  return new Intl.DateTimeFormat("he-IL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatTime(dateText) {
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("he-IL", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function normalize(value) {
  return value.toLocaleLowerCase("he-IL").trim();
}

function highlightText(text, query) {
  if (!query.trim()) return text;
  const lower = text.toLocaleLowerCase("he-IL");
  const needle = query.toLocaleLowerCase("he-IL");
  const parts = [];
  let cursor = 0;
  let found = lower.indexOf(needle);

  while (found !== -1) {
    if (found > cursor) parts.push(text.slice(cursor, found));
    parts.push(
      <mark key={`${found}-${cursor}`}>{text.slice(found, found + needle.length)}</mark>
    );
    cursor = found + needle.length;
    found = lower.indexOf(needle, cursor);
  }

  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function AccessGate({ onUnlock }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);

  const submit = (event) => {
    event.preventDefault();
    if (code.trim() === ACCESS_CODE) {
      sessionStorage.setItem("yakir-whatsapp-unlocked", "1");
      onUnlock();
      return;
    }
    setError(true);
  };

  return (
    <main className="gate-screen">
      <form className="gate-card" onSubmit={submit}>
        <div className="gate-lock">נעול</div>
        <h1>שיחות עם יקיר</h1>
        <input
          autoFocus
          type="password"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(false);
          }}
          placeholder="קוד כניסה"
          aria-label="קוד כניסה"
        />
        <button type="submit">כניסה</button>
        {error ? <p>קוד לא נכון</p> : null}
      </form>
    </main>
  );
}

function DatePill({ date }) {
  return <div className="date-pill">{formatDate(date)}</div>;
}

function MessageBubble({ message, query, active, bindRef }) {
  const own = SELF_SENDERS.has(message.sender);
  const yakir = YAKIR_SENDERS.has(message.sender);
  const text = message.body || "[הודעה ללא טקסט]";

  return (
    <article
      ref={bindRef}
      className={`message-row ${own ? "own" : "other"} ${active ? "active-match" : ""}`}
    >
      <div className="message-bubble">
        {!own ? <span className="sender-name">{yakir ? "יקיר" : message.sender}</span> : null}
        <div className="message-text">{highlightText(text, query)}</div>
        <span className="message-time">{formatTime(message.message_datetime)}</span>
      </div>
    </article>
  );
}

function ChatPage() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [activeMatch, setActiveMatch] = useState(0);
  const messageRefs = useRef(new Map());
  const chatRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(CSV_URL)
      .then((response) => {
        if (!response.ok) throw new Error("failed");
        return response.text();
      })
      .then((text) => {
        if (cancelled) return;
        const parsed = parseCsv(text).filter((message) => message.body || message.sender);
        setMessages(parsed);
        setLoading(false);
        requestAnimationFrame(() => {
          chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight });
        });
      })
      .catch(() => {
        if (!cancelled) {
          setError("לא הצלחתי לטעון את קובץ השיחות");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const matches = useMemo(() => {
    const needle = normalize(query);
    if (!needle) return [];
    return messages
      .filter((message) => normalize(`${message.sender} ${message.body}`).includes(needle))
      .map((message) => message.id);
  }, [messages, query]);

  useEffect(() => {
    setActiveMatch(0);
  }, [query]);

  useEffect(() => {
    const id = matches[activeMatch];
    if (!id) return;
    messageRefs.current.get(id)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeMatch, matches]);

  const jumpMatch = (direction) => {
    if (!matches.length) return;
    setActiveMatch((current) => (current + direction + matches.length) % matches.length);
  };

  let previousDate = "";

  return (
    <main className="phone-stage">
      <section className="phone-frame" aria-label="שיחת WhatsApp עם יקיר">
        <header className="status-bar">
          <span>12:47</span>
          <span className="status-icons">LTE 100%</span>
        </header>

        <div className="chat-top">
          <button type="button" className="icon-button" aria-label="חזרה">
            ‹
          </button>
          <div className="avatar">י</div>
          <div className="contact">
            <strong>יקיר</strong>
            <span>{messages.length ? `${messages.length.toLocaleString("he-IL")} הודעות` : "טוען"}</span>
          </div>
          <button type="button" className="icon-button" aria-label="שיחה">
            ☎
          </button>
          <button type="button" className="icon-button" aria-label="עוד">
            ⋮
          </button>
        </div>

        <div className="search-strip">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="חיפוש בשיחה"
            aria-label="חיפוש בשיחה"
          />
          <span>{query ? `${matches.length} תוצאות` : " "}</span>
          <button type="button" onClick={() => jumpMatch(-1)} disabled={!matches.length}>
            ↑
          </button>
          <button type="button" onClick={() => jumpMatch(1)} disabled={!matches.length}>
            ↓
          </button>
        </div>

        <div ref={chatRef} className="chat-scroll">
          {loading ? <div className="loader">טוען שיחות...</div> : null}
          {error ? <div className="loader error">{error}</div> : null}
          {!loading &&
            messages.map((message) => {
              const showDate = message.message_date !== previousDate;
              previousDate = message.message_date;
              const isActive = matches[activeMatch] === message.id;

              return (
                <React.Fragment key={message.id}>
                  {showDate ? <DatePill date={message.message_date} /> : null}
                  <MessageBubble
                    message={message}
                    query={query}
                    active={isActive}
                    bindRef={(node) => {
                      if (node) messageRefs.current.set(message.id, node);
                    }}
                  />
                </React.Fragment>
              );
            })}
        </div>

        <footer className="compose-bar">
          <button type="button" aria-label="אימוג׳י">☺</button>
          <div className="compose-input">הקלד הודעה</div>
          <button type="button" aria-label="צרופה">⌕</button>
          <button type="button" className="mic" aria-label="הקלטה">●</button>
        </footer>
      </section>
    </main>
  );
}

function WhatsAppApp() {
  const [unlocked, setUnlocked] = useState(
    () => sessionStorage.getItem("yakir-whatsapp-unlocked") === "1"
  );

  return unlocked ? <ChatPage /> : <AccessGate onUnlock={() => setUnlocked(true)} />;
}

ReactDOM.createRoot(document.getElementById("whatsapp-root")).render(
  <React.StrictMode>
    <WhatsAppApp />
  </React.StrictMode>
);
