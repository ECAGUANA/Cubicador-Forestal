/* Cubicador Forestal V2 — motor matemático exacto.
 * Sin dependencias, sin Float/Double en las operaciones del motor.
 * Entradas: cadenas decimales o enteros. Resultados: fracciones irreducibles.
 */
(function (root) {
  "use strict";

  const abs = n => n < 0n ? -n : n;
  function gcd(a, b) { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a || 1n; }
  function Q(n, d = 1n) {
    n = BigInt(n); d = BigInt(d);
    if (d === 0n) throw new Error("Denominador cero.");
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d);
    return Object.freeze({ n: n / g, d: d / g });
  }
  function decimal(value) {
    if (typeof value === "bigint") return Q(value);
    const s = String(value).trim().replace(/\s/g, "").replace(",", ".");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) throw new Error("Número decimal inválido: " + value);
    const sign = s.startsWith("-") ? -1n : 1n;
    const unsigned = s.replace(/^[+-]/, "");
    const [whole = "0", frac = ""] = unsigned.split(".");
    return Q(sign * BigInt((whole || "0") + frac), 10n ** BigInt(frac.length));
  }
  const add = (a,b) => Q(a.n*b.d + b.n*a.d, a.d*b.d);
  const sub = (a,b) => Q(a.n*b.d - b.n*a.d, a.d*b.d);
  const mul = (a,b) => Q(a.n*b.n, a.d*b.d);
  const div = (a,b) => { if (b.n === 0n) throw new Error("División por cero."); return Q(a.n*b.d, a.d*b.n); };
  const sq = a => mul(a,a);
  const sum = xs => xs.reduce(add, Q(0n));
  const avg = xs => div(sum(xs), Q(BigInt(xs.length)));
  const positive = (x, label) => { if (x.n <= 0n) throw new Error(label + " debe ser mayor que cero."); return x; };
  const units = {
    lengthToM: { mm: Q(1n,1000n), cm: Q(1n,100n), m: Q(1n), in: Q(127n,5000n), ft: Q(381n,1250n) },
    diameterToM: { mm: Q(1n,1000n), cm: Q(1n,100n), m: Q(1n), in: Q(127n,5000n), ft: Q(381n,1250n) },
    toIn: { mm: Q(5n,127n), cm: Q(50n,127n), m: Q(5000n,127n), in: Q(1n), ft: Q(12n) },
    toFt: { mm: Q(1n,3048n), cm: Q(25n,762n), m: Q(1250n,381n), in: Q(1n,12n), ft: Q(1n) }
  };
  const PI_OVER_4 = decimal("0.78539816339744830961566084581987572104929234984378");
  const SMALIAN_COEFFICIENT = Q(7854n,10000n);
  const COMMERCIAL_FACTOR = decimal("423.78");

  function convert(value, unit, table, label) {
    if (!table[unit]) throw new Error("Unidad no admitida para " + label + ": " + unit);
    return mul(value, table[unit]);
  }
  function result(method, value, unit, steps, original, normalized) {
    return Object.freeze({
      calculationType: method,
      exactValue: Object.freeze({ numerator: value.n.toString(), denominator: value.d.toString() }),
      unit, steps, original, normalized
    });
  }
  function unodcStandingTree(input) {
    const circumference = input.circumference != null
      ? positive(convert(decimal(input.circumference), input.circumferenceUnit, units.lengthToM, "circunferencia"), "Circunferencia")
      : null;
    const pi = mul(PI_OVER_4, Q(4n));
    const dap = circumference
      ? positive(div(circumference, pi), "DAP calculado")
      : positive(convert(decimal(input.dap), input.dapUnit, units.diameterToM, "DAP"), "DAP");
    const hc = positive(convert(decimal(input.commercialHeight), input.heightUnit, units.lengthToM, "altura comercial"), "Altura comercial");
    const f = positive(decimal(input.formFactor), "Factor de forma");
    const v = mul(mul(mul(PI_OVER_4, sq(dap)), hc), f);
    return result("UNODC_STANDING_TREE", v, "m³", ["DAP = C / π", "V = (π/4) × DAP² × Hc × f"], input, { circumferenceM: circumference ? [circumference.n.toString(),circumference.d.toString()] : null, dapM: [dap.n.toString(),dap.d.toString()], commercialHeightM:[hc.n.toString(),hc.d.toString()], formFactor:[f.n.toString(),f.d.toString()], piOver4:[PI_OVER_4.n.toString(),PI_OVER_4.d.toString()] });
  }
  function smalianLog(input) {
    if (!Array.isArray(input.largeEndReadings) || input.largeEndReadings.length < 2) throw new Error("Se requieren al menos dos lecturas para el extremo mayor.");
    if (!Array.isArray(input.smallEndReadings) || input.smallEndReadings.length < 2) throw new Error("Se requieren al menos dos lecturas para el extremo menor.");
    const read = r => positive(convert(decimal(r.value), r.unit, units.diameterToM, "diámetro"), "Cada diámetro");
    const major = avg(input.largeEndReadings.map(read));
    const minor = avg(input.smallEndReadings.map(read));
    const length = positive(convert(decimal(input.length), input.lengthUnit, units.lengthToM, "longitud"), "Longitud");
    if (major.n*minor.d < minor.n*major.d) throw new Error("El diámetro mayor promedio debe ser ≥ al diámetro menor promedio.");
    const cross = div(add(sq(major),sq(minor)), Q(2n));
    const volume = mul(mul(SMALIAN_COEFFICIENT,cross),length);
    const factor = input.commercialFactor == null ? COMMERCIAL_FACTOR : positive(decimal(input.commercialFactor), "Factor comercial");
    const pt = mul(volume,factor);
    return Object.freeze({ ...result("SMALIAN_LOG",volume,"m³r",["V = 0,7854 × ((DM² + Dm²) / 2) × L"],input,{majorMeanM:[major.n.toString(),major.d.toString()],minorMeanM:[minor.n.toString(),minor.d.toString()],lengthM:[length.n.toString(),length.d.toString()]}), commercial:Object.freeze({ exactValue:{numerator:pt.n.toString(),denominator:pt.d.toString()},unit:"PT",factor:{numerator:factor.n.toString(),denominator:factor.d.toString()} }) });
  }
  function sawnMethodA(input) {
    const eRaw = decimal(input.thickness);
    const aRaw = decimal(input.width);
    const e = positive(convert(eRaw,input.dimensionUnit,units.toIn,"espesor"),"Espesor");
    const a = positive(convert(aRaw,input.dimensionUnit,units.toIn,"ancho"),"Ancho");
    const l = positive(convert(decimal(input.length),input.lengthUnit,units.toFt,"longitud"),"Longitud");
    const approved = new Map([["25/4","6"],["13/2","6"],["27/4","7"]]);
    const eText = e.n.toString()+"/"+e.d.toString();
    let eAdjusted = e;
    if (approved.has(eText)) eAdjusted = decimal(approved.get(eText));
    else if (e.d !== 1n) throw new Error("Fracción de espesor no aprobada en Método A; cálculo bloqueado.");
    const pt = div(mul(mul(eAdjusted,a),l),Q(12n));
    return result("SAWN_METHOD_A",pt,"PT",["PT = (E × A × L) / 12"],input,{thicknessIn:[eAdjusted.n.toString(),eAdjusted.d.toString()],widthIn:[a.n.toString(),a.d.toString()],lengthFt:[l.n.toString(),l.d.toString()]});
  }
  function sawnMethodB(input) {
    const e=positive(convert(decimal(input.thickness),input.thicknessUnit,units.lengthToM,"espesor"),"Espesor");
    const a=positive(convert(decimal(input.width),input.widthUnit,units.lengthToM,"ancho"),"Ancho");
    const l=positive(convert(decimal(input.length),input.lengthUnit,units.lengthToM,"longitud"),"Longitud");
    const volume=mul(mul(e,a),l);
    const factor=input.commercialFactor==null?COMMERCIAL_FACTOR:positive(decimal(input.commercialFactor),"Factor comercial");
    const pt=mul(volume,factor);
    return Object.freeze({...result("SAWN_METHOD_B",volume,"m³",["V = E × A × L"],input,{thicknessM:[e.n.toString(),e.d.toString()],widthM:[a.n.toString(),a.d.toString()],lengthM:[l.n.toString(),l.d.toString()]}),commercial:Object.freeze({exactValue:{numerator:pt.n.toString(),denominator:pt.d.toString()},unit:"PT",factor:{numerator:factor.n.toString(),denominator:factor.d.toString()}})});
  }
  function doyleLog(input) {
    if (!Array.isArray(input.smallDiameterReadings) || input.smallDiameterReadings.length !== 2) throw new Error("Doyle requiere exactamente dos lecturas cruzadas del diámetro menor.");
    const ds=avg(input.smallDiameterReadings.map(r=>positive(convert(decimal(r.value),r.unit,units.toIn,"diámetro"),"Diámetro menor")));
    const l=positive(convert(decimal(input.length),input.lengthUnit,units.toFt,"longitud"),"Longitud");
    if (ds.n <= 4n*ds.d) throw new Error("Doyle exige un diámetro menor promedio estrictamente superior a 4 pulgadas.");
    const pt=div(mul(sq(sub(ds,Q(4n))),l),Q(16n));
    return result("DOYLE_LOG",pt,"PT estimados",["PT = ((D − 4)² × L) / 16"],input,{smallDiameterIn:[ds.n.toString(),ds.d.toString()],lengthFt:[l.n.toString(),l.d.toString()]});
  }
  const api = Object.freeze({ version:"2.0.0", decimal, rational:{add,sub,mul,div}, methods:Object.freeze({UNODC_STANDING_TREE:unodcStandingTree,SMALIAN_LOG:smalianLog,SAWN_METHOD_A:sawnMethodA,SAWN_METHOD_B:sawnMethodB,DOYLE_LOG:doyleLog}) });
  root.CubicadorMotorV2 = api;
})(typeof window !== "undefined" ? window : globalThis);
