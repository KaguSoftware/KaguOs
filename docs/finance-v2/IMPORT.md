# Finance CSV import: KaguOS format

Upload at Finance > Transactions > Import. A file whose header is exactly the 15 columns below (case-insensitive, trimmed, any order) skips column mapping and goes straight to a preview. Any other file is treated as a bank statement and mapped by hand, as before. Template: `/finance-import-template.csv`.

```
date,vendor,description,amount,currency,direction,category,type,interval,next_charge,receipt_number,invoice_number,payment_method,source_account,notes
```

| Column | Rule |
| --- | --- |
| date | `YYYY-MM-DD` or `DD.MM.YYYY`. Invalid is a row error. |
| vendor | Matched to an existing counterparty by name (case-insensitive). No match: the import creates it (`vendor` for out, `client` for in, source `import`). |
| description | Free text; falls back to the vendor. |
| amount | `.` decimal, no thousands separator, at most 2 decimals (`1234.56`, `17000`, `20`). Exact, never floats. Negative with empty direction means out (stored as the absolute value). |
| currency | 3-letter code, uppercased. Blank means TRY. TCMB rates apply as usual. |
| direction | `in`, `out`, `income`, `expense` (any case). `transfer` is not supported. Required unless the amount is negative. |
| category | Name or slug of an existing category whose kind fits the direction (in: income/equity, out: expense/equity). No match: left empty, row shows a warning. Categories are never created. |
| type | Blank, `one_off`, `one-off`, `single`: a transaction only. `recurring` or `subscription`: the transaction plus an active recurring rule. |
| interval | For recurring rows: `monthly`, `yearly`, `quarterly` (custom, every 3 months), `every N months`. Unknown is a row error. |
| next_charge | Date of the next charge for the rule. Blank: computed from the row date. The rule never auto-posts. |
| receipt_number, invoice_number, payment_method, notes | Stored on the transaction. Trimmed, empty is null, capped at 200 characters (notes 1000). |
| source_account | Account name (case-insensitive, not archived). Blank: the first account in the row's currency, else the first TRY account. None available is a row error. |

A recurring row does not create a second rule when an active rule already has the same counterparty (or description), amount, currency and interval; the preview shows "recurring rule exists".

## De-duplication

Every row gets a key, stored (hashed) in `fin_transactions.import_hash`:

- With a receipt number: `rcpt:` + receipt number, trimmed and uppercased.
- Otherwise: `dvac:` + `date|vendor|amount_minor|currency`, vendor lowercased with whitespace collapsed, amount in minor units (kuruş/cents).

`import_hash` is the 16-hex-character FNV-1a 64-bit hash of that key (deterministic, not cryptographic). A row is skipped when its hash already exists in KaguOS or its key appeared earlier in the same file. The preview labels each row ready, warning, duplicate (in KaguOS), duplicate (earlier in file) or error with the reason; only ready and warning rows are imported. The server re-maps and re-checks every row; it never trusts the preview.
