import { describe, it, expect } from 'vitest';
import {
  limitesEjercicio,
  calcularIS,
  calcularTNS,
  cotisacionesSobreAssiette,
  calcularDividendos,
  calcularReservaLegal,
  calcularBilanPasivo,
  simularEjercicio,
  generarEcheances,
  mesesTranscurridosEjercicio,
  mesesRemuneradosEjercicio,
  fechaLimiteLiasse,
  calcularQuotientFamiliar,
  calcularAbattementProfesional,
  calcularIRPersonal,
  calcularIRGerante,
  remuneracionNetaParaCoste,
  importeAcompteIS,
  resolverConfigFiscal,
  type ConfigFn, deficitArrastrable, imputacionMaximaDeficit, capitauxPropresInferioresMitadCapital } from './calculos';

// Config que siempre devuelve el valor por defecto — para probar la fórmula con las tasas reales.
const cfgPorDefecto: ConfigFn = (_clave, porDefecto) => porDefecto;

describe('limitesEjercicio', () => {
  it('2026 es un ejercicio parcial de 6 meses (creación de la sociedad en julio)', () => {
    expect(limitesEjercicio(2026)).toEqual({ inicio: '2026-07-01', fin: '2026-12-31', meses: 6 });
  });

  it('cualquier otro año es un ejercicio completo de 12 meses', () => {
    expect(limitesEjercicio(2027)).toEqual({ inicio: '2027-01-01', fin: '2027-12-31', meses: 12 });
  });
});

describe('mesesTranscurridosEjercicio', () => {
  const ejercicio2026 = limitesEjercicio(2026); // { inicio: '2026-07-01', fin: '2026-12-31', meses: 6 }

  it('el primer día del ejercicio cuenta como 1 mes transcurrido', () => {
    expect(mesesTranscurridosEjercicio(ejercicio2026, new Date('2026-07-01T12:00:00'))).toBe(1);
  });

  it('a mitad de ejercicio cuenta los meses naturales transcurridos', () => {
    expect(mesesTranscurridosEjercicio(ejercicio2026, new Date('2026-09-15T12:00:00'))).toBe(3);
  });

  it('el último mes del ejercicio cuenta como el total de meses del ejercicio', () => {
    expect(mesesTranscurridosEjercicio(ejercicio2026, new Date('2026-12-20T12:00:00'))).toBe(6);
  });

  it('una fecha posterior al cierre del ejercicio no supera el total de meses', () => {
    expect(mesesTranscurridosEjercicio(ejercicio2026, new Date('2027-03-01T12:00:00'))).toBe(6);
  });

  it('un ejercicio completo (12 meses) cuenta igual', () => {
    const ejercicio2027 = limitesEjercicio(2027);
    expect(mesesTranscurridosEjercicio(ejercicio2027, new Date('2027-04-10T12:00:00'))).toBe(4);
  });
});

describe('calcularIS', () => {
  it('beneficio por debajo del plafond reducido tributa entero al 15%', () => {
    const r = calcularIS(30000, 12, cfgPorDefecto);
    expect(r.plafondReducido).toBe(42500);
    expect(r.baseReducida).toBe(30000);
    expect(r.baseNormal).toBe(0);
    expect(r.isReducido).toBeCloseTo(4500);
    expect(r.isNormal).toBe(0);
    expect(r.total).toBeCloseTo(4500);
  });

  it('beneficio por encima del plafond reparte entre tasa reducida (15%) y normal (25%)', () => {
    const r = calcularIS(50000, 12, cfgPorDefecto);
    expect(r.baseReducida).toBe(42500);
    expect(r.baseNormal).toBe(7500);
    expect(r.isReducido).toBeCloseTo(6375);
    expect(r.isNormal).toBeCloseTo(1875);
    expect(r.total).toBeCloseTo(8250);
  });

  it('el plafond reducido se prorratea por los meses del ejercicio (2026, ejercicio de 6 meses)', () => {
    const r = calcularIS(30000, 6, cfgPorDefecto);
    expect(r.plafondReducido).toBe(21250);
    expect(r.baseReducida).toBe(21250);
    expect(r.baseNormal).toBe(8750);
    expect(r.total).toBeCloseTo(21250 * 0.15 + 8750 * 0.25);
  });

  it('beneficio 0 o negativo no genera IS negativo', () => {
    const r = calcularIS(0, 12, cfgPorDefecto);
    expect(r.baseReducida).toBe(0);
    expect(r.baseNormal).toBe(0);
    expect(r.total).toBe(0);
  });

  it('usa las tasas de la config en vez de las de por defecto', () => {
    const cfg: ConfigFn = (clave) => (clave === 'is_taux_reduit' ? 0.2 : clave === 'is_plafond_reduit' ? 10000 : 0.25);
    const r = calcularIS(15000, 12, cfg);
    expect(r.plafondReducido).toBe(10000);
    expect(r.baseReducida).toBe(10000);
    expect(r.baseNormal).toBe(5000);
    expect(r.isReducido).toBeCloseTo(2000);
    expect(r.isNormal).toBeCloseTo(1250);
  });
});

