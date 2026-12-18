import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { db, ref, onValue, get, set, update, push, runTransaction } from "./firebase";

/* ---------- hằng số & tiện ích ---------- */
const DENOMS = [10000, 20000, 50000, 100000, 200000, 500000].map((v) => ({ v }));
const SLICE = ["#b3001b", "#ffd75e", "#e63950", "#ffb000"];
const fmt = (v) => v.toLocaleString("vi-VN");
const uid = () => Math.random().toString(36).slice(2, 9);
const code = () => Array.from({ length: 5 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const me = (k) => localStorage.getItem(k) || (localStorage.setItem(k, uid() + uid()), localStorage.getItem(k));
const sortP = (a) => a.sort((x, y) => (y.special ? 1 : 0) - (x.special ? 1 : 0) || x.value - y.value || x.label.localeCompare(y.label));
const list = (P) => sortP(Object.values(P || {}));
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16; // trộn kỹ để các tờ cùng loại không dính nhau
  return h >>> 0;
};
const nextRot = (r, sl, won) => {
  const a = 360 / sl.length, c = (Math.max(0, sl.findIndex((p) => p.id === won.id)) + 0.5) * a + (Math.random() - 0.5) * a * 0.7;
  return r + 360 * 6 + ((((360 - c - (r % 360)) % 360) + 360) % 360);
};
const resize = (f) => new Promise((res) => {
  const r = new FileReader();
  r.onload = () => { const i = new Image(); i.onload = () => {
    const s = Math.min(1, 320 / Math.max(i.width, i.height)), c = document.createElement("canvas");
    c.width = i.width * s; c.height = i.height * s; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
    res(c.toDataURL("image/jpeg", 0.8)); }; i.src = r.result; };
  r.readAsDataURL(f);
});

function useRoute() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => setH(location.hash); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const [, kind, id] = h.replace("#", "").split("/");
  return { kind, id: (id || "").toUpperCase() };
}
function useRoom(id) {
  const [room, setRoom] = useState(undefined);
  useEffect(() => onValue(ref(db, `rooms/${id}`), (s) => setRoom(s.val())), [id]);
  return room;
}

async function claim(roomId, force) {
  const s = (await get(ref(db, `rooms/${roomId}/status`))).val();
  if (!force && s && s !== "open") return "closed";
  let won = null;
  const r = await runTransaction(ref(db, `rooms/${roomId}/prizes`), (cur) => {
    won = null;
    if (!cur) return cur;
    const pool = Object.values(cur).filter((p) => p.left > 0);
    let n = Math.floor(Math.random() * pool.reduce((s, p) => s + p.left, 0));
    for (const p of pool) { if (n < p.left) { won = p; break; } n -= p.left; }
    return won ? { ...cur, [won.id]: { ...won, left: won.left - 1 } } : cur;
  });
  return r.committed ? won : null;
}

