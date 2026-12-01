export const BLOCKS = [
  { type: "date_picker", label: "Date picker", letter: "D", color: "#F5A524", group: "Input" },
  { type: "trigger", label: "Incoming Message", letter: "I", color: "#F5A524", group: "Trigger", unique: true },
  { key: "trigger_form", type: "trigger", preset: { type: "form" }, label: "Incoming Form", letter: "I", color: "#3B82F6", group: "Trigger", unique: true },
  { type: "ai_knowledge", label: "AI Knowledge", letter: "K", color: "#3B82F6", group: "AI" },
  { type: "greeting", label: "Greeting", letter: "G", color: "#F5A524", group: "Pesan" },
  { type: "send_text", label: "Send message", letter: "S", color: "#F5A524", group: "Pesan" },
  { type: "send_wa_artist", label: "Send WhatsApp to artist", letter: "S", color: "#F87171", group: "Pesan" },
  { type: "send_wa_client", label: "Send WhatsApp to client", letter: "S", color: "#F87171", group: "Pesan" },
  { type: "send_wa_assistant", label: "Send WhatsApp to assistant", letter: "S", color: "#F87171", group: "Pesan" },
  { type: "ask_question", label: "Ask question", letter: "A", color: "#3B82F6", group: "Input" },
  { type: "buttons", label: "Buttons", letter: "B", color: "#3B82F6", group: "Input" },
  { type: "form", label: "Form", letter: "F", color: "#3B82F6", group: "Input" },
  { type: "check_calendar", label: "Check calendar", letter: "C", color: "#F87171", group: "Kalender", branches: ["yes", "no"] },
  { type: "offer_package", label: "Offer package", letter: "O", color: "#F87171", group: "Penjualan" },
  { type: "condition", label: "Condition", letter: "C", color: "#22C55E", group: "Logika", branches: ["yes", "no"] },
  { type: "negotiate", label: "Negotiate", letter: "N", color: "#22C55E", group: "Penjualan", branches: ["yes", "no"] },
  { type: "handoff", label: "Hand over", letter: "H", color: "#FB923C", group: "Tim" },
  { type: "create_event", label: "Booking ready", letter: "B", color: "#FB923C", group: "Kalender" },
  { type: "send_ratecard", label: "Rate Card", letter: "R", color: "#F87171", group: "Penjualan" },
  { type: "send_image", label: "Send image", letter: "G", color: "#F5A524", group: "Pesan" },
  { type: "send_document", label: "Send document", letter: "D", color: "#F5A524", group: "Pesan" },
  { type: "ai_reply", label: "AI reply", letter: "A", color: "#3B82F6", group: "AI" },
  { type: "delay", label: "Delay", letter: "W", color: "#22C55E", group: "Logika" },
  { type: "set_tag", label: "Set tag", letter: "T", color: "#22C55E", group: "Logika" },
  { type: "call_webhook", label: "Call webhook", letter: "W", color: "#3B82F6", group: "Integrasi" },
  { type: "assign_agent", label: "Assign agent", letter: "A", color: "#FB923C", group: "Tim" },
  { type: "stop", label: "Stop", letter: "X", color: "#94A3B8", group: "Logika" },
];

export const GROUPS = [...new Set(BLOCKS.map((b) => b.group))];
export const BLOCK = Object.fromEntries(BLOCKS.filter((b) => !b.key).map((b) => [b.type, b]));
export const BRANCH_LABEL = { yes: "Ya", no: "Tidak" };
export const BRANCH_HINT = { condition: { yes: "Terpenuhi", no: "Tidak" }, check_calendar: { yes: "Tanggal kosong", no: "Penuh / tak ada tanggal" }, negotiate: { yes: "Deal", no: "Tidak deal" } };
export const buttonOpts = (p = {}) => (p.options || []).filter((o) => o && o.trim());

export function summary(type, p = {}) {
  switch (type) {
    case "trigger": return p.type === "incoming_message" ? "Setiap pesan masuk" : p.type === "form" ? "Form masuk via API" : `Keyword: ${p.keywords || "-"}`;
    case "greeting": case "ask_question": case "date_picker": case "send_wa_client": return (p.text || "").slice(0, 70) || "Teks belum diisi";
    case "send_wa_artist": case "send_wa_assistant": return `${p.phone || "nomor?"}: ${(p.text || "").slice(0, 50)}`;
    case "buttons": return `${buttonOpts(p).length} pilihan`;
    case "offer_package": return `${buttonOpts(p).length} paket`;
    case "form": return `${(p.fields || []).length} isian`;
    case "negotiate": return p.min_price ? `Min ${p.min_price}` : "Negosiasi harga dengan AI";
    case "send_text": return (p.text || "").slice(0, 70) + ((p.options || []).filter(Boolean).length ? ` [+${p.options.filter(Boolean).length} menu]` : "");
    case "send_image": case "send_document": return p.url || "URL belum diisi";
    case "condition": return p.type === "business_hours" ? `Jam kerja ${p.start || "08:00"}–${p.end || "17:00"}` : `${p.type === "has_tag" ? "Tag" : "Kata"}: ${p.value || "-"}`;
    case "delay": return `${p.seconds ?? 5} detik`;
    case "set_tag": return p.tag || "-";
    case "ai_knowledge": return `${(p.text || "").length} karakter · ${p.mode === "general" ? "Knowledge + umum" : "Hanya knowledge"}`;
    case "check_calendar": return `Cek ${p.calendar_name || "kalender utama"}`;
    case "create_event": return p.title || "Booking {{name}}";
    case "send_ratecard": return p.spreadsheet_name ? `${p.spreadsheet_name}${p.tab ? ` / ${p.tab}` : ""}` : "File belum dipilih";
    case "call_webhook": return p.url || "-";
    case "handoff": return p.text || "Serahkan ke agen";
    default: return "";
  }
}