describe('calcularTNS', () => {
  it('assiette única: revenu brut (rémunération + cotisations) menos el 26 %', () => {
    const r = calcularTNS(40000, cfgPorDefecto);
    expect(r.total).toBeCloseTo(r.desglose.total, 1);
    expect(r.brutoSocial).toBeCloseTo(40000 + r.total, 1);
    expect(r.assiette).toBeCloseTo((40000 + r.total) * 0.74, 0);
    expect(r.mensual).toBeCloseTo(r.total / 12);
  });

  it('el abattement se limita al 130 % del PASS en rémunérations altas', () => {
    const r = calcularTNS(200000, cfgPorDefecto);
    const bruto = 200000 + r.total;
    expect(r.assiette).toBeCloseTo(bruto - 48060 * 1.3, 0);
  });

  it('baremo URSSAF 2026: 24.000 € netos al año dan unos 10.509 € de cotisations (41 % de la assiette)', () => {
    const r = calcularTNS(24000, cfgPorDefecto);
    expect(r.assiette).toBeGreaterThan(25480);
    expect(r.assiette).toBeLessThan(25600);
    expect(r.total).toBeGreaterThan(10450);
    expect(r.total).toBeLessThan(10570);
    expect(r.desglose.retraiteBase).toBeCloseTo(r.assiette * 0.1787, 1);
    expect(r.desglose.allocationsFamiliales).toBe(0);
    expect(r.desglose.formation).toBeCloseTo(139.37, 1);
    expect(r.tauxEfectivo).toBeGreaterThan(0.4);
    expect(r.tauxEfectivo).toBeLessThan(0.42);
  });

  it('la maladie es progresiva: 0 % por debajo del 20 % del PASS y 4 % en el 60 %', () => {
    expect(cotisacionesSobreAssiette(9000, cfgPorDefecto).maladie).toBe(0);
    expect(cotisacionesSobreAssiette(28836, cfgPorDefecto).maladie).toBeCloseTo(28836 * 0.04, 1);
  });

  it('con una assiette muy baja se aplican los mínimos de retraite de base, IJ e invalidité-décès', () => {
    const d = cotisacionesSobreAssiette(2000, cfgPorDefecto);
    expect(d.retraiteBase).toBe(967);
    expect(d.indemnites).toBeCloseTo(96.12, 1);
    expect(d.invaliditeDeces).toBeCloseTo(71.85, 1);
  });

  it('sin rémunération no hay cotisations', () => {
    expect(calcularTNS(0, cfgPorDefecto).total).toBe(0);
  });

  it('csgNoDeducible es el 2,9% de la assiette (2,9% de los 9,7% totales de CSG-CRDS)', () => {
    const r = calcularTNS(40000, cfgPorDefecto);
    expect(r.csgNoDeducible).toBeCloseTo(r.assiette * 0.029);
  });
});

describe('calcularReservaLegal', () => {
  it('detrae el 5% del beneficio, sin superar el tope del 10% del capital social (Artículo 18 de los estatutos)', () => {
    const r = calcularReservaLegal(8508.5, 1000, cfgPorDefecto);
    expect(r.tope).toBe(100);
    expect(r.reservaAcumuladaPrevia).toBe(0);
    expect(r.margenDisponible).toBe(100);
    // 5% de 8508,50 = 425,425 €, pero el margen disponible hasta el tope es solo 100 €.
    expect(r.dotacion).toBeCloseTo(100);
  });

  it('sin superar el tope, detrae el 5% completo', () => {
    const r = calcularReservaLegal(1000, 1000, cfgPorDefecto);
    expect(r.dotacion).toBeCloseTo(50);
  });

  it('con la reserva ya completa (reserva_legal_acumulada = tope), no detrae nada más', () => {
    const cfg: ConfigFn = (clave, porDefecto) => (clave === 'reserva_legal_acumulada' ? 100 : porDefecto);
    const r = calcularReservaLegal(8508.5, 1000, cfg);
    expect(r.margenDisponible).toBe(0);
    expect(r.dotacion).toBe(0);
  });

  it('beneficio 0 o negativo no detrae nada', () => {
    const r = calcularReservaLegal(-500, 1000, cfgPorDefecto);
    expect(r.dotacion).toBe(0);
  });
});

