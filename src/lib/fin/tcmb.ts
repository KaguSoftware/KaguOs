/** TCMB (Turkish central bank) daily bulletin URL + XML parsing. Pure, no I/O. */
import { formatScaled, parseDecimal, roundDiv } from "./money";
import { isoToDayNumber } from "./fx";

export type TcmbRate = {
  currency: string;
  /** TRY per ONE unit of currency, 6 dp (already divided by `unit`). null when TCMB left it empty. */
  forexBuying: string | null;
  forexSelling: string | null;
  /** The Unit TCMB quoted the raw rate for (1, or 100 for JPY). */
  unit: number;
};

export type TcmbBulletin = { bulletinDate: string; rates: TcmbRate[] };

/** today.xml, or the archive file https://www.tcmb.gov.tr/kurlar/YYYYMM/DDMMYYYY.xml for an ISO date. */
export function tcmbUrl(date?: string): string {
  if (date === undefined) return "https://www.tcmb.gov.tr/kurlar/today.xml";
  isoToDayNumber(date); // validates
  const [y, m, d] = date.split("-");
  return `https://www.tcmb.gov.tr/kurlar/${y}${m}/${d}${m}${y}.xml`;
}

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return m ? m[1] : null;
}

function tag(body: string, name: string): string | null {
  const m = new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`).exec(body);
  return m ? m[1] : null;
}

/** "34.1234" / unit 100 -> "0.341234", via BigInt, rounded half away from zero to 6 dp. */
function perUnit(raw: string | null, unit: number): string | null {
  if (raw === null || raw.trim() === "") return null;
  const { digits, scale } = parseDecimal(raw, 12);
  const micro = roundDiv(digits * BigInt(1000000), BigInt(10) ** BigInt(scale) * BigInt(unit));
  return formatScaled(micro, 6);
}

/** Parse a TCMB bulletin (today.xml or an archive file). Throws RangeError if no bulletin date is found. */
export function parseTcmbXml(xml: string): TcmbBulletin {
  const head = /<Tarih_Date\b([^>]*)>/.exec(xml);
  if (!head) throw new RangeError("Not a TCMB bulletin: <Tarih_Date> missing");
  let bulletinDate: string | null = null;
  const en = attr(head[1], "Date"); // MM/DD/YYYY
  const tr = attr(head[1], "Tarih"); // DD.MM.YYYY
  let m = en ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(en) : null;
  if (m) bulletinDate = `${m[3]}-${m[1]}-${m[2]}`;
  else {
    m = tr ? /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(tr) : null;
    if (m) bulletinDate = `${m[3]}-${m[2]}-${m[1]}`;
  }
  if (!bulletinDate) throw new RangeError("TCMB bulletin date could not be read");
  isoToDayNumber(bulletinDate);

  const rates: TcmbRate[] = [];
  const re = /<Currency\b([^>]*)>([\s\S]*?)<\/Currency>/g;
  let c: RegExpExecArray | null;
  while ((c = re.exec(xml))) {
    const code = attr(c[1], "CurrencyCode") ?? attr(c[1], "Kod");
    if (!code) continue;
    const unitRaw = tag(c[2], "Unit");
    const unit = unitRaw && /^\d+$/.test(unitRaw) && Number(unitRaw) > 0 ? Number(unitRaw) : 1;
    rates.push({
      currency: code.toUpperCase(),
      forexBuying: perUnit(tag(c[2], "ForexBuying"), unit),
      forexSelling: perUnit(tag(c[2], "ForexSelling"), unit),
      unit,
    });
  }
  return { bulletinDate, rates };
}
