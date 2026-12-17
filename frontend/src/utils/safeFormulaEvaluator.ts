import Decimal from 'decimal.js';
import { INDIAN_STATES } from '@/constants';
import type {
  DiscountType,
  GstCalculationBreakdown,
  InvoiceLineItem,
  RoundingMode,
  TaxTreatment,
  TransactionTaxType,
} from '@/types';
import { amountToIndianWords } from './formatters';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

// ============================================================================
// Safe Arithmetic Expression Evaluator (ZERO eval() / Function() / arbitrary JS)
// Supports: numbers, identifiers, +, -, *, /, parentheses, comparisons,
// and whitelisted math functions: SUM, AVG, MIN, MAX, ROUND, FLOOR, CEIL, ABS, IF
// ============================================================================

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
      if (Number.isNaN(Number(num))) throw new Error(`Invalid numeric literal "${num}"`);
      tokens.push({ type: 'NUM', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_.]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      const rootSegment = ident.split('.')[0].toLowerCase();
      if (BLOCKED_IDENTIFIERS.has(rootSegment) || ident.split('.').some((p) => BLOCKED_IDENTIFIERS.has(p.toLowerCase()))) {
        throw new Error(`Disallowed identifier "${ident}"`);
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
    throw new Error(`Unsupported character "${ch}" in expression`);
  }
  return tokens;
}

export function validateSafeExpressionSyntax(expr: string): { valid: boolean; error?: string } {
  try {
    if (!expr.trim()) return { valid: false, error: 'Expression cannot be empty' };
    const tokens = tokenizeSafeExpression(expr);
    evaluateTokens(tokens, {}, true);
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid expression' };
  }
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
    while (peek()?.type === 'OP' && ['>', '<', '>=', '<=', '==', '!='].includes((peek() as { type: 'OP'; value: string }).value)) {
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
    while (peek()?.type === 'OP' && ['+', '-'].includes((peek() as { type: 'OP'; value: string }).value)) {
      const op = (consume() as { type: 'OP'; value: string }).value;
      const right = parseMulDiv();
      left = op === '+' ? left.plus(right) : left.minus(right);
    }
    return left;
  }

  function parseMulDiv(): Decimal {
    let left = parseUnary();
    while (peek()?.type === 'OP' && ['*', '/'].includes((peek() as { type: 'OP'; value: string }).value)) {
      const op = (consume() as { type: 'OP'; value: string }).value;
      const right = parseUnary();
      if (op === '*') {
        left = left.times(right);
      } else {
        if (dryRun) {
          left = new Decimal(0);
        } else if (right.isZero()) {
          throw new Error('Division by zero');
        } else {
          left = left.div(right);
        }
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
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'NUM') {
      consume();
      return new Decimal(tok.value);
    }

    if (tok.type === 'PAREN' && tok.value === '(') {
      consume();
      const val = parseComparison();
      const closing = consume();
      if (!closing || closing.type !== 'PAREN' || closing.value !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      return val;
    }

    if (tok.type === 'IDENT') {
      consume();
      const next = peek();
      if (next?.type === 'PAREN' && next.value === '(') {
        const fnName = tok.value.toUpperCase();
        if (!SAFE_FUNCS.has(fnName)) {
          throw new Error(`Disallowed function "${tok.value}"`);
        }
        consume(); // '('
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
            if (peek()?.type === 'COMMA') {
              consume();
            } else {
              break;
            }
          }
        }
        const close = consume();
        if (!close || close.type !== 'PAREN' || close.value !== ')') {
          throw new Error(`Missing ')' in ${fnName}()`);
        }
        return runSafeFunction(fnName, args);
      }

      if (dryRun) return new Decimal(1);
      const val = scope[tok.value];
      if (typeof val === 'number' && Number.isFinite(val)) return new Decimal(val);
      return new Decimal(0);
    }

    throw new Error('Invalid token in expression');
  }

  const result = parseComparison();
  if (pos < tokens.length) throw new Error('Unexpected trailing tokens in expression');
  return result;
}