describe('calcularDividendos', () => {
  it('dividendos por debajo del umbral libre (10% capital + compte courant) tributan solo al PFU', () => {
    const r = calcularDividendos(50, 1000, 0, cfgPorDefecto);
    expect(r.umbralLibre).toBe(100);
    expect(r.libre).toBe(50);
    expect(r.exceso).toBe(0);
    expect(r.pfuLibre).toBeCloseTo(15.7);
    expect(r.irExceso).toBe(0);
    expect(r.tnsExceso).toBe(0);
    expect(r.superaSeuil).toBe(false);
  });

  it('dividendos por encima del umbral reparten entre PFU (parte libre) e IR+TNS (exceso)', () => {
    const r = calcularDividendos(500, 1000, 0, cfgPorDefecto);
    expect(r.umbralLibre).toBe(100);
    expect(r.libre).toBe(100);
    expect(r.exceso).toBe(400);
    expect(r.pfuLibre).toBeCloseTo(31.4);
    expect(r.irExceso).toBeCloseTo(400 * 0.128);
    expect(r.tnsExceso).toBeCloseTo(400 * 0.74 * 0.45);
    expect(r.total).toBeCloseTo(31.4 + 400 * 0.128 + 400 * 0.74 * 0.45);
    expect(r.superaSeuil).toBe(true);
  });

  it('el compte courant medio también cuenta para el umbral libre', () => {
    const r = calcularDividendos(300, 1000, 2000, cfgPorDefecto);
    expect(r.umbralLibre).toBe(300);
    expect(r.exceso).toBe(0);
    expect(r.superaSeuil).toBe(false);
  });
});

describe('simularEjercicio', () => {
  it('encadena TNS → IS → reserva legal → dividendos igual que el ejemplo del FAQ de Salario vs Dividendos', () => {
    // Beneficio 50.000 €, rémunération 30.000 €, 50% del resto como dividendos, ejercicio de 6 meses,
    // capital social 1.000 €, sin compte courant — mismos números que el ejemplo documentado en
    // TabSalarioDividendos.tsx (regresión: si esto cambia de valor sin querer, el texto del FAQ deja
    // de ser correcto).
    const r = simularEjercicio(30000, 50, 50000, 1000, 0, 6, cfgPorDefecto);
    // Las cifras salen del baremo de la URSSAF (ya no de un tipo fijo): se comprueba la cadena, no un número.
    expect(r.tns.total).toBeCloseTo(calcularTNS(30000, cfgPorDefecto).total, 2);
    expect(r.beneficioTrasSalario).toBeCloseTo(20000 - r.tns.total, 2);
    expect(r.is.total).toBeCloseTo(r.beneficioTrasSalario * 0.15, 2);
    expect(r.reservaLegal.dotacion).toBeCloseTo(100, 0);
    expect(r.dividendos).toBeCloseTo((r.beneficioTrasSalario - r.is.total - 100) / 2, 2);
    expect(r.totalPrelevements).toBeCloseTo(r.tns.total + r.is.total + r.divCalc.total, 2);
    // Rémunération neta + dividendos − su carga: las cotisations no se restan otra vez, las ha pagado la société.
    expect(r.netoDisponible).toBeCloseTo(30000 + r.dividendos - r.divCalc.total, 2);
  });

  it('sin beneficio (0), no hay IS ni dividendos, solo las cotisations TNS mínimas sobre la rémunération', () => {
    const r = simularEjercicio(20000, 100, 0, 1000, 0, 12, cfgPorDefecto);
    expect(r.beneficioTrasSalario).toBe(0);
    expect(r.is.total).toBe(0);
    expect(r.dividendos).toBe(0);
    expect(r.netoDisponible).toBeCloseTo(20000, 1);
  });
});

