# Authoritative Calculation & Safe Formula Engine

Implemented in [calculation.service.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/modules/calculations/calculation.service.ts).

## Features
- **Decimal Arithmetic:** Uses `decimal.js` (`precision: 28, ROUND_HALF_UP`) across all line items, discounts, taxes, rounding, and grand totals.
- **Indian GST Logic:**
  - Intra-state (`companyStateCode === placeOfSupplyCode`): Splits tax 50/50 into `CGST + SGST` (or `CGST + UTGST` for Union Territories like Chandigarh `04` and Jammu & Kashmir `01`).
  - Inter-state: Applies `IGST`.
  - Supports tax-inclusive and tax-exclusive pricing, exempt/nil-rated/non-GST items, Reverse Charge Mechanism (`isReverseCharge`), and excludes domestic GST automatically for non-`INR` currencies.
- **Safe Formula AST Evaluator:** Recursive-descent parser supporting `+`, `-`, `*`, `/`, comparisons, `SUM`, `AVG`, `MIN`, `MAX`, `ROUND`, `FLOOR`, `CEIL`, `ABS`, `IF`. Blocks `eval`, `Function`, `process`, `require`, `window`, etc.
- **Amount in Words:** Indian numbering (`Crore`, `Lakh`, `Thousand`, `Hundred`, `Paise`).
