import { Decimal } from 'decimal.js';
import { INDIAN_STATES } from '../../constants/indianStates.js';
import { ValidationError } from '../../shared/errors.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

type Token =
  | { type: 'NUM'; value: string }
  | { type: 'IDENT'; value: string }
  | { type: 'OP'; value: string }
  | { type: 'PAREN'; value: '(' | ')' }
  | { type: 'COMMA' };

const SAFE_FUNCS = new Set(['SUM', 'AVG', 'MIN', 'MAX', 'ROUND', 'FLOOR', 'CEIL', 'ABS', 'IF']);
const BLOCKED_IDENTIFIERS = new Set([
  'window',
  'document',
  'global',
  'globalthis',
  'process',
  'function',
  'eval',
  'constructor',
  '__proto__',
  'prototype',
  'require',
  'import',
]);

export function tokenizeSafeExpression(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i];
        i += 1;
      }
      if (Number.isNaN(Number(num))) throw new ValidationError(`Invalid numeric literal "${num}"`);
      tokens.push({ type: 'NUM', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_.]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      const segments = ident.split('.').map((s) => s.toLowerCase());
      if (segments.some((s) => BLOCKED_IDENTIFIERS.has(s))) {
        throw new ValidationError(`Disallowed identifier "${ident}" in formula`);
      }
      tokens.push({ type: 'IDENT', value: ident });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'PAREN', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA' });
      i += 1;
      continue;
    }
    const twoChar = expr.slice(i, i + 2);
    if (['>=', '<=', '==', '!='].includes(twoChar)) {
      tokens.push({ type: 'OP', value: twoChar });
      i += 2;
      continue;
    }
    if (['+', '-', '*', '/', '>', '<'].includes(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i += 1;
      continue;
    }
    throw new ValidationError(`Unsupported character "${ch}" in formula expression`);
  }
  return tokens;
}