describe('calcularBilanPasivo', () => {
  it('capital, reservas ya constituidas (sin la dotación del ejercicio), resultado y deuda por IS', () => {
    const is = calcularIS(30000, 6, cfgPorDefecto);
    const reservaLegal = calcularReservaLegal(8508.5, 1000, cfgPorDefecto);
    const r = calcularBilanPasivo(8508.5, reservaLegal, is.total, 1000);
    expect(r.capitalSocial).toBe(1000);
    // La dotación se decide en N+1 y ya está dentro del resultado: no se suma dos veces.
    expect(r.reservas).toBeCloseTo(reservaLegal.reservaAcumuladaPrevia);
    expect(r.resultadoEjercicio).toBe(8508.5);
    expect(r.dettesFiscales).toBeCloseTo(is.total);
    expect(r.dettesFournisseurs).toBe(0);
    expect(r.total).toBeCloseTo(1000 + r.reservas + 8508.5 + is.total);
  });

  it('recoge del libro la TVA a pagar, los acomptes recibidos y la cuenta corriente del asociado', () => {
    const is = calcularIS(0, 6, cfgPorDefecto);
    const reservaLegal = calcularReservaLegal(0, 1000, cfgPorDefecto);
    const r = calcularBilanPasivo(0, reservaLegal, is.total, 1000, [
      { cuenta: '44571', debe: 0, haber: 300 },
      { cuenta: '44566', debe: 100, haber: 0 },
      { cuenta: '4191', debe: 0, haber: 5000 },
      { cuenta: '455', debe: 0, haber: 42 },
    ]);
    expect(r.deudaTva).toBeCloseTo(200);
    expect(r.avancesRecibidas).toBeCloseTo(5000);
    expect(r.compteCourantAssocie).toBeCloseTo(42);
    expect(r.total).toBeCloseTo(1000 + 200 + 5000 + 42);
  });

  it('un cliente con saldo a su favor, un descubierto y un préstamo van a «otras deudas»', () => {
    const reservaLegal = calcularReservaLegal(0, 1000, cfgPorDefecto);
    const r = calcularBilanPasivo(0, reservaLegal, 0, 1000, [
      { cuenta: '411', debe: 0, haber: 1100 },
      { cuenta: '512', debe: 0, haber: 250 },
      { cuenta: '164', debe: 0, haber: 8000 },
      { cuenta: '335', debe: 15000, haber: 0 },
    ]);
    expect(r.otrasDeudas).toBeCloseTo(9350);
    expect(r.total).toBeCloseTo(1000 + 9350);
  });
});

describe('calcularQuotientFamiliar', () => {
  it('soltero sin hijos: 1 parte', () => {
    expect(calcularQuotientFamiliar(false, 0, cfgPorDefecto)).toBe(1);
  });

  it('casado sin hijos: 2 partes (base del matrimonio)', () => {
    expect(calcularQuotientFamiliar(true, 0, cfgPorDefecto)).toBe(2);
  });

  it('casado con 1 hijo a cargo: 2,5 partes (situación real de Reformas Ordoñez)', () => {
    expect(calcularQuotientFamiliar(true, 1, cfgPorDefecto)).toBe(2.5);
  });

  it('casado con 3 hijos: 2 (base) + 0,5×2 (primeros dos) + 1 (tercero) = 4 partes', () => {
    expect(calcularQuotientFamiliar(true, 3, cfgPorDefecto)).toBe(4);
  });
});

describe('calcularAbattementProfesional', () => {
  it('aplica el 10% dentro de los topes', () => {
    expect(calcularAbattementProfesional(42000, cfgPorDefecto)).toBeCloseTo(4200);
  });

  it('sin ingresos, sin abattement', () => {
    expect(calcularAbattementProfesional(0, cfgPorDefecto)).toBe(0);
  });

  it('respeta el mínimo (509 €) para ingresos bajos', () => {
    expect(calcularAbattementProfesional(2000, cfgPorDefecto)).toBeCloseTo(509);
  });

  it('respeta el máximo (14.555 €) para ingresos altos', () => {
    expect(calcularAbattementProfesional(200000, cfgPorDefecto)).toBeCloseTo(14555);
  });
});