function runSafeFunction(fn: string, args: Decimal[]): Decimal {
  if (fn === 'SUM') return args.reduce((acc, v) => acc.plus(v), new Decimal(0));
  if (fn === 'AVG') return args.length ? args.reduce((a, b) => a.plus(b), new Decimal(0)).div(args.length) : new Decimal(0);
  if (fn === 'MIN') return args.length ? Decimal.min(...args) : new Decimal(0);
  if (fn === 'MAX') return args.length ? Decimal.max(...args) : new Decimal(0);
  if (fn === 'ABS') return (args[0] ?? new Decimal(0)).abs();
  if (fn === 'FLOOR') return (args[0] ?? new Decimal(0)).floor();
  if (fn === 'CEIL') return (args[0] ?? new Decimal(0)).ceil();
  if (fn === 'ROUND') {
    const val = args[0] ?? new Decimal(0);
    const places = (args[1] ?? new Decimal(0)).toNumber();
    return val.toDecimalPlaces(Math.max(0, Math.min(4, places)), Decimal.ROUND_HALF_UP);
  }
  if (fn === 'IF') {
    const cond = args[0] ?? new Decimal(0);
    return cond.isZero() ? (args[2] ?? new Decimal(0)) : (args[1] ?? new Decimal(0));
  }
  return new Decimal(0);
}

export function evaluateSafeExpression(
  expr: string,
  scope: Record<string, number | number[]>
): Decimal {
  const tokens = tokenizeSafeExpression(expr);
  return evaluateTokens(tokens, scope, false);
}

// ============================================================================
// Frontend Preview Calculation & GST Engine (mirrors authoritative backend)
// ============================================================================

export interface LineItemInput {
  id: string;
  productId?: string;
  itemName: string;
  description?: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountType: DiscountType;
  discountValue: number;
  gstRate: number;
  taxTreatment: TaxTreatment;
  isTaxInclusive: boolean;
  customColumns?: Record<string, unknown>;
}

export interface CalculateInvoiceParams {
  companyStateCode: string;
  placeOfSupplyCode: string;
  taxType?: TransactionTaxType;
  targetInclusiveGrandTotal?: number | null;
  currencyCode: string;
  isReverseCharge: boolean;
  supportsGst: boolean;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
  additionalCharges: number;
  roundingMode: RoundingMode;
  items: LineItemInput[];
}

export function validateTaxTypeConfig(params: {
  companyStateCode: string;
  placeOfSupplyCode: string;
  taxType?: TransactionTaxType;
  supportsGst: boolean;
  currencyCode: string;
}): string | undefined {
  const isDomesticInr = params.currencyCode === 'INR';
  const requestedTaxType: TransactionTaxType = params.taxType || 'AUTO';
  if (!params.supportsGst || !isDomesticInr || requestedTaxType === 'EXEMPT_OR_ZERO') {
    return undefined;
  }
  const posMeta = INDIAN_STATES.find((s) => s.code === params.placeOfSupplyCode);
  const compMeta = INDIAN_STATES.find((s) => s.code === params.companyStateCode);
  if (!params.companyStateCode || !compMeta) {
    return 'Company State Code is missing or invalid in Company Settings.';
  }
  if (!params.placeOfSupplyCode || !posMeta) {
    return 'Valid Place of Supply state code is required for GST calculation.';
  }
  if (requestedTaxType === 'INTRA_STATE_CGST_SGST') {
    if (params.companyStateCode !== params.placeOfSupplyCode) {
      return 'CGST + SGST applies only when Place of Supply matches Company State.';
    }
    if (posMeta.isUt) {
      return 'Selected Place of Supply is a Union Territory; use CGST + UTGST instead.';
    }
  } else if (requestedTaxType === 'INTRA_STATE_CGST_UTGST') {
    if (params.companyStateCode !== params.placeOfSupplyCode) {
      return 'CGST + UTGST applies only when Place of Supply matches Company State.';
    }
    if (!posMeta.isUt) {
      return 'Selected Place of Supply is not a Union Territory; use CGST + SGST instead.';
    }
  } else if (requestedTaxType === 'INTER_STATE_IGST') {
    if (params.companyStateCode === params.placeOfSupplyCode) {
      return 'Standard Inter-State IGST requires Place of Supply to differ from Company State (or select IGST SEZ/Export).';
    }
  }
  return undefined;
}