function evaluateTokens(
  tokens: Token[],
  scope: Record<string, number | number[]>,
  dryRun = false
): Decimal {
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseComparison(): Decimal {
    let left = parseAddSub();
    while (
      peek()?.type === 'OP' &&
      ['>', '<', '>=', '<=', '==', '!='].includes((peek() as { type: 'OP'; value: string }).value)
    ) {
      const op = (consume() as { type: 'OP'; value: string }).value;
      const right = parseAddSub();
      let res = false;
      if (op === '>') res = left.gt(right);
      else if (op === '<') res = left.lt(right);
      else if (op === '>=') res = left.gte(right);
      else if (op === '<=') res = left.lte(right);
      else if (op === '==') res = left.eq(right);
      else if (op === '!=') res = !left.eq(right);
      left = new Decimal(res ? 1 : 0);
    }
    return left;
  }

  function parseAddSub(): Decimal {
    let left = parseMulDiv();
    while (
      peek()?.type === 'OP' &&
      ['+', '-'].includes((peek() as { type: 'OP'; value: string }).value)
    ) {
      const op = (consume() as { type: 'OP'; value: string }).value;
      const right = parseMulDiv();
      left = op === '+' ? left.plus(right) : left.minus(right);
    }
    return left;
  }

  function parseMulDiv(): Decimal {
    let left = parseUnary();
    while (
      peek()?.type === 'OP' &&
      ['*', '/'].includes((peek() as { type: 'OP'; value: string }).value)
    ) {
      const op = (consume() as { type: 'OP'; value: string }).value;
      const right = parseUnary();
      if (op === '*') {
        left = left.times(right);
      } else if (dryRun) {
        left = new Decimal(0);
      } else if (right.isZero()) {
        throw new ValidationError('Division by zero in formula calculation');
      } else {
        left = left.div(right);
      }
    }
    return left;
  }

  function parseUnary(): Decimal {
    if (peek()?.type === 'OP' && (peek() as { type: 'OP'; value: string }).value === '-') {
      consume();
      return parsePrimary().negated();
    }
    return parsePrimary();
  }

  function parsePrimary(): Decimal {
    const tok = peek();
    if (!tok) throw new ValidationError('Unexpected end of formula expression');

    if (tok.type === 'NUM') {
      consume();
      return new Decimal(tok.value);
    }

    if (tok.type === 'PAREN' && tok.value === '(') {
      consume();
      const val = parseComparison();
      const close = consume();
      if (!close || close.type !== 'PAREN' || close.value !== ')') {
        throw new ValidationError('Missing closing parenthesis in formula');
      }
      return val;
    }

    if (tok.type === 'IDENT') {
      consume();
      const next = peek();
      if (next?.type === 'PAREN' && next.value === '(') {
        const fnName = tok.value.toUpperCase();
        if (!SAFE_FUNCS.has(fnName)) {
          throw new ValidationError(`Disallowed function "${tok.value}" in formula`);
        }
        consume();
        const args: Decimal[] = [];
        if (!(peek()?.type === 'PAREN' && (peek() as { type: 'PAREN'; value: string }).value === ')')) {
          while (true) {
            const argTok = peek();
            if (argTok?.type === 'IDENT' && Array.isArray(scope[argTok.value]) && tokens[pos + 1]?.type !== 'PAREN') {
              consume();
              for (const n of scope[argTok.value] as number[]) {
                args.push(new Decimal(n));
              }
            } else {
              args.push(parseComparison());
            }
            if (peek()?.type === 'COMMA') consume();
            else break;
          }
        }
        const close = consume();
        if (!close || close.type !== 'PAREN' || close.value !== ')') {
          throw new ValidationError(`Missing closing parenthesis in ${fnName}()`);
        }
        return runSafeFunction(fnName, args);
      }
      if (dryRun) return new Decimal(1);
      const val = scope[tok.value];
      if (typeof val === 'number' && Number.isFinite(val)) return new Decimal(val);
      return new Decimal(0);
    }

    throw new ValidationError('Invalid token in formula expression');
  }

  const res = parseComparison();
  if (pos < tokens.length) throw new ValidationError('Unexpected trailing tokens in formula');
  return res;
}

function runSafeFunction(fn: string, args: Decimal[]): Decimal {
  switch (fn) {
    case 'SUM':
      return args.reduce((acc, v) => acc.plus(v), new Decimal(0));
    case 'AVG':
      return args.length ? args.reduce((a, b) => a.plus(b), new Decimal(0)).div(args.length) : new Decimal(0);
    case 'MIN':
      return args.length ? Decimal.min(...args) : new Decimal(0);
    case 'MAX':
      return args.length ? Decimal.max(...args) : new Decimal(0);
    case 'ABS':
      return (args[0] ?? new Decimal(0)).abs();
    case 'FLOOR':
      return (args[0] ?? new Decimal(0)).floor();
    case 'CEIL':
      return (args[0] ?? new Decimal(0)).ceil();
    case 'ROUND': {
      const val = args[0] ?? new Decimal(0);
      const places = (args[1] ?? new Decimal(0)).toNumber();
      return val.toDecimalPlaces(Math.max(0, Math.min(4, places)), Decimal.ROUND_HALF_UP);
    }
    case 'IF': {
      const cond = args[0] ?? new Decimal(0);
      return cond.isZero() ? (args[2] ?? new Decimal(0)) : (args[1] ?? new Decimal(0));
    }
    default:
      return new Decimal(0);
  }
}

export function validateSafeFormula(expr: string): { valid: boolean; error?: string } {
  try {
    if (!expr || !expr.trim()) return { valid: false, error: 'Formula expression cannot be empty' };
    const tokens = tokenizeSafeExpression(expr);
    evaluateTokens(tokens, {}, true);
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid formula' };
  }
}