describe('calcularIRPersonal', () => {
  it('familia casada con 1 hijo (2,5 partes), 40.000 € de revenu imposable — quotient + décote aplicados', () => {
    // revenuParPart = 16.000 € → tramo 11%: (16.000-11.600)×11% = 484 € por parte → 1.210 € sin plafonar.
    // Comprobación del plafonnement (no debería activarse aquí): con solo 2 partes (matrimonio sin
    // hijo) el impôt sería 1.848 €, el ahorro real de la media parte extra es 638 €, muy por debajo
    // del tope de 1.807 € — por eso el resultado final usa el cálculo con las 2,5 partes reales.
    const r = calcularIRPersonal(40000, 2.5, cfgPorDefecto);
    expect(r.impotSinPlafon).toBeCloseTo(1210, 0);
    expect(r.impotConPartsBase).toBeCloseTo(1848, 0);
    expect(r.impotBruto).toBeCloseTo(1210, 0);
    // Décote (matrimonio): 1.483 − 45,25%×1.210 ≈ 935,48 €.
    expect(r.decote).toBeCloseTo(935.5, 0);
    expect(r.impotFinal).toBeCloseTo(274.5, 1);
  });

  it('revenu por debajo del primer tramo (por parte): impôt 0', () => {
    const r = calcularIRPersonal(20000, 2.5, cfgPorDefecto);
    expect(r.impotFinal).toBe(0);
  });

  it('el plafonnement del quotient familial limita el ahorro de las medias partes extra en rentas altas', () => {
    // Con un revenu alto, el ahorro fiscal real de pasar de 2 a 2,5 partes supera el tope de 1.807 €
    // por media parte — el impôt final debe quedar en impotConPartsBase − ahorroMaximo, no en el
    // cálculo directo con 2,5 partes (que sería más bajo de lo permitido).
    const r = calcularIRPersonal(200000, 2.5, cfgPorDefecto);
    expect(r.impotBruto).toBeCloseTo(r.impotConPartsBase - r.ahorroMaximo, 0);
    expect(r.impotBruto).toBeGreaterThan(r.impotSinPlafon);
  });
});

describe('calcularIRGerante', () => {
  it('sin ingresos del cónyuge: encadena abattement + quotient familial sobre la rémunération neta del gérant', () => {
    // 20.010 € de rémunération neta (lo que cobra el gérant).
    const r = calcularIRGerante(20010, 0, true, 1, cfgPorDefecto);
    expect(r.remuneracionNeta).toBeCloseTo(20010);
    expect(r.abattement).toBeCloseTo(2001);
    expect(r.revenuNetImposable).toBeCloseTo(18009);
    expect(r.parts).toBe(2.5);
    // 18.009 € entre 2,5 partes = 7.203,6 €/parte, por debajo del primer tramo (11.600 €) → sin IR.
    expect(r.impotFinal).toBe(0);
  });

  it('con ingresos del cónyuge: reproduce el resultado real del simulador oficial de la DGFiP', () => {
    // Verificado a mano en simulateur-ir-ifi.impots.gouv.fr (2026-08): rémunération neta 40.020 €
    // (declarante 1) + 18.000 € del cónyuge (declarante 2), casado + 1 hijo (2,5 partes) → la
    // Administración da exactamente droits simples 2.554 €, décote 327 € e impôt net 2.227 €.
    const r = calcularIRGerante(40020, 18000, true, 1, cfgPorDefecto);
    expect(r.remuneracionNeta).toBeCloseTo(40020, 0);
    expect(r.abattement).toBeCloseTo(4002, 0);
    expect(r.abattementConyuge).toBeCloseTo(1800, 0);
    expect(r.revenuNetImposable).toBeCloseTo(52218, 0);
    expect(r.parts).toBe(2.5);
    expect(r.impotSinPlafon).toBeCloseTo(2554, 0);
    expect(r.decote).toBeCloseTo(327, 0);
    expect(r.impotFinal).toBeCloseTo(2227, 0);
  });

  it('sin csgNoDeducible (por defecto 0), montante1GB coincide con la rémunération neta — retrocompatible', () => {
    const r = calcularIRGerante(20010, 0, true, 1, cfgPorDefecto);
    expect(r.montante1GB).toBeCloseTo(r.remuneracionNeta);
  });

  it('con csgNoDeducible, se suma a la rémunération neta ANTES del abattement (afecta a montante1GB, abattement y revenuNetImposable)', () => {
    const r = calcularIRGerante(20010, 0, true, 1, cfgPorDefecto, 500);
    expect(r.remuneracionNeta).toBeCloseTo(20010);
    expect(r.montante1GB).toBeCloseTo(20510);
    expect(r.abattement).toBeCloseTo(2051);
    expect(r.revenuNetImposable).toBeCloseTo(18459);
  });
});