let n = 0;
const id = () => `n${Date.now().toString(36)}${(n++).toString(36)}`;
const node = (type, x, y, params = {}) => ({ id: id(), type: "block", position: { x, y }, data: { type, label: BLOCK[type].label, params } });
const edge = (a, b, h) => ({ id: `e${a.id}-${b.id}-${h || ""}`, source: a.id, target: b.id, sourceHandle: h || null, label: h ? BRANCH_LABEL[h] : undefined });

export function starterFlow() {
  return { nodes: [node("trigger", 250, 40, { type: "keyword", keywords: "halo, info", match: "contains" })], edges: [] };
}

function bookingFlow(ratecard) {
  const t = node("trigger", 260, 0, { type: "keyword", keywords: "booking, jadwal, tanggal, harga", match: "contains" });
  const g = node("send_text", 260, 130, { text: "Halo {{name}}, terima kasih sudah menghubungi kami!" });
  const r = node("send_ratecard", 260, 260, { intro: "Berikut ratecard kami:", ...ratecard });
  const c = node("check_calendar", 260, 390);
  const ok = node("send_text", 60, 530, { text: "Tanggal tersebut masih tersedia. Kami tandai untuk Anda ya." });
  const ev = node("create_event", 60, 660, { title: "Booking {{name}} (+{{phone}})" });
  const h = node("handoff", 60, 790, { text: "Tim kami akan segera mengonfirmasi detail booking." });
  const no = node("send_text", 460, 530, { text: "Mohon maaf, tanggal tersebut penuh atau belum terbaca. Kirim tanggal dengan format 25/12/2026 ya." });
  const s = node("stop", 460, 660);
  return { nodes: [t, g, r, c, ok, ev, h, no, s], edges: [edge(t, g), edge(g, r), edge(r, c), edge(c, ok, "yes"), edge(ok, ev), edge(ev, h), edge(c, no, "no"), edge(no, s)] };
}

function hoursFlow() {
  const t = node("trigger", 260, 0, { type: "incoming_message", keywords: "", match: "contains" });
  const c = node("condition", 260, 130, { type: "business_hours", start: "08:00", end: "17:00", days: [1, 2, 3, 4, 5] });
  const a = node("ai_reply", 60, 270);
  const o = node("send_text", 460, 270, { text: "Terima kasih, pesan Anda kami terima. Kami akan membalas pada jam kerja (Senin–Jumat 08.00–17.00)." });
  const s = node("stop", 460, 400);
  return { nodes: [t, c, a, o, s], edges: [edge(t, c), edge(c, a, "yes"), edge(c, o, "no"), edge(o, s)] };
}

export const TEMPLATES = [
  { key: "booking", name: "Booking Artis / Host", desc: "Sapa klien, kirim ratecard, cek tanggal di kalender, buat booking lalu serahkan ke agen", tags: ["Rate Card", "Check calendar", "Booking ready", "Hand over"], build: bookingFlow },
  { key: "hours", name: "CS Jam Kerja", desc: "AI membalas di jam kerja, di luar jam kerja kirim pesan otomatis", tags: ["Condition", "AI reply", "Send message"], build: hoursFlow },
];

export function tidy(nodes, edges) {
  const start = nodes.find((x) => x.data.type === "trigger") || nodes[0];
  if (!start) return nodes;
  const depth = { [start.id]: 0 };
  const queue = [start.id];
  while (queue.length) {
    const cur = queue.shift();
    edges.filter((e) => e.source === cur).forEach((e) => {
      if (depth[e.target] === undefined) { depth[e.target] = depth[cur] + 1; queue.push(e.target); }
    });
  }
  const rows = {};
  return nodes.map((x) => {
    const d = depth[x.id] ?? Math.max(0, ...Object.values(depth)) + 1;
    rows[d] = (rows[d] || 0) + 1;
    return { ...x, position: { x: 60 + (rows[d] - 1) * 280, y: d * 140 } };
  });
}
