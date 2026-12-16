import { describe, expect, it } from "vitest";
import { parseTcmbXml, tcmbUrl } from "../tcmb";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="isokur.xsl"?>
<Tarih_Date Tarih="14.12.2026" Date="12/14/2026"  Bulten_No="2026/236" >
  <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD">
    <Unit>1</Unit>
    <Isim>ABD DOLARI</Isim>
    <CurrencyName>US DOLLAR</CurrencyName>
    <ForexBuying>34.1234</ForexBuying>
    <ForexSelling>34.1851</ForexSelling>
    <BanknoteBuying>34.1000</BanknoteBuying>
    <BanknoteSelling>34.2000</BanknoteSelling>
    <CrossRateUSD/>
    <CrossRateOther/>
  </Currency>
  <Currency CrossOrder="9" Kod="EUR" CurrencyCode="EUR">
    <Unit>1</Unit>
    <Isim>EURO</Isim>
    <CurrencyName>EURO</CurrencyName>
    <ForexBuying>37.5000</ForexBuying>
    <ForexSelling>37.5500</ForexSelling>
  </Currency>
  <Currency CrossOrder="14" Kod="JPY" CurrencyCode="JPY">
    <Unit>100</Unit>
    <Isim>JAPON YENI</Isim>
    <CurrencyName>JAPANESE YEN</CurrencyName>
    <ForexBuying>22.3456</ForexBuying>
    <ForexSelling>22.3865</ForexSelling>
  </Currency>
  <Currency CrossOrder="" Kod="XDR" CurrencyCode="XDR">
    <Unit>1</Unit>
    <Isim>ÖZEL ÇEKME HAKKI</Isim>
    <CurrencyName>SDR</CurrencyName>
    <ForexBuying/>
    <ForexSelling/>
  </Currency>
  <Currency CrossOrder="3" Kod="BAD" CurrencyCode="BAD">
    <Unit>1</Unit>
    <ForexBuying></ForexBuying>
    <ForexSelling>1.5</ForexSelling>
  </Currency>
</Tarih_Date>`;

describe("tcmbUrl", () => {
  it("today.xml when no date", () => {
    expect(tcmbUrl()).toBe("https://www.tcmb.gov.tr/kurlar/today.xml");
    expect(tcmbUrl(undefined)).toBe("https://www.tcmb.gov.tr/kurlar/today.xml");
  });
  it("archive path", () => {
    expect(tcmbUrl("2026-12-14")).toBe("https://www.tcmb.gov.tr/kurlar/202612/14122026.xml");
    expect(tcmbUrl("2026-01-05")).toBe("https://www.tcmb.gov.tr/kurlar/202601/05012026.xml");
  });
  it("rejects invalid dates", () => {
    expect(() => tcmbUrl("14.12.2026")).toThrow(RangeError);
  });
});

describe("parseTcmbXml", () => {
  const b = parseTcmbXml(XML);
  const by = Object.fromEntries(b.rates.map((r) => [r.currency, r]));
  it("reads the bulletin date as ISO", () => {
    expect(b.bulletinDate).toBe("2026-12-14");
  });
  it("reads buying/selling to 6 dp", () => {
    expect(by.USD).toEqual({ currency: "USD", forexBuying: "34.123400", forexSelling: "34.185100", unit: 1 });
    expect(by.EUR.forexBuying).toBe("37.500000");
  });
  it("divides Unit 100 (JPY) by unit with BigInt math", () => {
    expect(by.JPY.unit).toBe(100);
    expect(by.JPY.forexBuying).toBe("0.223456");
    expect(by.JPY.forexSelling).toBe("0.223865");
  });
  it("empty ForexBuying/Selling -> null (self-closing and empty element)", () => {
    expect(by.XDR.forexBuying).toBeNull();
    expect(by.XDR.forexSelling).toBeNull();
    expect(by.BAD.forexBuying).toBeNull();
    expect(by.BAD.forexSelling).toBe("1.500000");
  });
  it("returns every currency", () => {
    expect(b.rates.map((r) => r.currency)).toEqual(["USD", "EUR", "JPY", "XDR", "BAD"]);
  });
  it("falls back to the Tarih attribute", () => {
    const x = `<Tarih_Date Tarih="03.01.2026"><Currency CurrencyCode="USD"><Unit>1</Unit><ForexBuying>1</ForexBuying></Currency></Tarih_Date>`;
    expect(parseTcmbXml(x).bulletinDate).toBe("2026-01-03");
  });
  it("rounds an over-precise rate half away from zero", () => {
    const x = `<Tarih_Date Date="01/02/2026"><Currency CurrencyCode="USD"><Unit>1</Unit><ForexBuying>1.2345675</ForexBuying></Currency></Tarih_Date>`;
    expect(parseTcmbXml(x).rates[0].forexBuying).toBe("1.234568");
  });
  it("throws on non-bulletin input", () => {
    expect(() => parseTcmbXml("<html></html>")).toThrow(RangeError);
  });
});