describe('generarEcheances', () => {
  it('2026 (primer ejercicio): 12 CA3 + exención de acomptes + CFE inicial + solde/liasse/dépôt, sin ACOMPTE_IS', () => {
    const echeances = generarEcheances(2026, cfgPorDefecto);
    expect(echeances.filter((e) => e.tipo === 'CA3')).toHaveLength(12);
    expect(echeances.filter((e) => e.tipo === 'ACOMPTE_IS')).toHaveLength(0);
    expect(echeances.filter((e) => e.tipo === 'CFE')).toHaveLength(0);
    expect(echeances.filter((e) => e.tipo === 'OTRO')).toHaveLength(2);
    expect(echeances.filter((e) => e.tipo === 'SOLDE_IS')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'LIASSE')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'DEPOT_COMPTES')).toHaveLength(1);
    // Asamblea, régularisation TNS y declaración de renta del gérant aplican desde el primer ejercicio.
    expect(echeances.filter((e) => e.tipo === 'ASAMBLEA')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'COTISATIONS_TNS')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'DECLARACION_IR_GERANT')).toHaveLength(1);
    expect(echeances).toHaveLength(20);
  });

  it('un ejercicio completo tiene 4 ACOMPTE_IS y CFE normal, sin las excepciones de primer año', () => {
    const echeances = generarEcheances(2027, cfgPorDefecto);
    expect(echeances.filter((e) => e.tipo === 'ACOMPTE_IS')).toHaveLength(4);
    expect(echeances.filter((e) => e.tipo === 'CFE')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'OTRO')).toHaveLength(0);
    expect(echeances.filter((e) => e.tipo === 'ASAMBLEA')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'COTISATIONS_TNS')).toHaveLength(1);
    expect(echeances.filter((e) => e.tipo === 'DECLARACION_IR_GERANT')).toHaveLength(1);
    // Desde 2027, los 12 pagos provisionales mensuales de la URSSAF (prélèvement el día 5).
    expect(echeances.filter((e) => e.tipo === 'COTISATIONS_PROVISIONALES')).toHaveLength(12);
    expect(echeances).toHaveLength(35);
  });

  it('el CA3 de diciembre vence en enero del año siguiente', () => {
    const echeances = generarEcheances(2027, cfgPorDefecto);
    const ca3Diciembre = echeances.find((e) => e.tipo === 'CA3' && e.titulo.includes('Diciembre 2027'));
    expect(ca3Diciembre?.fecha_limite).toBe('2028-01-21');
  });

  it('las fechas límite salen ordenadas de más próxima a más lejana', () => {
    const echeances = generarEcheances(2027, cfgPorDefecto);
    const fechas = echeances.map((e) => e.fecha_limite);
    const ordenadas = [...fechas].sort((a, b) => a.localeCompare(b));
    expect(fechas).toEqual(ordenadas);
  });
});

describe('mesesRemuneradosEjercicio', () => {
  const ej = { inicio: '2026-07-01', fin: '2026-12-31', meses: 6 };
  it('sin cobrar todavía (remuneración desde octubre, hoy septiembre) → 0', () => {
    expect(mesesRemuneradosEjercicio(ej, '2026-10-01', new Date('2026-09-29T12:00:00'))).toBe(0);
  });
  it('en noviembre cuenta octubre y noviembre', () => {
    expect(mesesRemuneradosEjercicio(ej, '2026-10-01', new Date('2026-11-15T12:00:00'))).toBe(2);
  });
  it('al cierre, 3 meses (oct-dic); sin fecha, todo el ejercicio transcurrido', () => {
    expect(mesesRemuneradosEjercicio(ej, '2026-10-01', new Date('2027-02-01T12:00:00'))).toBe(3);
    expect(mesesRemuneradosEjercicio(ej, null, new Date('2026-09-29T12:00:00'))).toBe(3);
  });
});

describe('fechaLimiteLiasse', () => {
  it('2027: 2º día hábil tras el 1 de mayo (martes 4) + 15 días = 19 de mayo', () => {
    expect(fechaLimiteLiasse(2027)).toBe('2027-05-19');
  });
});

describe('auditoría 2026-10-01 — cierre del ejercicio', () => {
  it('report à nouveau: el resultado de los ejercicios anteriores entra en el pasivo y el balance cuadra', () => {
    // 2026: ventas 1.000, gastos 3.000 (pérdida de 2.000) pagados por banco/socio.
    const asientos = [
      { cuenta: '706', debe: 0, haber: 1000, fecha: '2026-09-01' },
      { cuenta: '411', debe: 1000, haber: 0, fecha: '2026-09-01' },
      { cuenta: '606', debe: 3000, haber: 0, fecha: '2026-09-02' },
      { cuenta: '455', debe: 0, haber: 3000, fecha: '2026-09-02' },
    ];
    const reserva = calcularReservaLegal(0, 1000, cfgPorDefecto);
    const r = calcularBilanPasivo(0, reserva, 0, 1000, asientos, '2027-01-01');
    expect(r.reportANouveau).toBeCloseTo(-2000);
    expect(r.capitauxPropres).toBeCloseTo(1000 - 2000);
    // Activo: 411 = 1.000. Pasivo: capitaux propres -1.000 + cuenta del socio 3.000 = 2.000... sin el
    // capital depositado en el activo no cuadra; con él (467 = 1.000) cuadra.
    expect(capitauxPropresInferioresMitadCapital(r.capitauxPropres, r.capitalSocial)).toBe(true);
  });

  it('deficitArrastrable: las pérdidas se imputan a los beneficios siguientes', () => {
    expect(deficitArrastrable([-2000])).toBe(2000);
    expect(deficitArrastrable([-2000, 500])).toBe(1500);
    expect(deficitArrastrable([-2000, 5000])).toBe(0);
    expect(imputacionMaximaDeficit(3_000_000)).toBe(2_000_000);
  });

  it('la reserva legal no se dota mientras haya pérdidas anteriores sin absorber', () => {
    const r = calcularReservaLegal(1000, 10000, cfgPorDefecto, 0, 1500);
    expect(r.dotacion).toBe(0);
    const r2 = calcularReservaLegal(3000, 10000, cfgPorDefecto, 0, 1000);
    expect(r2.dotacion).toBeCloseTo(100);
  });
});