export function evaluateSafeFormula(expr: string, scope: Record<string, number | number[]>): Decimal {
  const tokens = tokenizeSafeExpression(expr);
  return evaluateTokens(tokens, scope, false);
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`.trim();
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return twoDigits(r);
  return `${ONES[h]} Hundred${r ? ` ${twoDigits(r)}` : ''}`.trim();
}

export function amountToIndianWords(amount: number, currencyCode = 'INR'): string {
  const rounded = Math.round(Math.max(0, amount) * 100) / 100;
  const whole = Math.floor(rounded);
  const paise = Math.round((rounded - whole) * 100);
  const majorUnit = currencyCode === 'INR' ? 'Rupees' : currencyCode;
  const minorUnit = currencyCode === 'INR' ? 'Paise' : 'Cents';

  if (whole === 0 && paise === 0) return `${majorUnit} Zero Only`;

  let n = whole;
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));

  const majorText = parts.length ? `${majorUnit} ${parts.join(' ')}` : `${majorUnit} Zero`;
  return paise > 0 ? `${majorText} and ${twoDigits(paise)} ${minorUnit} Only` : `${majorText} Only`;
}

export interface RawLineItemInput {
  id?: string;
  productId?: string;
  itemName: string;
  description?: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountType?: 'NONE' | 'FIXED' | 'PERCENT';
  discountValue?: number;
  gstRate?: number;
  taxTreatment?: 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST';
  isTaxInclusive?: boolean;
  customColumns?: Record<string, unknown>;
}

export interface ComputedLineItem extends RawLineItemInput {
  id: string;
  discountType: 'NONE' | 'FIXED' | 'PERCENT';
  discountValue: number;
  discountAmount: number;
  gstRate: number;
  taxTreatment: 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST';
  isTaxInclusive: boolean;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  utgstAmount: number;
  lineTotal: number;
}

export type TransactionTaxType =
  | 'AUTO'
  | 'INTRA_STATE_CGST_SGST'
  | 'INTRA_STATE_CGST_UTGST'
  | 'INTER_STATE_IGST'
  | 'IGST_SEZ_EXPORT'
  | 'EXEMPT_OR_ZERO';

export interface CalculationResult {
  items: ComputedLineItem[];
  breakdown: {
    taxMode: 'INTRA_STATE_CGST_SGST' | 'INTRA_STATE_CGST_UTGST' | 'INTER_STATE_IGST' | 'EXEMPT_OR_ZERO';
    subtotalAmount: string;
    discountAmount: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    utgstAmount: string;
    totalTaxAmount: string;
    additionalCharges: string;
    roundingAdjustment: string;
    grandTotal: string;
    amountInWords: string;
    customFormulaOutputs?: Record<string, string>;
  };
}

export const calculationService = {
  calculate(params: {
    companyStateCode: string;
    placeOfSupplyCode: string;
    taxType?: TransactionTaxType;
    targetInclusiveGrandTotal?: number | null;
    currencyCode: string;
    isReverseCharge: boolean;
    supportsGst: boolean;
    invoiceDiscountType: 'NONE' | 'FIXED' | 'PERCENT';
    invoiceDiscountValue: number;
    additionalCharges: number;
    roundingMode: 'HALF_UP' | 'CEIL' | 'FLOOR' | 'NONE';
    items: RawLineItemInput[];
    customCalculations?: Array<{
      calcKey: string;
      formulaType: string;
      outputFieldKey: string;
      expressionAst: string;
      executionOrder: number;
      decimalPrecision: number;
    }>;
  }): CalculationResult {
    if (!Array.isArray(params.items) || params.items.length === 0) {
      throw new ValidationError('At least one line item is required for calculation');
    }

    const isDomesticInr = params.currencyCode.toUpperCase() === 'INR';
    const posMeta = INDIAN_STATES.find((s) => s.code === params.placeOfSupplyCode);
    const compMeta = INDIAN_STATES.find((s) => s.code === params.companyStateCode);
    const requestedTaxType: TransactionTaxType = params.taxType || 'AUTO';

    if (params.supportsGst && isDomesticInr && requestedTaxType !== 'EXEMPT_OR_ZERO') {
      if (!params.companyStateCode || !compMeta) {
        throw new ValidationError('Company State Code is missing or invalid in Company Settings');
      }
      if (!params.placeOfSupplyCode || !posMeta) {
        throw new ValidationError('Valid Place of Supply state code is required for GST calculation');
      }
    }

    let isIntraState = params.companyStateCode === params.placeOfSupplyCode;
    let isUt = Boolean(posMeta?.isUt);
    let forceZeroTax = false;

    if (requestedTaxType === 'INTRA_STATE_CGST_SGST') {
      if (params.companyStateCode !== params.placeOfSupplyCode) {
        throw new ValidationError('CGST + SGST applies only when Place of Supply matches Company State');
      }
      if (posMeta?.isUt) {
        throw new ValidationError('Place of Supply is a Union Territory; select CGST + UTGST instead');
      }
      isIntraState = true;
      isUt = false;
    } else if (requestedTaxType === 'INTRA_STATE_CGST_UTGST') {
      if (params.companyStateCode !== params.placeOfSupplyCode) {
        throw new ValidationError('CGST + UTGST applies only when Place of Supply matches Company State');
      }
      if (!posMeta?.isUt) {
        throw new ValidationError('Place of Supply is not a Union Territory; select CGST + SGST instead');
      }
      isIntraState = true;
      isUt = true;
    } else if (requestedTaxType === 'INTER_STATE_IGST') {
      if (params.companyStateCode === params.placeOfSupplyCode) {
        throw new ValidationError(
          'Standard Inter-State IGST requires Place of Supply to differ from Company State (use Intra-State CGST+SGST or IGST SEZ/Export)',
        );
      }
      isIntraState = false;
      isUt = false;
    } else if (requestedTaxType === 'IGST_SEZ_EXPORT') {
      isIntraState = false;
      isUt = false;
    } else if (requestedTaxType === 'EXEMPT_OR_ZERO') {
      forceZeroTax = true;
    }

    let subtotalAcc = new Decimal(0);
    let itemDiscountAcc = new Decimal(0);
    let taxableAcc = new Decimal(0);
    let cgstAcc = new Decimal(0);
    let sgstAcc = new Decimal(0);
    let igstAcc = new Decimal(0);
    let utgstAcc = new Decimal(0);

    const computedItems: ComputedLineItem[] = params.items.map((item, idx) => {
      if (item.quantity <= 0 || !Number.isFinite(item.quantity)) {
        throw new ValidationError(`Line item #${idx + 1} quantity must be positive`);
      }
      if (item.unitPrice < 0 || !Number.isFinite(item.unitPrice)) {
        throw new ValidationError(`Line item #${idx + 1} unitPrice cannot be negative`);
      }

      const qty = new Decimal(item.quantity);
      const rate = new Decimal(item.unitPrice);
      const gross = qty.times(rate);

      const dType = item.discountType || 'NONE';
      const dValRaw = item.discountValue ?? 0;
      if (dValRaw < 0 || (dType === 'PERCENT' && dValRaw > 100)) {
        throw new ValidationError(`Line item #${idx + 1} has an invalid discount`);
      }

      let itemDisc = new Decimal(0);
      const discVal = new Decimal(dValRaw);
      if (dType === 'FIXED') itemDisc = Decimal.min(gross, discVal);
      else if (dType === 'PERCENT') itemDisc = Decimal.min(gross, gross.times(discVal).div(100));

      const netBeforeSplit = gross.minus(itemDisc);
      const taxTreatment = item.taxTreatment || 'TAXABLE';
      const rawRate = item.gstRate ?? 0;
      if (rawRate < 0 || rawRate > 100) {
        throw new ValidationError(`Line item #${idx + 1} GST rate must be between 0 and 100`);
      }

      const effectiveGstRate =
        !params.supportsGst || !isDomesticInr || taxTreatment !== 'TAXABLE' || forceZeroTax
          ? new Decimal(0)
          : new Decimal(rawRate);

      let taxable: Decimal;
      let totalItemTax: Decimal;

      if (item.isTaxInclusive && effectiveGstRate.gt(0)) {
        const divisor = new Decimal(1).plus(effectiveGstRate.div(100));
        taxable = netBeforeSplit.div(divisor);
        totalItemTax = netBeforeSplit.minus(taxable);
      } else {
        taxable = netBeforeSplit;
        totalItemTax = taxable.times(effectiveGstRate).div(100);
      }

      let cgst = new Decimal(0);
      let sgst = new Decimal(0);
      let igst = new Decimal(0);
      let utgst = new Decimal(0);
      let roundedTax = new Decimal(0);

      if (totalItemTax.gt(0)) {
        roundedTax = totalItemTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        if (isIntraState) {
          cgst = totalItemTax.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          const rest = roundedTax.minus(cgst);
          if (isUt) utgst = rest;
          else sgst = rest;
        } else {
          igst = roundedTax;
        }
      }

      const taxableRounded =
        item.isTaxInclusive && effectiveGstRate.gt(0)
          ? netBeforeSplit.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).minus(roundedTax)
          : taxable.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const lineTaxSum = cgst.plus(sgst).plus(igst).plus(utgst);
      const lineTotal = params.isReverseCharge ? taxableRounded : taxableRounded.plus(lineTaxSum);

      subtotalAcc = subtotalAcc.plus(gross);
      itemDiscountAcc = itemDiscountAcc.plus(itemDisc);
      taxableAcc = taxableAcc.plus(taxableRounded);
      cgstAcc = cgstAcc.plus(cgst);
      sgstAcc = sgstAcc.plus(sgst);
      igstAcc = igstAcc.plus(igst);
      utgstAcc = utgstAcc.plus(utgst);

      return {
        ...item,
        id: item.id || `item-${idx + 1}`,
        discountType: dType,
        discountValue: dValRaw,
        discountAmount: itemDisc.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        gstRate: effectiveGstRate.toNumber(),
        taxTreatment,
        isTaxInclusive: Boolean(item.isTaxInclusive),
        taxableAmount: taxableRounded.toNumber(),
        cgstAmount: cgst.toNumber(),
        sgstAmount: sgst.toNumber(),
        igstAmount: igst.toNumber(),
        utgstAmount: utgst.toNumber(),
        lineTotal: lineTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      };
    });

    if (
      params.invoiceDiscountValue < 0 ||
      (params.invoiceDiscountType === 'PERCENT' && params.invoiceDiscountValue > 100)
    ) {
      throw new ValidationError('Invalid invoice-level discount value');
    }
    if (params.additionalCharges < 0) {
      throw new ValidationError('Additional charges cannot be negative');
    }

    let invDiscount = new Decimal(0);
    const invDiscVal = new Decimal(params.invoiceDiscountValue);
    if (params.invoiceDiscountType === 'FIXED') {
      invDiscount = Decimal.min(taxableAcc, invDiscVal);
    } else if (params.invoiceDiscountType === 'PERCENT') {
      invDiscount = Decimal.min(taxableAcc, taxableAcc.times(invDiscVal).div(100));
    }

    if (invDiscount.gt(0) && taxableAcc.gt(0)) {
      const ratio = taxableAcc.minus(invDiscount).div(taxableAcc);
      taxableAcc = taxableAcc.minus(invDiscount);
      cgstAcc = cgstAcc.times(ratio).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      sgstAcc = sgstAcc.times(ratio).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      igstAcc = igstAcc.times(ratio).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      utgstAcc = utgstAcc.times(ratio).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }

    const totalDiscount = itemDiscountAcc.plus(invDiscount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalTax = cgstAcc.plus(sgstAcc).plus(igstAcc).plus(utgstAcc).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const charges = new Decimal(params.additionalCharges).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const preRoundTotal = params.isReverseCharge
      ? taxableAcc.plus(charges)
      : taxableAcc.plus(totalTax).plus(charges);

    let roundedTotal = preRoundTotal;
    if (params.targetInclusiveGrandTotal !== undefined && params.targetInclusiveGrandTotal !== null) {
      if (params.targetInclusiveGrandTotal < 0 || !Number.isFinite(params.targetInclusiveGrandTotal)) {
        throw new ValidationError('Target GST-inclusive Grand Total must be a valid non-negative amount');
      }
      const targetDec = new Decimal(params.targetInclusiveGrandTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const diff = targetDec.minus(preRoundTotal).abs();
      if (diff.gt('0.02')) {
        throw new ValidationError(
          `Allocated rows total ₹${preRoundTotal.toFixed(2)} does not match entered GST-inclusive Grand Total ₹${targetDec.toFixed(2)}`,
        );
      }
      roundedTotal = targetDec;
    } else if (params.roundingMode === 'HALF_UP') {
      roundedTotal = preRoundTotal.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    } else if (params.roundingMode === 'CEIL') {
      roundedTotal = preRoundTotal.ceil();
    } else if (params.roundingMode === 'FLOOR') {
      roundedTotal = preRoundTotal.floor();
    } else {
      roundedTotal = preRoundTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }

    const roundingAdj = roundedTotal.minus(preRoundTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const taxMode: CalculationResult['breakdown']['taxMode'] =
      !params.supportsGst || !isDomesticInr || totalTax.isZero()
        ? 'EXEMPT_OR_ZERO'
        : isIntraState
        ? isUt
          ? 'INTRA_STATE_CGST_UTGST'
          : 'INTRA_STATE_CGST_SGST'
        : 'INTER_STATE_IGST';

    // Run custom safe AST formulas in executionOrder if configured on template
    const customOutputs: Record<string, string> = {};
    if (params.customCalculations && params.customCalculations.length > 0) {
      const scope: Record<string, number | number[]> = {
        subtotalAmount: subtotalAcc.toNumber(),
        discountAmount: totalDiscount.toNumber(),
        taxableAmount: taxableAcc.toNumber(),
        totalTaxAmount: totalTax.toNumber(),
        additionalCharges: charges.toNumber(),
        grandTotal: roundedTotal.toNumber(),
        quantity: computedItems.map((i) => i.quantity),
        unitPrice: computedItems.map((i) => i.unitPrice),
      };
      const sorted = [...params.customCalculations].sort((a, b) => a.executionOrder - b.executionOrder);
      for (const calc of sorted) {
        if (calc.formulaType === 'ARITHMETIC' || calc.formulaType === 'CONDITIONAL') {
          const val = evaluateSafeFormula(calc.expressionAst, scope);
          const rounded = val.toDecimalPlaces(calc.decimalPrecision ?? 2, Decimal.ROUND_HALF_UP);
          customOutputs[calc.outputFieldKey] = rounded.toFixed(calc.decimalPrecision ?? 2);
          scope[calc.outputFieldKey] = rounded.toNumber();
        }
      }
    }

    return {
      items: computedItems,
      breakdown: {
        taxMode,
        subtotalAmount: subtotalAcc.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
        discountAmount: totalDiscount.toFixed(2),
        taxableAmount: taxableAcc.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
        cgstAmount: cgstAcc.toFixed(2),
        sgstAmount: sgstAcc.toFixed(2),
        igstAmount: igstAcc.toFixed(2),
        utgstAmount: utgstAcc.toFixed(2),
        totalTaxAmount: totalTax.toFixed(2),
        additionalCharges: charges.toFixed(2),
        roundingAdjustment: roundingAdj.toFixed(2),
        grandTotal: roundedTotal.toDecimalPlaces(2).toFixed(2),
        amountInWords: amountToIndianWords(roundedTotal.toNumber(), params.currencyCode),
        ...(Object.keys(customOutputs).length > 0 ? { customFormulaOutputs: customOutputs } : {}),
      },
    };
  },
};