export function calculateInvoicePreview(params: CalculateInvoiceParams): {
  items: InvoiceLineItem[];
  breakdown: GstCalculationBreakdown;
  validationError?: string;
} {
  const isDomesticInr = params.currencyCode === 'INR';
  const requestedTaxType: TransactionTaxType = params.taxType || 'AUTO';
  const posMeta = INDIAN_STATES.find((s) => s.code === params.placeOfSupplyCode);

  const taxConfigError = validateTaxTypeConfig({
    companyStateCode: params.companyStateCode,
    placeOfSupplyCode: params.placeOfSupplyCode,
    taxType: requestedTaxType,
    supportsGst: params.supportsGst,
    currencyCode: params.currencyCode,
  });

  let isIntraState = params.companyStateCode === params.placeOfSupplyCode;
  let isUt = Boolean(posMeta?.isUt);
  let forceZeroTax = false;

  if (requestedTaxType === 'INTRA_STATE_CGST_SGST') {
    isIntraState = true;
    isUt = false;
  } else if (requestedTaxType === 'INTRA_STATE_CGST_UTGST') {
    isIntraState = true;
    isUt = true;
  } else if (requestedTaxType === 'INTER_STATE_IGST' || requestedTaxType === 'IGST_SEZ_EXPORT') {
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

  const computedItems: InvoiceLineItem[] = params.items.map((item) => {
    const qty = new Decimal(Math.max(0, Number(item.quantity) || 0));
    const rate = new Decimal(Math.max(0, Number(item.unitPrice) || 0));
    const gross = qty.times(rate);

    let itemDisc = new Decimal(0);
    const discVal = new Decimal(Math.max(0, Number(item.discountValue) || 0));
    if (item.discountType === 'FIXED') {
      itemDisc = Decimal.min(gross, discVal);
    } else if (item.discountType === 'PERCENT') {
      itemDisc = Decimal.min(gross, gross.times(Decimal.min(discVal, 100)).div(100));
    }

    const netBeforeSplit = gross.minus(itemDisc);
    const effectiveGstRate =
      !params.supportsGst || !isDomesticInr || item.taxTreatment !== 'TAXABLE' || forceZeroTax
        ? new Decimal(0)
        : new Decimal(Math.max(0, Number(item.gstRate) || 0));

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
        const halfRest = roundedTax.minus(cgst);
        if (isUt) utgst = halfRest;
        else sgst = halfRest;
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
      discountAmount: itemDisc.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      taxableAmount: taxableRounded.toNumber(),
      cgstAmount: cgst.toNumber(),
      sgstAmount: sgst.toNumber(),
      igstAmount: igst.toNumber(),
      utgstAmount: utgst.toNumber(),
      lineTotal: lineTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    };
  });

  // Invoice-level discount scales taxable & taxes proportionally for preview accuracy
  let invDiscount = new Decimal(0);
  const invDiscVal = new Decimal(Math.max(0, Number(params.invoiceDiscountValue) || 0));
  if (params.invoiceDiscountType === 'FIXED') {
    invDiscount = Decimal.min(taxableAcc, invDiscVal);
  } else if (params.invoiceDiscountType === 'PERCENT') {
    invDiscount = Decimal.min(taxableAcc, taxableAcc.times(Decimal.min(invDiscVal, 100)).div(100));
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
  const charges = new Decimal(Math.max(0, Number(params.additionalCharges) || 0)).toDecimalPlaces(2);

  const preRoundTotal = params.isReverseCharge
    ? taxableAcc.plus(charges)
    : taxableAcc.plus(totalTax).plus(charges);

  let roundedTotal = preRoundTotal;
  let allocationError: string | undefined;
  if (params.targetInclusiveGrandTotal !== undefined && params.targetInclusiveGrandTotal !== null) {
    const targetDec = new Decimal(Math.max(0, params.targetInclusiveGrandTotal)).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    const diff = targetDec.minus(preRoundTotal).abs();
    if (diff.gt('0.02')) {
      allocationError = `Allocated rows total ₹${preRoundTotal.toFixed(2)} does not match entered GST-inclusive Grand Total ₹${targetDec.toFixed(2)}. Remaining unallocated: ₹${targetDec.minus(preRoundTotal).toFixed(2)}`;
      roundedTotal = preRoundTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else {
      roundedTotal = targetDec;
    }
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

  const taxMode: GstCalculationBreakdown['taxMode'] =
    !params.supportsGst || !isDomesticInr || totalTax.isZero()
      ? 'EXEMPT_OR_ZERO'
      : isIntraState
      ? isUt
        ? 'INTRA_STATE_CGST_UTGST'
        : 'INTRA_STATE_CGST_SGST'
      : 'INTER_STATE_IGST';

  return {
    items: computedItems,
    validationError: taxConfigError || allocationError,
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
    },
  };
}