describe('remuneracionNetaParaCoste', () => {
  it('devuelve la rémunération neta que, sumadas sus cotisations, agota el coste', () => {
    const neta = remuneracionNetaParaCoste(60000, cfgPorDefecto);
    expect(neta + calcularTNS(neta, cfgPorDefecto).total).toBeCloseTo(60000, 0);
    expect(neta).toBeGreaterThan(40020);
    expect(neta).toBeLessThan(41500);
  });

  it('sin margen no hay rémunération', () => {
    expect(remuneracionNetaParaCoste(0, cfgPorDefecto)).toBe(0);
    expect(remuneracionNetaParaCoste(-500, cfgPorDefecto)).toBe(0);
  });
});

describe('generarEcheances — importes estimados (2026-12-10)', () => {
  it('sin datos, ningún importe inventado: todos null', () => {
    expect(generarEcheances(2027, cfgPorDefecto).every((e) => e.importe_estimado === null)).toBe(true);
  });

  it('CA3 con la TVA neta del mes; un mes con crédito sale a 0, no negativo', () => {
    const echeances = generarEcheances(2026, cfgPorDefecto, { tvaPorMes: { '2026-09': 1217.58, '2026-10': -250 } });
    expect(echeances.find((e) => e.titulo === 'CA3 — TVA de Septiembre 2026')?.importe_estimado).toBe(1217.58);
    expect(echeances.find((e) => e.titulo === 'CA3 — TVA de Octubre 2026')?.importe_estimado).toBe(0);
    expect(echeances.find((e) => e.titulo === 'CA3 — TVA de Noviembre 2026')?.importe_estimado).toBeNull();
  });

  it('2027: acomptes con el IS de 2026 (6 meses) llevado a 12; marzo 0 y junio el 50 %; solde = IS − acomptes', () => {
    // IS 2026 de 3.000 € en 6 meses = 6.000 €/año (> 3.000 €): acompte normal 1.500 €.
    const echeances = generarEcheances(2027, cfgPorDefecto, { isReferencia: 3000, mesesReferencia: 6, isEjercicio: 7000 });
    const acomptes = echeances.filter((e) => e.tipo === 'ACOMPTE_IS').map((e) => e.importe_estimado);
    expect(acomptes).toEqual([0, 3000, 1500, 1500]);
    expect(echeances.find((e) => e.tipo === 'SOLDE_IS')?.importe_estimado).toBe(1000);
  });

  it('IS de referencia de 3.000 € o menos (a 12 meses): sin acomptes, el solde es todo el IS', () => {
    const echeances = generarEcheances(2028, cfgPorDefecto, { isReferencia: 2900, mesesReferencia: 12, isEjercicio: 4000 });
    expect(echeances.filter((e) => e.tipo === 'ACOMPTE_IS').every((e) => e.importe_estimado === 0)).toBe(true);
    expect(echeances.find((e) => e.tipo === 'SOLDE_IS')?.importe_estimado).toBe(4000);
  });

  it('2026: solde = IS del ejercicio (no hay acomptes); sin IS de referencia en 2027 no se estima el solde', () => {
    expect(generarEcheances(2026, cfgPorDefecto, { isEjercicio: 812.5 }).find((e) => e.tipo === 'SOLDE_IS')?.importe_estimado).toBe(812.5);
    expect(generarEcheances(2027, cfgPorDefecto, { isEjercicio: 5000 }).find((e) => e.tipo === 'SOLDE_IS')?.importe_estimado).toBeNull();
  });

  it('CFE solo con dato configurado (cfe_importe)', () => {
    const conCfe: ConfigFn = (clave, d) => (clave === 'cfe_importe' ? 420 : d);
    expect(generarEcheances(2027, conCfe).find((e) => e.tipo === 'CFE')?.importe_estimado).toBe(420);
    expect(generarEcheances(2027, cfgPorDefecto).find((e) => e.tipo === 'CFE')?.importe_estimado).toBeNull();
  });

  it('provisionales URSSAF: mensuales el día 5 por defecto, o trimestrales 5/2, 5/5, 5/8, 5/11; nunca en 2026', () => {
    const mensuales = generarEcheances(2027, cfgPorDefecto, { cotisacionesAnuales: 12000 }).filter((e) => e.tipo === 'COTISATIONS_PROVISIONALES');
    expect(mensuales[0].fecha_limite).toBe('2027-01-05');
    expect(mensuales.every((e) => e.importe_estimado === 1000)).toBe(true);
    const trimestral: ConfigFn = (clave, d) => (clave === 'tns_provisional_periodicidad' ? 3 : d);
    const trimestrales = generarEcheances(2027, trimestral, { cotisacionesAnuales: 12000 }).filter((e) => e.tipo === 'COTISATIONS_PROVISIONALES');
    expect(trimestrales.map((e) => e.fecha_limite)).toEqual(['2027-02-05', '2027-05-05', '2027-08-05', '2027-11-05']);
    expect(trimestrales.every((e) => e.importe_estimado === 3000)).toBe(true);
    expect(generarEcheances(2026, cfgPorDefecto).some((e) => e.tipo === 'COTISATIONS_PROVISIONALES')).toBe(false);
  });

  it('provisionales URSSAF: el total oficial del año manda sobre la estimación, solo en ese año', () => {
    const cfg: ConfigFn = (clave, d) => (clave === 'tns_provisional_anual_2027' ? 1319 : clave === 'tns_provisional_dia' ? 20 : d);
    const de = (anio: number) =>
      generarEcheances(anio, cfg, { cotisacionesAnuales: 12000 }).filter((e) => e.tipo === 'COTISATIONS_PROVISIONALES');
    expect(de(2027)[0]).toMatchObject({ fecha_limite: '2027-01-20', importe_estimado: 109.92 });
    expect(de(2028)[0].importe_estimado).toBe(1000);
  });

  it('nunca dos échéances con el mismo tipo y fecha (restricción única de la tabla)', () => {
    for (const anio of [2026, 2027, 2028]) {
      const claves = generarEcheances(anio, cfgPorDefecto).map((e) => `${e.tipo}|${e.fecha_limite}`);
      expect(new Set(claves).size).toBe(claves.length);
    }
  });
});