/* ---------- giao diện chung ---------- */
function Decor() {
  return (<>
    <div className="lantern l1"><i /><b>福</b></div>
    <div className="lantern l2"><i /><b>春</b></div>
    <div className="petals" aria-hidden>{Array.from({ length: 14 }, (_, i) => (
      <span key={i} style={{ left: `${(i * 7.3) % 100}%`, animationDelay: `${-i * 1.7}s`, animationDuration: `${9 + (i % 5) * 2}s`, fontSize: 14 + (i % 4) * 5 }}>{i % 3 ? "🌸" : "🏵️"}</span>))}</div>
  </>);
}
function Note({ v, vert }) {
  return <img className="note" src={`/notes/${v}${vert ? "-v" : ""}.webp`} alt={fmt(v)} draggable={false} />;
}
function Tile({ p, tilt = 0 }) {
  const st = { transform: `rotate(${tilt}deg)` };
  if (p.value && !p.img) return <div className="pocket" style={st}><Note v={p.value} vert /></div>;
  return (<div className="pocket" style={st}><div className="gift">{p.img ? <img src={p.img} alt="" /> : <span>🎁</span>}<em>{p.label}</em></div></div>);
}
function Special({ p }) {
  return (<div className="special"><div className="ribbon">Đặc biệt</div>
    {p.img ? <img src={p.img} alt="" /> : <span className="big">🎁</span>}<h3>{p.label}</h3></div>);
}
function Board({ prizes, seed = "" }) {
  const l = list(prizes).filter((p) => p.left > 0);
  const tiles = (arr) => arr.flatMap((p) => Array.from({ length: p.left }, (_, i) => ({ p, k: p.id + i, h: hash(`${seed}|${p.id}|${i}`) })));
  const sp = tiles(l.filter((p) => p.special));
  const rest = tiles(l.filter((p) => !p.special)).sort((a, b) => a.h - b.h);
  return (<section className="board">
    <h2>Bốc Thăm Lì Xì</h2>
    {sp.length > 0 && <div className="featured">{sp.map(({ p, k }) => <Special key={k} p={p} />)}</div>}
    <div className="grid">{rest.map(({ p, k, h }) => <Tile key={k} p={p} tilt={((h >>> 5) % 7) - 3} />)}</div>
    {!l.length && <p className="empty">Bảng thưởng đã hết quà 🎊</p>}
  </section>);
}
function Wheel({ slices, rot, spinning }) {
  const n = slices.length, a = 360 / n, R = 145;
  const P = (d) => { const t = (d * Math.PI) / 180; return [150 + R * Math.sin(t), 150 - R * Math.cos(t)]; };
  const col = (i) => (i === n - 1 && n > 1 && i % 4 === 0 ? SLICE[2] : SLICE[i % 4]);
  return (<div className="wheelWrap"><div className="ptr" />
    <svg viewBox="0 0 300 300" className="wheel" style={{ transform: `rotate(${rot}deg)`, transition: spinning ? "transform 5s cubic-bezier(.1,.7,.1,1)" : "none" }}>
      <circle cx="150" cy="150" r="149" fill="#ffb000" />
      {slices.map((p, i) => { const [x1, y1] = P(i * a), [x2, y2] = P((i + 1) * a), c = col(i); const dark = c === SLICE[1] || c === SLICE[3];
        return (<g key={p.id}>
          {n > 1 ? <path d={`M150 150L${x1} ${y1}A${R} ${R} 0 ${a > 180 ? 1 : 0} 1 ${x2} ${y2}Z`} fill={c} stroke="#fff3d6" strokeWidth="1.5" /> : <circle cx="150" cy="150" r={R} fill={c} />}
          <text transform={`rotate(${(i + 0.5) * a - 90} 150 150)`} x="270" y="150" dy=".35em" textAnchor="end" fontSize={n > 10 ? 11 : 14} fontWeight="800" fill={dark ? "#7a0012" : "#fff3d6"}>
            {p.label.length > 12 ? p.label.slice(0, 11) + "…" : p.label}</text></g>); })}
      <circle cx="150" cy="150" r="22" fill="#fff3d6" stroke="#ffb000" strokeWidth="5" />
      <text x="150" y="150" dy=".35em" textAnchor="middle" fontSize="20">🧧</text>
    </svg></div>);
}
function Win({ name, prize, children }) {
  return (<div className="win">
    <div className="confetti" aria-hidden>{Array.from({ length: 30 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.15}s`, background: ["#ffd75e", "#e63950", "#fff3d6", "#ffb000"][i % 4] }} />)}</div>
    <p className="congrats">🎉 Chúc mừng {name}!</p>
    {prize.value && !prize.img ? <div className="winNote"><Note v={prize.value} /></div> : prize.img ? <img className="winImg" src={prize.img} alt="" /> : <span className="big">🎁</span>}
    <h2 className="prizeName">{prize.label}</h2>
    <p>Chúc bạn năm mới an khang thịnh vượng!</p>
    {children}</div>);
}
function Modal({ children, onClose }) {
  return (<div className="overlay" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>{children}</div></div>);
}

/* ---------- Trang chủ ---------- */
function Home() {
  const [join, setJoin] = useState("");
  const create = async () => {
    const id = code();
    await set(ref(db, `rooms/${id}`), { createdAt: Date.now(), hostId: me("hostId"), spins: 1, status: "waiting" });
    location.hash = `/host/${id}`;
  };
  return (<main className="wrap narrow">
    <h1 className="logo">Lì Xì May Mắn</h1>
    <p className="sub">Xuân Đinh Mùi 2027 · Bốc thăm nhận lộc đầu năm</p>
    <div className="card"><h3>Tôi là chủ phòng</h3><p>Tạo phòng, cài quà và chia sẻ mã QR cho mọi người.</p>
      <button className="btn" onClick={create}>Tạo phòng mới</button></div>
    <div className="card"><h3>Tôi là người chơi</h3><p>Nhập mã phòng của chủ phòng.</p>
      <input className="inp code" maxLength={5} placeholder="VD: K7P2X" value={join} onChange={(e) => setJoin(e.target.value.toUpperCase())} />
      <button className="btn" disabled={join.length < 5} onClick={() => (location.hash = `/play/${join}`)}>Vào phòng</button></div>
  </main>);
}

/* ---------- Host ---------- */
function Setup({ id, room, locked }) {
  const P = room.prizes || {};
  const [c, setC] = useState({ label: "", qty: 1, special: false, img: "" });
  const setD = (v, q) => { q = Math.max(0, q); const o = P["d" + v]; if (!o && !q) return;
    set(ref(db, `rooms/${id}/prizes/d${v}`), { id: "d" + v, label: fmt(v), value: v, qty: q, left: Math.max(0, (o?.left || 0) + q - (o?.qty || 0)), special: false }); };
  const chQty = (p, q) => { q = Math.max(0, q); update(ref(db, `rooms/${id}/prizes/${p.id}`), { qty: q, left: Math.max(0, p.left + q - p.qty) }); };
  const add = () => { if (!c.label.trim()) return; const pid = uid();
    set(ref(db, `rooms/${id}/prizes/${pid}`), { id: pid, label: c.label.trim(), value: 0, qty: +c.qty || 1, left: +c.qty || 1, special: c.special, img: c.img });
    setC({ label: "", qty: 1, special: false, img: "" }); };
  const Step = ({ val, on }) => (<div className="step"><button onClick={() => on(val - 1)}>−</button><span>{val}</span><button onClick={() => on(val + 1)}>+</button></div>);
  return (<fieldset className="stack lock" disabled={locked}>
    {locked && <p className="lockMsg">🔒 Phòng đang diễn ra. Bấm "Tạm dừng" để chỉnh sửa.</p>}
    <div className="card"><h3>Lì xì tiền mặt</h3>
      {DENOMS.map((d) => (<div className="row" key={d.v}><div className="mini"><Note v={d.v} /></div><b>{fmt(d.v)}đ</b>
        <Step val={P["d" + d.v]?.qty || 0} on={(q) => setD(d.v, q)} /></div>))}</div>
    <div className="card"><h3>Phần thưởng khác</h3>
      {Object.values(P).filter((p) => !p.value).map((p) => (<div className="row" key={p.id}>
        <div className="mini round">{p.img ? <img src={p.img} alt="" /> : "🎁"}</div><b>{p.label}{p.special && " ⭐"}</b>
        <Step val={p.qty} on={(q) => chQty(p, q)} />
        <button className="x" onClick={() => update(ref(db, `rooms/${id}/prizes/${p.id}`), { special: !p.special })} title="Đặc biệt">{p.special ? "⭐" : "☆"}</button>
        <button className="x" onClick={() => set(ref(db, `rooms/${id}/prizes/${p.id}`), null)}>✕</button></div>))}
      <input className="inp" placeholder="Tên phần thưởng (VD: Vàng 1 chỉ)" value={c.label} onChange={(e) => setC({ ...c, label: e.target.value })} />
      <div className="row"><span>Số lượng</span><Step val={c.qty} on={(q) => setC({ ...c, qty: Math.max(1, q) })} />
        <label className="file">{c.img ? "Đã chọn ảnh ✓" : "Chọn ảnh"}<input type="file" accept="image/*" hidden onChange={async (e) => e.target.files[0] && setC({ ...c, img: await resize(e.target.files[0]) })} /></label></div>
      <label className="chk"><input type="checkbox" checked={c.special} onChange={(e) => setC({ ...c, special: e.target.checked })} /> ⭐ Phần thưởng đặc biệt (hiển thị nổi bật nhất)</label>
      <button className="btn" onClick={add}>Thêm phần thưởng</button></div>
    <div className="card"><h3>Số lượt quay mỗi người</h3><Step val={room.spins || 1} on={(v) => update(ref(db, `rooms/${id}`), { spins: Math.max(1, v) })} /></div>
  </fieldset>);
}
function ProxySpin({ id, room, st }) {
  const [open, setOpen] = useState(false), [slices, setSlices] = useState([]), [name, setName] = useState("");
  const [rot, setRot] = useState(0), [busy, setBusy] = useState(false), [res, setRes] = useState(null), [hk, setHk] = useState(null), [err, setErr] = useState("");
  useEffect(() => { // dọn lượt quay hộ bị dở dang (ví dụ lỡ tải lại trang giữa chừng)
    Object.entries(room.history || {}).forEach(([k, h]) => { if (h.byHost && h.revealed === false) update(ref(db, `rooms/${id}/history/${k}`), { revealed: true }); });
  }, []);
  const avail = list(room.prizes).filter((p) => p.left > 0);
  const can = (st === "open" || st === "paused") && avail.length > 0;
  const done = Object.values(room.history || {}).filter((h) => h.byHost && h.revealed !== false).sort((a, b) => b.at - a.at);
  const start = () => { setSlices(avail); setName(""); setRes(null); setErr(""); setOpen(true); };
  const spin = async () => {
    setBusy(true); setErr("");
    const sl = slices, won = await claim(id, true);
    if (!won) { setBusy(false); setErr("Đã hết quà."); return; }
    setHk(push(ref(db, `rooms/${id}/history`), { pid: "host", name: name.trim(), label: won.label, value: won.value || 0, prizeId: won.id, special: !!won.special, byHost: true, revealed: false, at: Date.now() }).key);
    setRot((r) => nextRot(r, sl, won));
    setTimeout(() => { setRes(won); setBusy(false); }, 5300);
  };
  const next = (keepOpen) => {
    if (hk) update(ref(db, `rooms/${id}/history/${hk}`), { revealed: true });
    setHk(null); setRes(null); setName(""); setSlices(avail); setOpen(keepOpen);
  };
  return (<div className="stack">
    <div className="card"><h3>Quay hộ người chơi</h3>
      <p>Dành cho người không có điện thoại: bấm Quay ngay, nhập tên rồi quay. Kết quả được ghi vào Lịch sử và tự trừ phần thưởng.</p>
      <button className="btn big" disabled={!can} onClick={start}>🎡 Quay ngay</button>
      {!can && <small>{st === "waiting" ? "Hãy bấm ▶ Bắt đầu ở thanh trên trước." : st === "ended" ? "Phòng đã kết thúc." : "Đã hết phần thưởng."}</small>}</div>
    <div className="card"><h3>Đã quay hộ ({done.length})</h3>
      {!done.length && <p>Chưa có ai.</p>}
      {done.map((h, i) => <div className="row" key={i}><b>{h.name}</b><span className="tag">{h.label}</span></div>)}</div>
    {open && <Modal onClose={() => !busy && !res && setOpen(false)}>
      {!res ? (<>
        <h2 className="logo sm">Quay hộ</h2>
        {slices.length ? (<>
          <input className="inp" autoFocus placeholder="Nhập tên người chơi" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
          <Wheel slices={slices} rot={rot} spinning={busy} />
          {err && <p className="err">{err}</p>}
          <button className="btn big" disabled={busy || !name.trim()} onClick={spin}>{busy ? "Đang quay…" : "QUAY!"}</button>
        </>) : <p className="empty">Đã hết phần thưởng 🎊</p>}
        {!busy && <button className="link" onClick={() => setOpen(false)}>Đóng</button>}
      </>) : (<Win name={name} prize={res}>
        <button className="btn big" onClick={() => next(true)}>Quay cho người tiếp theo</button>
        <button className="link" onClick={() => next(false)}>Xong</button>
      </Win>)}
    </Modal>}
  </div>);
}
function Host({ id }) {
  const room = useRoom(id);
  const [tab, setTab] = useState("setup");
  if (room === undefined) return <p className="wrap">Đang tải…</p>;
  if (room === null) return <main className="wrap narrow"><p className="empty">Không tìm thấy phòng {id}.</p><a className="btn" href="#/">Về trang chủ</a></main>;
  if (room.hostId !== me("hostId")) return <main className="wrap narrow"><p className="empty">Bạn không phải chủ phòng này.</p><a className="btn" href={`#/play/${id}`}>Vào chơi</a></main>;
  const st = room.status || "open";
  const setSt = (s) => update(ref(db, `rooms/${id}`), { status: s });
  const url = `${location.origin}${location.pathname}#/play/${id}`;
  const ps = list(room.prizes), hist = Object.values(room.history || {}).sort((a, b) => b.at - a.at);
  const left = ps.reduce((s, p) => s + p.left, 0), tot = ps.reduce((s, p) => s + p.qty, 0);
  return (<main className="wrap">
    <header className="hostHead card">
      <div className="qr"><QRCodeSVG value={url} size={116} bgColor="#fff3d6" fgColor="#7a0012" /></div>
      <div><small>Mã phòng</small><div className="roomId">{id}</div>
        <button className="btn sm" onClick={() => navigator.clipboard?.writeText(url)}>Sao chép link</button></div>
    </header>
    <div className={`ctrl ${st}`}><span className="pill">{{ waiting: "Chờ bắt đầu", open: "Đang diễn ra", paused: "Tạm dừng", ended: "Đã kết thúc" }[st]}</span>
      {st === "waiting" && <button className="btn sm" disabled={!tot} onClick={() => setSt("open")}>▶ Bắt đầu</button>}
      {st === "open" && <button className="btn sm" onClick={() => setSt("paused")}>⏸ Tạm dừng</button>}
      {st === "paused" && <button className="btn sm" onClick={() => setSt("open")}>▶ Tiếp tục</button>}
      {(st === "open" || st === "paused") && <button className="btn sm stop" onClick={() => window.confirm("Kết thúc chương trình? Người chơi sẽ không quay được nữa.") && setSt("ended")}>⏹ Kết thúc</button>}
      {st === "ended" && <button className="btn sm" onClick={() => setSt("paused")}>↻ Mở lại</button>}
      {st === "waiting" && <small className="hint">Người chơi chỉ vào được sau khi bạn bấm Bắt đầu.</small>}
    </div>
    <nav className="tabs">{[["setup", "Thiết lập"], ["board", "Bảng thưởng"], ["proxy", "Quay hộ"], ["hist", "Lịch sử"], ["left", "Còn lại"]].map(([k, t]) => (
      <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}</button>))}</nav>
    {tab === "setup" && <Setup id={id} room={room} locked={st === "open"} />}
    {tab === "board" && <Board prizes={room.prizes} seed={id} />}
    {tab === "proxy" && <ProxySpin id={id} room={room} st={st} />}
    {tab === "hist" && <div className="card"><h3>{hist.length} lượt đã quay</h3>
      {!hist.length && <p>Chưa có ai quay.</p>}
      {hist.map((h, i) => (<div className="row" key={i}><b>{h.name}{h.byHost && " (hộ)"}</b><span className="grow">nhận được</span><span className="tag">{h.revealed === false ? "Đang quay…" : h.label}</span>
        <small>{new Date(h.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</small></div>))}</div>}
    {tab === "left" && <div className="card"><h3>Còn {left}/{tot} phần thưởng</h3>
      {ps.map((p) => (<div className="bar" key={p.id}><div><b>{p.label}{p.special && " ⭐"}</b><span>{p.left}/{p.qty}</span></div>
        <i style={{ width: `${p.qty ? (p.left / p.qty) * 100 : 0}%` }} /></div>))}</div>}
  </main>);
}

/* ---------- Người chơi ---------- */
function Player({ id }) {
  const room = useRoom(id);
  const pid = me("playerId");
  const [name, setName] = useState(localStorage.getItem("name") || "");
  const [draft, setDraft] = useState("");
  const [slices, setSlices] = useState(null), [snap, setSnap] = useState(null), [rot, setRot] = useState(0), [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null), [hkey, setHkey] = useState(null), [err, setErr] = useState("");
  if (room === undefined) return <p className="wrap">Đang tải…</p>;
  if (room === null) return <main className="wrap narrow"><p className="empty">Không có phòng {id}. Kiểm tra lại mã nhé.</p><a className="btn" href="#/">Về trang chủ</a></main>;
  if (!name) return (<main className="wrap narrow"><h1 className="logo">Chào mừng năm mới!</h1>
    <div className="card"><h3>Bạn tên là gì?</h3>
      <input className="inp" autoFocus placeholder="Nhập tên của bạn" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button className="btn" disabled={!draft.trim()} onClick={() => { localStorage.setItem("name", draft.trim()); setName(draft.trim()); }}>Vào phòng {id}</button></div></main>);

  const st = room.status || "open";
  const mine = Object.entries(room.history || {}).filter(([, h]) => h.pid === pid).map(([k, h]) => ({ ...h, k }));
  const got = mine.filter((h) => h.revealed !== false);
  const pend = mine.find((h) => h.revealed === false);
  const avail = list(room.prizes).filter((p) => p.left > 0);
  const canSpin = st === "open" && mine.length < (room.spins || 1) && avail.length > 0;
  let winPrize = null;
  if (!busy) winPrize = result || (pend && !slices ? room.prizes?.[pend.prizeId] || { label: pend.label, value: pend.value } : null);
  const stMsg = st === "ended" ? "Chương trình đã kết thúc." : "Chủ phòng đang tạm dừng. Vui lòng đợi nhé!";
  const close = () => { setSlices(null); setSnap(null); setErr(""); };
  const collect = () => {
    const k = hkey || pend?.k;
    if (k) update(ref(db, `rooms/${id}/history/${k}`), { revealed: true });
    setResult(null); setHkey(null); close();
  };
  const spin = async () => {
    setBusy(true); setErr("");
    const sl = slices, won = await claim(id);
    if (won === "closed") { setBusy(false); setErr(stMsg); return; }
    if (!won) { setBusy(false); setErr("Rất tiếc, đã hết quà."); return; }
    setHkey(push(ref(db, `rooms/${id}/history`), { pid, name, label: won.label, value: won.value || 0, prizeId: won.id, special: !!won.special, revealed: false, at: Date.now() }).key);
    setRot((r) => nextRot(r, sl, won));
    setTimeout(() => { setResult(won); setBusy(false); }, 5300);
  };
  const head = <header className="hi"><h1 className="logo sm">Lì Xì May Mắn</h1><p>Xin chào <b>{name}</b> · Phòng {id}</p></header>;
  const mineBox = !!got.length && <div className="card mineBox"><h3>Bạn đã nhận</h3>{got.map((h) => <span className="tag" key={h.k}>{h.label}</span>)}</div>;
  const modal = (slices || winPrize) && (<Modal onClose={() => !busy && !winPrize && close()}>
    {!winPrize ? (<>
      <h2 className="logo sm">Vòng quay may mắn</h2>
      <Wheel slices={slices} rot={rot} spinning={busy} />
      {(err || st !== "open") && <p className="err">{err || stMsg}</p>}
      <button className="btn big" disabled={busy || st !== "open"} onClick={spin}>{busy ? "Đang quay…" : "QUAY!"}</button>
      {!busy && <button className="link" onClick={close}>Đóng</button>}
    </>) : (<Win name={name} prize={winPrize}><button className="btn big" onClick={collect}>Nhận lộc 🧧</button></Win>)}
  </Modal>);

  if (st === "waiting") return (<main className="wrap narrow">{head}
    <div className="card wait"><h3>Đang chờ chủ phòng bắt đầu…</h3><p>Phòng sẽ tự mở khi chủ phòng bấm Bắt đầu, bạn không cần tải lại trang.</p><div className="spinner">🧧</div></div></main>);
  if (st === "ended") return (<main className="wrap narrow">{head}
    <div className="card wait"><h3>Chương trình đã kết thúc 🎊</h3><p>Cảm ơn bạn đã tham gia. Chúc bạn năm mới vạn sự như ý!</p></div>{mineBox}{modal}</main>);
  return (<main className="wrap">{head}
    <Board prizes={snap || room.prizes} seed={id} />{mineBox}
    <div className="dock">{canSpin
      ? <button className="btn big" onClick={() => { setSnap(room.prizes); setSlices(avail); setResult(null); setErr(""); }}>🎡 Quay lì xì</button>
      : <div className="note2">{st === "paused" ? "⏸ Chủ phòng đang tạm dừng, bạn đợi chút nhé" : avail.length ? "Bạn đã dùng hết lượt quay 🧧" : "Đã hết phần thưởng"}</div>}</div>
    {modal}
  </main>);
}

export default function App() {
  const { kind, id } = useRoute();
  return (<><Decor />
    {kind === "host" && id ? <Host id={id} key={id} /> : kind === "play" && id ? <Player id={id} key={id} /> : <Home />}
    <footer className="foot">Chúc Mừng Năm Mới · Vạn Sự Như Ý 🌸</footer></>);
}