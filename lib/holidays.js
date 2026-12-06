/* Feriados: nacionais (fixos e móveis) + pontos facultativos escolhidos + datas da cidade/estado
   cadastradas no painel (Horário de funcionamento). Tudo no fuso de São Paulo. */

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
const key = (d) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const plus = (d, n) => new Date(d.getTime() + n * 86400000);

const NATIONAL = {
  "01-01": "Confraternização Universal", "04-21": "Tiradentes", "05-01": "Dia do Trabalho", "09-07": "Independência do Brasil",
  "10-12": "Nossa Senhora Aparecida", "11-02": "Finados", "11-15": "Proclamação da República", "11-20": "Dia da Consciência Negra", "12-25": "Natal",
};

/* lista "dd/mm Nome" (uma por linha) → { "mm-dd": nome } */
export function parseCustom(text) {
  const out = {};
  String(text || "").split("\n").forEach((l) => {
    const m = l.trim().match(/^(\d{1,2})\/(\d{1,2})\s*[-–—:]?\s*(.*)$/);
    if (m) out[`${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`] = m[3].trim() || "Feriado";
  });
  return out;
}

/* { "mm-dd": nome } dos dias sem atendimento no ano */
export function holidaysOf(year, hol = {}) {
  const e = easter(year);
  const list = { ...NATIONAL, [key(plus(e, -2))]: "Sexta-feira Santa" };
  if (hol.carnaval !== false) { list[key(plus(e, -48))] = "Carnaval"; list[key(plus(e, -47))] = "Carnaval"; }
  if (hol.corpus !== false) list[key(plus(e, 60))] = "Corpus Christi";
  return { ...list, ...parseCustom(hol.custom) };
}

/* data de hoje em São Paulo → { y, k: "mm-dd", wd: 0..6, t: "HH:MM" } */
export function nowSP(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return { y: Number(g("year")), k: `${g("month")}-${g("day")}`, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")), t: `${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}` };
}

export function holidayToday(hol, now) {
  const n = nowSP(now);
  return holidaysOf(n.y, hol)[n.k] || "";
}