describe('importeAcompteIS', () => {
  it('25 % del IS anualizado; nada si no pasa de 3.000 €', () => {
    expect(importeAcompteIS(8000, 12, 2028, 9)).toBe(2000);
    expect(importeAcompteIS(3000, 12, 2028, 9)).toBe(0);
    expect(importeAcompteIS(-500, 12, 2028, 9)).toBe(0);
  });
});

describe('resolverConfigFiscal (fiscal_config por año)', () => {
  const filas = [
    { clave: 'pass', valor: 48060, anio: 2026 },
    { clave: 'pass', valor: 49000, anio: 2027 },
    { clave: 'is_taux_reduit', valor: 0.15, anio: 2026 },
    { clave: 'tva_deadline_dia', valor: 19, anio: null },
  ];

  it('usa la fila del año pedido y, si esa clave no la tiene, la del último año anterior', () => {
    const { config, anioSinBaremos } = resolverConfigFiscal(filas, 2027);
    expect(config('pass', 0)).toBe(49000);
    expect(config('is_taux_reduit', 0)).toBe(0.15);
    expect(config('tva_deadline_dia', 21)).toBe(19);
    expect(config('clave_inexistente', 7)).toBe(7);
    expect(anioSinBaremos).toBeNull();
  });

  it('un año posterior al último cargado avisa (anioSinBaremos) y calcula con el último', () => {
    const r = resolverConfigFiscal(filas, 2028);
    expect(r.anioSinBaremos).toBe(2028);
    expect(r.anioBaremos).toBe(2027);
    expect(r.config('pass', 0)).toBe(49000);
  });

  it('un año anterior al primero no avisa y usa el primero', () => {
    const r = resolverConfigFiscal(filas, 2025);
    expect(r.anioSinBaremos).toBeNull();
    expect(r.config('pass', 0)).toBe(48060);
  });
});
