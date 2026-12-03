import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { locale, MESSAGES, pickLanguage, translate } from '../site/i18n.js';
import { SCORE } from '../src/score.ts';
import { APP_VERSION, CHANGELOG_KEYS, feeFaqCaption, feeStates, parseLinkedText, plainText } from '../site/view.js';

describe('pickLanguage', () => {
  it('prefers a stored en or es over the browser language', () => {
    expect(pickLanguage('es', 'en-US')).toBe('es');
    expect(pickLanguage('en', 'es-AR')).toBe('en');
  });

  it('uses Spanish when nothing valid is stored and the browser language is es*', () => {
    expect(pickLanguage(null, 'es')).toBe('es');
    expect(pickLanguage(undefined, 'es-AR')).toBe('es');
    expect(pickLanguage('', 'ES-MX')).toBe('es');
    expect(pickLanguage('fr', 'es-AR')).toBe('es');
  });

  it('falls back to English otherwise', () => {
    expect(pickLanguage(null, 'en-US')).toBe('en');
    expect(pickLanguage(null, 'pt-BR')).toBe('en');
    expect(pickLanguage(null, undefined)).toBe('en');
    expect(pickLanguage('fr', 'de')).toBe('en');
  });
});

describe('locale', () => {
  it('formats Spanish as es-AR and everything else as en-US', () => {
    expect(locale('es')).toBe('es-AR');
    expect(locale('en')).toBe('en-US');
    expect(locale('fr')).toBe('en-US');
  });
});

describe('translate', () => {
  const messages = {
    en: { hello: 'Hello {name}', onlyEn: 'English only' },
    es: { hello: 'Hola {name}' },
  };

  it('returns the string for the requested language and fills placeholders', () => {
    expect(translate(messages, 'es', 'hello', { name: 'Fierillo' })).toBe('Hola Fierillo');
    expect(translate(messages, 'en', 'hello', { name: 'Fierillo' })).toBe('Hello Fierillo');
  });

  it('falls back to English when the key is missing in the requested language', () => {
    expect(translate(messages, 'es', 'onlyEn')).toBe('English only');
  });

  it('drops a placeholder it has no value for instead of showing it', () => {
    expect(translate(messages, 'en', 'hello', {})).toBe('Hello ');
    expect(translate(messages, 'en', 'hello')).toBe('Hello ');
  });

  it('returns the key itself when it is missing in every language', () => {
    expect(translate(messages, 'pt', 'missing')).toBe('missing');
  });
});

describe('MESSAGES', () => {
  it('has the same keys in English and Spanish, all non-empty', () => {
    expect(Object.keys(MESSAGES.en).sort()).toEqual(Object.keys(MESSAGES.es).sort());
    for (const key of Object.keys(MESSAGES.en)) {
      expect(MESSAGES.en[key].length, key).toBeGreaterThan(0);
      expect(MESSAGES.es[key].length, key).toBeGreaterThan(0);
    }
  });

  it('labels the fees part, says it is not measured yet and that it will be measured with a real withdrawal', () => {
    expect(MESSAGES.en.colFees).toContain('Fees');
    expect(MESSAGES.es.colFees).toContain('Comisiones');
    expect(MESSAGES.en.partNotMeasured).toBe('Not measured');
    expect(MESSAGES.es.partNotMeasured).toBe('Sin medir');
    expect(MESSAGES.en.faqScoreA).toContain('Fees: shown but not counted yet; they will be measured with a real withdrawal.');
    expect(MESSAGES.es.faqScoreA).toContain('Comisiones: se muestran pero todavía no suman; se van a medir con un retiro real.');
  });

  it('keeps one copy of each text: no message is another message wrapped in a FAQ link', () => {
    for (const lang of ['en', 'es'] as const) {
      const texts = new Set(Object.values(MESSAGES[lang]));
      for (const [key, text] of Object.entries(MESSAGES[lang])) {
        const inner = /^\[([a-z][a-z0-9-]*)\](.+)\[\/\1\]$/.exec(text)?.[2];
        expect(inner !== undefined && texts.has(inner), `${lang}.${key}`).toBe(false);
      }
    }
    expect(MESSAGES.en.uptime).toBe('Uptime');
    expect(MESSAGES.es.uptime).toBe('Tiempo en línea');
  });

  it('never renders a placeholder left unfilled, in any message or language', () => {
    for (const lang of ['en', 'es'] as const) {
      for (const key of Object.keys(MESSAGES.en)) expect(translate(MESSAGES, lang, key, { version: APP_VERSION }), `${lang}.${key}`).not.toMatch(/\{\w+\}/);
    }
  });

  it('explains the score as a whole number from 0 to 10, rounded down, in both languages', () => {
    expect(MESSAGES.en.faqScoreA).toContain('Scores are whole numbers from 0 to 10, rounded down: only a mint that passes everything gets 10, and any failure leaves it at 9 or less.');
    expect(MESSAGES.es.faqScoreA).toContain('Los puntajes son números enteros de 0 a 10, redondeados hacia abajo: solo un mint que cumple todo llega a 10, y cualquier falla lo deja en 9 o menos.');
    for (const lang of ['en', 'es'] as const) expect(MESSAGES[lang].faqScoreA).not.toMatch(/1[–-]10|1 a 10/);
  });

  it('fills the score FAQ from an older ranking.json that has no fees weight', () => {
    const old = { availability: 40, nuts: 30, keysets: 20, info: 10 };
    for (const lang of ['en', 'es'] as const) {
      const text = translate(MESSAGES, lang, 'faqScoreA', old);
      expect(text).not.toMatch(/[{}]/);
      for (const n of Object.values(old)) expect(text).toContain(`${n} %`);
    }
  });

  it('labels a timed-out mint in both languages', () => {
    expect(MESSAGES.en.timedOut).toBe('Timed out');
    expect(MESSAGES.es.timedOut).toBe('No respondió a tiempo');
  });

  it('labels a mint that had no time left to pay in both languages', () => {
    expect(MESSAGES.en.noTime).toBe('No time to pay this run');
    expect(MESSAGES.es.noTime).toBe('Sin tiempo para pagar en esta corrida');
  });

  it('labels the paid cycle timestamp and documents daily payment vs 4h checks in FAQ and index.html', () => {
    expect(MESSAGES.en.paidCheckedAt).toContain('{time}');
    expect(MESSAGES.es.paidCheckedAt).toContain('{time}');
    expect(MESSAGES.en.faqUpdateA).toMatch(/4 hours/i);
    expect(MESSAGES.en.faqUpdateA).toMatch(/once a day/i);
    expect(MESSAGES.en.faqUpdateA).toMatch(/separate Action/i);
    expect(MESSAGES.es.faqUpdateA).toMatch(/4 horas/i);
    expect(MESSAGES.es.faqUpdateA).toMatch(/una vez por d[ií]a/i);
    expect(MESSAGES.es.faqUpdateA).toMatch(/[Oo]tra Action/);
    expect(MESSAGES.en.faqChecksA).toMatch(/once a day/i);
    expect(MESSAGES.es.faqChecksA).toMatch(/una vez por d[ií]a/i);
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    expect(html).toContain(MESSAGES.en.faqChecksA);
    expect(html).toContain(MESSAGES.en.faqUpdateA);
  });
});

describe('fee texts', () => {
  it('shows the declared and measured fee with their values and links the fees FAQ', () => {
    for (const lang of ['en', 'es'] as const) {
      expect(translate(MESSAGES, lang, 'feeDeclared', { sats: '0,1' })).toContain('0,1');
      expect(translate(MESSAGES, lang, 'feeMeasured', { pct: '2' })).toContain('2 %');
      expect(MESSAGES[lang].colFees).toMatch(/^\[faq-fees\].+\[\/faq-fees\]$/);
      expect(MESSAGES[lang].feesLegend).toMatch(/\[faq-fees\].+\[\/faq-fees\]/);
      expect(MESSAGES[lang]).not.toHaveProperty('feeDeclaredNote');
    }
    for (const key of ['feeDeclared', 'feeDeclaredFree'] as const) {
      expect(MESSAGES.es[key], `es.${key}`).toMatch(/^Comisión estimada: .+ · declarada por el mint, aún sin medir$/);
      expect(MESSAGES.en[key], `en.${key}`).toMatch(/^Estimated fee: .+ · declared by the mint, not measured yet$/);
    }
    expect(MESSAGES.es.feesLegend).toMatch(/^Las comisiones «estimadas» /);
    expect(MESSAGES.en.feesLegend).toMatch(/^“Estimated” fees /);
    expect(MESSAGES.es.feeMeasured).toMatch(/^Comisión real: .+ · medida con sats reales$/);
    expect(MESSAGES.en.feeMeasured).toMatch(/^Real fee: .+ · measured with real sats$/);
    expect(MESSAGES.en.feeNotMeasured).toBe('Fee not measured');
    expect(MESSAGES.en.feeEstimated).toBe('Estimated fee');
    expect(MESSAGES.es.feeEstimated).toBe('Comisión estimada');
    expect(MESSAGES.en.feeMeasuredFlag).toBe('Measured fee');
    expect(MESSAGES.es.feeMeasuredFlag).toBe('Comisión medida');
    expect(MESSAGES.es.feeNotMeasured).toBe('Comisión sin medir');
    expect(MESSAGES.en.feeDeclaredFreeFlag).toBe('Fee left blank');
    expect(MESSAGES.es.feeDeclaredFreeFlag).toBe('Comisión en blanco');
    expect(MESSAGES.en.faqFeesExample).toBe('For example: {text}.');
    expect(MESSAGES.es.faqFeesExample).toBe('Por ejemplo: {text}.');
  });

  it('has a fees FAQ in index.html that says how fees are measured with real sats', () => {
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    expect(html).toContain('<details id="faq-fees">');
    expect(html).toContain(MESSAGES.en.faqFeesQ);
    expect(html).toContain(MESSAGES.en.faqFeesA);
    expect(html).toMatch(/<details id="faq-fees">(?:(?!<\/details>)[\s\S])*<ul id="faq-fees-states"/);
    for (const lang of ['en', 'es'] as const) {
      expect(MESSAGES[lang].faqFeesA, lang).not.toMatch(/100\s*sats?/i);
      expect(MESSAGES[lang].feeMeasuredFaq, lang).not.toMatch(/100\s*sats?/i);
    }
    expect(MESSAGES.en.faqFeesA).toMatch(/percentage/i);
    expect(MESSAGES.en.faqFeesA).toMatch(/real withdrawal/i);
    expect(MESSAGES.es.faqFeesA).toMatch(/porcentaje/i);
    expect(MESSAGES.es.faqFeesA).toMatch(/retiro real/);
    expect(MESSAGES.en.feeMeasuredFaq).toMatch(/percentage/i);
    expect(MESSAGES.en.feeMeasuredFaq).toMatch(/real withdrawal/i);
    expect(MESSAGES.es.feeMeasuredFaq).toMatch(/porcentaje/i);
    expect(MESSAGES.es.feeMeasuredFaq).toMatch(/retiro real/);
    expect(MESSAGES.en.feeDeclaredFreeFaq).toContain('counts it as 0');
    expect(MESSAGES.es.feeDeclaredFreeFaq).toContain('la cuenta como 0');
    expect(MESSAGES.en.feeDeclaredFreeFaq).toMatch(/not measured it with real sats/i);
    expect(MESSAGES.es.feeDeclaredFreeFaq).toMatch(/no la medimos con sats reales/);
    expect(MESSAGES.en.feeDeclaredFreeFaq).toMatch(/does not count toward the score/);
    expect(MESSAGES.es.feeDeclaredFreeFaq).toMatch(/no suma al puntaje/);
  });

  it('explains in the FAQ exactly the fee states a card shows, in both languages, without repeating them in prose', () => {
    const keys = feeStates('en').map((state) => state.key);
    for (const lang of ['en', 'es'] as const) {
      expect(feeStates(lang).map((state) => state.key)).toEqual(keys);
      const explained = Object.keys(MESSAGES[lang]).filter((key) => /^fee\w*Faq$/.test(key));
      expect(explained.sort(), lang).toEqual(keys.map((key) => `${key}Faq`).sort());
      const t = (key: string, vars?: Record<string, string>) => translate(MESSAGES, lang, key, vars);
      const exampleMark = lang === 'es' ? 'Por ejemplo: ' : 'For example: ';
      for (const state of feeStates(lang)) {
        const { key, vars } = state;
        expect(MESSAGES[lang][`${key}Faq`], `${lang}.${key}Faq`).toBeTruthy();
        expect(MESSAGES[lang].faqFeesA, `${lang}.${key}`).not.toContain(t(key, vars));
        const line = feeFaqCaption(state, t);
        expect(line.startsWith(MESSAGES[lang][`${key}Faq`]), `${lang}.${key} caption`).toBe(true);
        const hasValue = Object.keys(vars).length > 0;
        if (hasValue) {
          expect(line, `${lang}.${key}`).toContain(exampleMark);
          expect(line.indexOf(exampleMark)).toBeGreaterThan(MESSAGES[lang][`${key}Faq`].length);
          expect(line).toContain(t(key, vars));
        } else {
          expect(line, `${lang}.${key}`).toBe(MESSAGES[lang][`${key}Faq`]);
          expect(line, `${lang}.${key}`).not.toContain(exampleMark);
        }
      }
    }
  });

});

describe('glossary FAQ', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const NUT_NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 17, 20, 29];
  const nutKey = (n: number) => `faqNut${String(n).padStart(2, '0')}`;

  it('adds three separate FAQ entries for NUTs, keysets and limits, not nested inside the checks entry', () => {
    for (const id of ['faq-nuts', 'faq-keyset', 'faq-limits']) expect(html).toContain(`<details id="${id}">`);
    const checks = html.match(/<details id="faq-checks">[\s\S]*?<\/details>/)?.[0];
    expect(checks).toBeTruthy();
    for (const id of ['faq-nuts', 'faq-keyset', 'faq-limits']) expect(checks, id).not.toContain(`id="${id}"`);
  });

  it('wires data-i18n keys on those entries, and the English copy in the page matches the messages', () => {
    const blocks: Array<[string, string[]]> = [
      ['faq-nuts', ['faqNutsQ', 'faqNutsA', ...NUT_NUMBERS.map(nutKey)]],
      ['faq-keyset', ['faqKeysetQ', 'faqKeysetA', 'faqKeysetActive']],
      ['faq-limits', ['faqLimitsQ', 'faqLimitsA', 'faqLimitsPaused']],
    ];
    for (const [id, keys] of blocks) {
      const block = html.match(new RegExp(`<details id="${id}">[\\s\\S]*?<\\/details>`))?.[0];
      expect(block, id).toBeTruthy();
      for (const key of keys) {
        expect(block, `${id}.${key}`).toContain(`data-i18n="${key}"`);
        expect(block, `${id}.${key}`).toContain(MESSAGES.en[key]);
      }
    }
  });

  it('explains what NUTs are and lists every NUT Auditorcillo shows or checks, in both languages', () => {
    expect(MESSAGES.en.faqNutsQ).toMatch(/what are (the )?NUTs\?/i);
    expect(MESSAGES.es.faqNutsQ).toMatch(/qu[eé] son los NUTs\?/i);
    for (const lang of ['en', 'es'] as const) {
      expect(MESSAGES[lang].faqNutsA).toMatch(/Notation, Usage, and Terminology/);
      for (const n of NUT_NUMBERS) {
        const key = nutKey(n);
        const line = MESSAGES[lang][key];
        expect(line, `${lang}.${key}`).toMatch(new RegExp(`NUT-${String(n).padStart(2, '0')}`));
      }
      for (const missing of [13, 16, 18, 19, 21, 22]) expect(MESSAGES[lang], `${lang}.faqNut${missing}`).not.toHaveProperty(`faqNut${String(missing).padStart(2, '0')}`);
    }
    expect(MESSAGES.en.faqNut00.toLowerCase()).toMatch(/cryptograph|token model/);
    expect(MESSAGES.es.faqNut00.toLowerCase()).toMatch(/criptograf|modelo/);
    expect(MESSAGES.en.faqNut01.toLowerCase()).toMatch(/public keys/);
    expect(MESSAGES.es.faqNut01.toLowerCase()).toMatch(/claves p[uú]blicas/);
    expect(MESSAGES.en.faqNut02.toLowerCase()).toMatch(/keyset/);
    expect(MESSAGES.en.faqNut02.toLowerCase()).toMatch(/fee/);
    expect(MESSAGES.es.faqNut02.toLowerCase()).toMatch(/keyset/);
    expect(MESSAGES.es.faqNut02.toLowerCase()).toMatch(/comisi[oó]n/);
    expect(MESSAGES.en.faqNut03.toLowerCase()).toMatch(/swap/);
    expect(MESSAGES.es.faqNut03.toLowerCase()).toMatch(/intercambio/);
    expect(MESSAGES.en.faqNut04.toLowerCase()).toMatch(/deposit/);
    expect(MESSAGES.en.faqNut04).toMatch(/Lightning/);
    expect(MESSAGES.es.faqNut04.toLowerCase()).toMatch(/dep[oó]sito/);
    expect(MESSAGES.es.faqNut04).toMatch(/Lightning/);
    expect(MESSAGES.en.faqNut05.toLowerCase()).toMatch(/withdrawal/);
    expect(MESSAGES.en.faqNut05).toMatch(/Lightning/);
    expect(MESSAGES.es.faqNut05.toLowerCase()).toMatch(/retiro/);
    expect(MESSAGES.es.faqNut05).toMatch(/Lightning/);
    expect(MESSAGES.en.faqNut06.toLowerCase()).toMatch(/info/);
    expect(MESSAGES.es.faqNut06.toLowerCase()).toMatch(/info/);
    expect(MESSAGES.en.faqNut07.toLowerCase()).toMatch(/state/);
    expect(MESSAGES.es.faqNut07.toLowerCase()).toMatch(/estado/);
    expect(MESSAGES.en.faqNut08.toLowerCase()).toMatch(/fee/);
    expect(MESSAGES.es.faqNut08.toLowerCase()).toMatch(/comi?si[oó]n/);
    expect(MESSAGES.en.faqNut09.toLowerCase()).toMatch(/restore/);
    expect(MESSAGES.es.faqNut09.toLowerCase()).toMatch(/restaur/);
    expect(MESSAGES.en.faqNut10.toLowerCase()).toMatch(/spending conditions/);
    expect(MESSAGES.es.faqNut10.toLowerCase()).toMatch(/condiciones de gasto/);
    expect(MESSAGES.en.faqNut11).toMatch(/P2PK/);
    expect(MESSAGES.es.faqNut11).toMatch(/P2PK/);
    expect(MESSAGES.en.faqNut12).toMatch(/DLEQ/);
    expect(MESSAGES.es.faqNut12).toMatch(/DLEQ/);
    expect(MESSAGES.en.faqNut14).toMatch(/HTLC/);
    expect(MESSAGES.es.faqNut14).toMatch(/HTLC/);
    expect(MESSAGES.en.faqNut15).toMatch(/MPP/);
    expect(MESSAGES.es.faqNut15).toMatch(/MPP/);
    expect(MESSAGES.en.faqNut17).toMatch(/WebSocket/);
    expect(MESSAGES.es.faqNut17).toMatch(/WebSocket/);
    expect(MESSAGES.en.faqNut20.toLowerCase()).toMatch(/signature|quote/);
    expect(MESSAGES.es.faqNut20.toLowerCase()).toMatch(/firma|cotizaci[oó]n/);
    expect(MESSAGES.en.faqNut29.toLowerCase()).toMatch(/batch/);
    expect(MESSAGES.es.faqNut29.toLowerCase()).toMatch(/lote/);
  });

  it('explains what a keyset is, why Auditorcillo checks its ID, and the difference between active and inactive keysets', () => {
    expect(MESSAGES.en.faqKeysetQ).toMatch(/what is a keyset\?/i);
    expect(MESSAGES.es.faqKeysetQ).toMatch(/qu[eé] es un keyset\?/i);
    expect(MESSAGES.en.faqKeysetA.toLowerCase()).toMatch(/public keys/);
    expect(MESSAGES.en.faqKeysetA.toLowerCase()).toMatch(/sign/);
    expect(MESSAGES.en.faqKeysetA.toLowerCase()).toMatch(/id/);
    expect(MESSAGES.en.faqKeysetA.toLowerCase()).toMatch(/deriv/);
    expect(MESSAGES.es.faqKeysetA.toLowerCase()).toMatch(/claves p[uú]blicas/);
    expect(MESSAGES.es.faqKeysetA.toLowerCase()).toMatch(/firma/);
    expect(MESSAGES.es.faqKeysetA.toLowerCase()).toMatch(/id/);
    expect(MESSAGES.es.faqKeysetA.toLowerCase()).toMatch(/deriv/);
    expect(MESSAGES.en.faqKeysetActive.toLowerCase()).toMatch(/active/);
    expect(MESSAGES.en.faqKeysetActive.toLowerCase()).toMatch(/inactive/);
    expect(MESSAGES.es.faqKeysetActive.toLowerCase()).toMatch(/activo/);
    expect(MESSAGES.es.faqKeysetActive.toLowerCase()).toMatch(/inactivo/);
  });

  it('explains deposit and withdrawal limits in sats and the paused score caps', () => {
    expect(MESSAGES.en.faqLimitsQ.toLowerCase()).toMatch(/deposit and withdrawal limits/);
    expect(MESSAGES.es.faqLimitsQ.toLowerCase()).toMatch(/l[ií]mites de carga y retiro/);
    for (const lang of ['en', 'es'] as const) {
      expect(MESSAGES[lang].faqLimitsA).toMatch(/NUT-04/);
      expect(MESSAGES[lang].faqLimitsA).toMatch(/NUT-05/);
      expect(MESSAGES[lang].faqLimitsA.toLowerCase()).toMatch(/sats/);
    }
    expect(MESSAGES.en.faqLimitsA.toLowerCase()).toMatch(/minimum|mininum|min\b/);
    expect(MESSAGES.en.faqLimitsA.toLowerCase()).toMatch(/maximum|max\b/);
    expect(MESSAGES.es.faqLimitsA.toLowerCase()).toMatch(/m[ií]nimo/);
    expect(MESSAGES.es.faqLimitsA.toLowerCase()).toMatch(/m[aá]ximo/);
    expect(MESSAGES.en.faqLimitsPaused.toLowerCase()).toMatch(/paused/);
    expect(MESSAGES.es.faqLimitsPaused.toLowerCase()).toMatch(/pausad/);
    expect(MESSAGES.en.faqLimitsPaused).toMatch(/5/);
    expect(MESSAGES.en.faqLimitsPaused).toMatch(/2/);
    expect(MESSAGES.es.faqLimitsPaused).toMatch(/5/);
    expect(MESSAGES.es.faqLimitsPaused).toMatch(/2/);
  });

  it('links the NUTs and keysets columns and the limit labels to those FAQ entries', () => {
    expect(MESSAGES.en.colNuts).toBe('[faq-nuts]NUTs[/faq-nuts]');
    expect(MESSAGES.es.colNuts).toMatch(/^\[faq-nuts\].+\[\/faq-nuts\]$/);
    expect(MESSAGES.en.colKeysets).toBe('[faq-keyset]Keysets[/faq-keyset]');
    expect(MESSAGES.es.colKeysets).toMatch(/^\[faq-keyset\].+\[\/faq-keyset\]$/);
    expect(MESSAGES.en.limitMint).toMatch(/^\[faq-limits\].+\[\/faq-limits\]$/);
    expect(MESSAGES.es.limitMint).toMatch(/^\[faq-limits\].+\[\/faq-limits\]$/);
    expect(MESSAGES.en.limitMelt).toMatch(/^\[faq-limits\].+\[\/faq-limits\]$/);
    expect(MESSAGES.es.limitMelt).toMatch(/^\[faq-limits\].+\[\/faq-limits\]$/);
    for (const id of ['faq-nuts', 'faq-keyset', 'faq-limits']) {
      expect(app).toMatch(new RegExp(`'${id}': '#${id}'`));
    }
    for (const lang of ['en', 'es'] as const) {
      expect(MESSAGES[lang].faqScoreA).toMatch(/\[faq-nuts\].+\[\/faq-nuts\]/);
      expect(MESSAGES[lang].faqScoreA).toMatch(/\[faq-keyset\].+\[\/faq-keyset\]/);
      expect(MESSAGES[lang].faqScoreA).toMatch(/\[faq-limits\].+\[\/faq-limits\]/);
      expect(MESSAGES[lang].faqChecksA).toMatch(/\[faq-keyset\].+\[\/faq-keyset\]/);
      expect(MESSAGES[lang].faqFraudA).toMatch(/\[faq-keyset\].+\[\/faq-keyset\]/);
      expect(MESSAGES[lang].faqLimitsA).toMatch(/\[faq-nuts\].+\[\/faq-nuts\]/);
      expect(MESSAGES[lang].faqNut02).toMatch(/\[faq-keyset\].+\[\/faq-keyset\]/);
    }
    // The same [faq-…] tokens the cards already use, turned into links by appendLinked.
    expect(app).toMatch(/querySelectorAll\('\[data-i18n\]'\)\) appendLinked\(node, t\(node\.dataset\.i18n\), FAQ_HREFS\)/);
    expect(app).toMatch(/appendLinked\(node, t\('faqScoreA'/);
    // A #faq- click from the mint dialog already closes it, then opens that FAQ entry.
    expect(app).toMatch(/if \(dialog\.open\) dialog\.close\(\);\s*revealFaqHash/);
  });
});

describe('what\'s new', () => {
  it('has a title, a close label and the changelog items in both languages, all non-empty', () => {
    expect(MESSAGES.en.whatsNewTitle).toBe("What's new · v{version}");
    expect(MESSAGES.es.whatsNewTitle).toBe('Novedades · v{version}');
    expect(translate(MESSAGES, 'en', 'whatsNewTitle', { version: APP_VERSION })).toBe(`What's new · v${APP_VERSION}`);
    expect(translate(MESSAGES, 'es', 'whatsNewTitle', { version: APP_VERSION })).toBe(`Novedades · v${APP_VERSION}`);
    expect(MESSAGES.en.closeDialog).toBe('Close');
    expect(MESSAGES.es.closeDialog).toBe('Cerrar');
    expect(MESSAGES.en).not.toHaveProperty('closeMint');
    expect(MESSAGES.es).not.toHaveProperty('closeMint');
    expect(CHANGELOG_KEYS).toEqual(['whatsNewSound', 'whatsNewLimits', 'whatsNewFeeColors', 'whatsNewDiscovery', 'whatsNewIcons', 'whatsNewFaq', 'whatsNewPatch']);
    for (const key of CHANGELOG_KEYS) {
      expect(MESSAGES.en[key].length, `en.${key}`).toBeGreaterThan(0);
      expect(MESSAGES.es[key].length, `es.${key}`).toBeGreaterThan(0);
    }
    for (const key of ['whatsNewScore', 'whatsNewCards', 'whatsNewFees', 'whatsNewLimitLinks']) {
      expect(MESSAGES.en).not.toHaveProperty(key);
      expect(MESSAGES.es).not.toHaveProperty(key);
    }
  });

  it('summarizes the neon sound, deposit and withdrawal limits with their score caps, and the four fee colors', () => {
    expect(MESSAGES.en.whatsNewSound.toLowerCase()).toMatch(/neon/);
    expect(MESSAGES.en.whatsNewSound).toMatch(/five patterns|5 patterns/);
    expect(MESSAGES.en.whatsNewSound.toLowerCase()).toMatch(/synthesiz/);
    expect(MESSAGES.en.whatsNewSound.toLowerCase()).toMatch(/tick/);
    expect(MESSAGES.en.whatsNewSound.toLowerCase()).toMatch(/mute|silence/);
    expect(MESSAGES.es.whatsNewSound.toLowerCase()).toMatch(/ne[oó]n/);
    expect(MESSAGES.es.whatsNewSound).toMatch(/cinco patrones/);
    expect(MESSAGES.es.whatsNewSound.toLowerCase()).toMatch(/sintetiz/);
    expect(MESSAGES.es.whatsNewSound.toLowerCase()).toMatch(/tick/);
    expect(MESSAGES.es.whatsNewSound.toLowerCase()).toMatch(/silenci/);
    expect(MESSAGES.en.whatsNewLimits.toLowerCase()).toMatch(/deposit/);
    expect(MESSAGES.en.whatsNewLimits.toLowerCase()).toMatch(/withdrawal/);
    expect(MESSAGES.en.whatsNewLimits).toMatch(/NUT-04/);
    expect(MESSAGES.en.whatsNewLimits).toMatch(/NUT-05/);
    expect(MESSAGES.en.whatsNewLimits).toMatch(/2/);
    expect(MESSAGES.en.whatsNewLimits).toMatch(/5/);
    expect(MESSAGES.es.whatsNewLimits.toLowerCase()).toMatch(/carga/);
    expect(MESSAGES.es.whatsNewLimits.toLowerCase()).toMatch(/retiro/);
    expect(MESSAGES.es.whatsNewLimits).toMatch(/NUT-04/);
    expect(MESSAGES.es.whatsNewLimits).toMatch(/NUT-05/);
    expect(MESSAGES.es.whatsNewLimits).toMatch(/2/);
    expect(MESSAGES.es.whatsNewLimits).toMatch(/5/);
    expect(MESSAGES.en.whatsNewFeeColors.toLowerCase()).toMatch(/four colors|four colours/);
    expect(MESSAGES.es.whatsNewFeeColors.toLowerCase()).toMatch(/cuatro colores/);
    expect(MESSAGES.en.whatsNewFeeColors.toLowerCase()).toMatch(/measured/);
    expect(MESSAGES.en.whatsNewFeeColors.toLowerCase()).toMatch(/estimated/);
    expect(MESSAGES.es.whatsNewFeeColors.toLowerCase()).toMatch(/medida/);
    expect(MESSAGES.es.whatsNewFeeColors.toLowerCase()).toMatch(/estimada/);
  });

  it('says that mints announced on Nostr join the ranking by themselves and only get public checks, never sats', () => {
    expect(MESSAGES.en.whatsNewDiscovery).toMatch(/Nostr/);
    expect(MESSAGES.en.whatsNewDiscovery).toMatch(/NIP-87/);
    expect(MESSAGES.en.whatsNewDiscovery.toLowerCase()).toMatch(/public checks/);
    expect(MESSAGES.en.whatsNewDiscovery.toLowerCase()).toMatch(/never.*sats/);
    expect(MESSAGES.es.whatsNewDiscovery).toMatch(/Nostr/);
    expect(MESSAGES.es.whatsNewDiscovery).toMatch(/NIP-87/);
    expect(MESSAGES.es.whatsNewDiscovery.toLowerCase()).toMatch(/chequeos públicos/);
    expect(MESSAGES.es.whatsNewDiscovery.toLowerCase()).toMatch(/nunca.*sats/);
    expect(MESSAGES.en.whatsNewDiscovery.toLowerCase()).toMatch(/7-day|7 days|seven days/);
    expect(MESSAGES.es.whatsNewDiscovery.toLowerCase()).toMatch(/7 días|siete días/);
    expect(MESSAGES.en.whatsNewDiscovery.toLowerCase()).toMatch(/4 hours|four hours/);
    expect(MESSAGES.es.whatsNewDiscovery.toLowerCase()).toMatch(/4 horas|cuatro horas/);
  });

  it('says mint icons are stored and served from this site, and that the page no longer loads them from elsewhere', () => {
    expect(MESSAGES.en.whatsNewIcons.toLowerCase()).toMatch(/icon/);
    expect(MESSAGES.es.whatsNewIcons.toLowerCase()).toMatch(/icono|ícono/);
    expect(MESSAGES.en.whatsNewIcons.toLowerCase()).toMatch(/this site|itself|our site|here/);
    expect(MESSAGES.es.whatsNewIcons.toLowerCase()).toMatch(/este sitio|este mismo sitio|aquí|propias/);
    expect(MESSAGES.en.whatsNewIcons.toLowerCase()).toMatch(/external|another server|other servers|from the mint/);
    expect(MESSAGES.es.whatsNewIcons.toLowerCase()).toMatch(/extern|ajen|de los mints|otro servidor/);
  });

  it('says the FAQ now explains NUTs, keysets and limits, with links, and that the version is in the header', () => {
    expect(MESSAGES.en.whatsNewFaq).toMatch(/FAQ|NUT/);
    expect(MESSAGES.es.whatsNewFaq).toMatch(/FAQ|NUT/);
    expect(MESSAGES.en.whatsNewFaq).toMatch(/NUT/);
    expect(MESSAGES.es.whatsNewFaq).toMatch(/NUT/);
    expect(MESSAGES.en.whatsNewFaq.toLowerCase()).toMatch(/keyset/);
    expect(MESSAGES.es.whatsNewFaq.toLowerCase()).toMatch(/keyset/);
    expect(MESSAGES.en.whatsNewFaq.toLowerCase()).toMatch(/limit/);
    expect(MESSAGES.es.whatsNewFaq.toLowerCase()).toMatch(/l[ií]mite/);
    expect(MESSAGES.en.whatsNewFaq.toLowerCase()).toMatch(/link|linked/);
    expect(MESSAGES.es.whatsNewFaq.toLowerCase()).toMatch(/enlace|v[ií]nculo|hiperv[ií]nculo/);
    expect(MESSAGES.en.whatsNewFaq.toLowerCase()).toMatch(/version/);
    expect(MESSAGES.en.whatsNewFaq.toLowerCase()).toMatch(/header|top bar|topbar/);
    expect(MESSAGES.es.whatsNewFaq.toLowerCase()).toMatch(/versi[oó]n/);
    expect(MESSAGES.es.whatsNewFaq.toLowerCase()).toMatch(/encabezado|header|barra/);
  });

  it('adds a brief patch line in both languages after the 0.2.0 notes, without technical detail', () => {
    expect(CHANGELOG_KEYS.at(-1)).toBe('whatsNewPatch');
    expect(MESSAGES.en.whatsNewPatch).toBe('Patched bugs related to help links in mint cards.');
    expect(MESSAGES.es.whatsNewPatch).toBe('Se parchearon errores relacionados a los enlaces de ayuda en las tarjetas.');
    expect(MESSAGES.en.whatsNewPatch.toLowerCase()).toMatch(/patch/);
    expect(MESSAGES.en.whatsNewPatch.toLowerCase()).toMatch(/help links/);
    expect(MESSAGES.en.whatsNewPatch.toLowerCase()).toMatch(/card/);
    expect(MESSAGES.es.whatsNewPatch.toLowerCase()).toMatch(/parche/);
    expect(MESSAGES.es.whatsNewPatch.toLowerCase()).toMatch(/enlaces de ayuda/);
    expect(MESSAGES.es.whatsNewPatch.toLowerCase()).toMatch(/tarjeta/);
    for (const lang of ['en', 'es'] as const) {
      expect(MESSAGES[lang].whatsNewPatch).not.toMatch(/\[faq-|<>|FAQ_HREF|marker/i);
    }
  });

  it('renders the site version in the left of the topbar from CHANGELOG_VERSION, with no hardcoded v0.2.0 in the markup', () => {
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    const topbar = html.slice(html.indexOf('class="topbar"'), html.indexOf('class="page"'));
    expect(topbar).toMatch(/class="topbar-version"[^>]*data-i18n="topbarVersion"/);
    expect(topbar.indexOf('topbar-version')).toBeGreaterThan(topbar.indexOf('topbar-mark'));
    expect(topbar.indexOf('topbar-version')).toBeLessThan(topbar.indexOf('topbar-actions'));
    expect(topbar).not.toMatch(/v\d+\.\d+\.\d+/);
    expect(MESSAGES.en.topbarVersion).toBe('v{version}');
    expect(MESSAGES.es.topbarVersion).toBe('v{version}');
    expect(translate(MESSAGES, 'en', 'topbarVersion', { version: APP_VERSION })).toBe(`v${APP_VERSION}`);
    expect(translate(MESSAGES, 'es', 'topbarVersion', { version: APP_VERSION })).toBe(`v${APP_VERSION}`);
  });

  it('wires a header button and a shared what\'s-new dialog in index.html, with no hardcoded copy in the list', () => {
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<button type="button" class="whats-new-open" id="whats-new-open"[^>]*data-i18n-aria="whatsNewTitle"[^>]*data-i18n-title="whatsNewTitle"/);
    expect(html).toMatch(/<nav class="langs"/);
    expect(html.indexOf('id="whats-new-open"')).toBeLessThan(html.indexOf('class="langs"'));
    expect(html).toContain('id="whats-new"');
    expect(html).toContain('id="whats-new-title"');
    expect(html).toContain('data-i18n="whatsNewTitle"');
    expect(html).toContain('id="whats-new-close"');
    expect(html).toContain('data-i18n-aria="closeDialog"');
    expect(html).toMatch(/<ul id="whats-new-list" class="whats-new-list"><\/ul>/);
  });

  it('uses a stroke note icon in the header button, with the same weight as the sound icons', () => {
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    const icon = html.slice(html.indexOf('id="whats-new-open"'), html.indexOf('id="sound-toggle"'));
    expect(icon).toMatch(/<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">/);
    expect(icon).toMatch(/fill="none"/);
    expect(icon).toMatch(/stroke="currentColor"/);
    expect(icon).toMatch(/stroke-width="1.7"/);
    expect(icon).toMatch(/stroke-linecap="round"/);
    expect(icon).toMatch(/stroke-linejoin="round"/);
    expect(icon).not.toMatch(/M12 2\.1/);
    expect(icon).toMatch(/v5h5/);
    expect(icon.match(/h\d/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    const d = icon.match(/\sd="([^"]+)"/)?.[1] ?? '';
    const stroke = Number(icon.match(/stroke-width="([\d.]+)"/)?.[1]);
    const sheetBottom = 21;
    const foldSeam = 8;
    const lines = [...d.matchAll(/M8 ([\d.]+)h/g)].map((m) => Number(m[1]));
    expect(lines.length).toBeGreaterThanOrEqual(2);
    const half = stroke / 2;
    const innerTop = foldSeam + half;
    const innerBottom = sheetBottom - half;
    expect(Math.min(...lines) - half).toBeGreaterThan(innerTop);
    expect(Math.max(...lines) + half).toBeLessThan(innerBottom);
    const edges = [innerTop, ...lines.flatMap((y) => [y - half, y + half]), innerBottom];
    const gaps = edges.filter((_, i) => i % 2 === 0).map((start, i) => edges[i * 2 + 1] - start);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    for (const gap of gaps) expect(Math.abs(gap - mean)).toBeLessThan(0.2);
  });
});

describe('neon sound toggle', () => {
  it('labels the header sound button in both languages', () => {
    expect(MESSAGES.en.soundOn).toBe('Neon sound on');
    expect(MESSAGES.en.soundOff).toBe('Neon sound off');
    expect(MESSAGES.es.soundOn).toBe('Sonido de neón activado');
    expect(MESSAGES.es.soundOff).toBe('Sonido de neón desactivado');
  });

  it('places a compact sound button in the header actions, before the language switch', () => {
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<button type="button" class="sound-toggle" id="sound-toggle"[^>]*aria-pressed="true"/);
    expect(html).toContain('class="sound-on"');
    expect(html).toContain('class="sound-off"');
    expect(html.indexOf('id="sound-toggle"')).toBeLessThan(html.indexOf('class="langs"'));
    expect(html.indexOf('id="sound-toggle"')).toBeGreaterThan(html.indexOf('class="topbar-actions"'));
  });
});

describe('limit texts', () => {
  it('reads naturally with the number formatted for each language', () => {
    expect(translate(MESSAGES, 'es', 'limitBetween', { min: '1', max: '500.000' })).toBe('1 – 500.000 sats');
    expect(translate(MESSAGES, 'en', 'limitBetween', { min: '1', max: '500,000' })).toBe('1 – 500,000 sats');
    expect(translate(MESSAGES, 'es', 'limitFrom', { min: '10' })).toBe('Desde 10 sats');
    expect(translate(MESSAGES, 'en', 'limitFrom', { min: '10' })).toBe('From 10 sats');
    expect(MESSAGES.es.limitFromOne).toBe('Desde 1 sat');
    expect(MESSAGES.en.limitFromOne).toBe('From 1 sat');
    expect(translate(MESSAGES, 'es', 'limitUpTo', { max: '500.000' })).toBe('Hasta 500.000 sats');
    expect(translate(MESSAGES, 'en', 'limitUpTo', { max: '500,000' })).toBe('Up to 500,000 sats');
    expect(MESSAGES.es.limitUpToOne).toBe('Hasta 1 sat');
    expect(MESSAGES.en.limitUpToOne).toBe('Up to 1 sat');
    expect(MESSAGES.es.limitNone).toBe('Sin tope declarado');
    expect(MESSAGES.en.limitNone).toBe('No limit declared');
    expect(MESSAGES.es.limitPaused).toBe('Pausado');
    expect(MESSAGES.en.limitPaused).toBe('Paused');
    expect(plainText(MESSAGES.es.limitMint)).toBe('Límite de carga');
    expect(plainText(MESSAGES.es.limitMelt)).toBe('Límite de retiro');
    expect(plainText(MESSAGES.en.limitMint)).toBe('Deposit limit');
    expect(plainText(MESSAGES.en.limitMelt)).toBe('Withdrawal limit');
  });

  it('says in the score FAQ, in both languages, that paused withdrawals and deposits cap the score with the numbers the model uses', () => {
    for (const lang of ['en', 'es'] as const) {
      const text = plainText(translate(MESSAGES, lang, 'faqScoreA', { availability: 40, nuts: 30, keysets: 20, info: 10 }));
      expect(text, lang).toContain(lang === 'es' ? `retiros pausados (NUT-05) no pasa de ${SCORE.pausedCap.melt}` : `withdrawals (NUT-05) paused scores at most ${SCORE.pausedCap.melt}`);
      expect(text, lang).toContain(lang === 'es' ? `depósitos pausados (NUT-04), de ${SCORE.pausedCap.mint}` : `deposits (NUT-04) paused, at most ${SCORE.pausedCap.mint}`);
      expect(text, lang).toMatch(lang === 'es' ? /topes de carga y retiro solo informan/ : /deposit and withdrawal limits are only informational/i);
    }
  });
});

describe('discovered mints', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

  it('names the badge in both languages', () => {
    expect(MESSAGES.en.discovered).toBe('Discovered');
    expect(MESSAGES.es.discovered).toBe('Descubierto');
  });

  it('tags a discovered mint with a chip of an existing tone that links to its FAQ entry, and only a mint marked exactly true', () => {
    const status = app.match(/function keyStatuses\(m, fee\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(status).toMatch(/m\.discovered === true\) items\.push\(\{ text: t\('discovered'\), tier: 'info', faq: 'faq-discovered' \}\)/);
    expect(css).toMatch(/\.chip\.info \{/);
    expect(app).toContain("'faq-discovered': '#faq-discovered'");
    // The card and the dialog both build their chips from keyStatuses, so the badge needs no second place.
    expect(app).toMatch(/chips: statuses\.map\(statusChip\)/);
    expect(app).toMatch(/chips: \[\.\.\.keyStatuses\(m, view\.fee\)\.map\(statusChip\)/);
  });

  it('adds a separate FAQ entry in the same <details> format, wired to its i18n keys with the English copy matching', () => {
    const block = html.match(/<details id="faq-discovered">[\s\S]*?<\/details>/)?.[0];
    expect(block).toBeTruthy();
    expect(block).toMatch(/<summary data-i18n="faqDiscoveredQ">/);
    expect(block).toMatch(/<p class="faq-a" data-i18n="faqDiscoveredA">/);
    expect(block).toContain(MESSAGES.en.faqDiscoveredQ);
    expect(block).toContain(MESSAGES.en.faqDiscoveredA);
    expect(html.match(/<details id="faq-checks">[\s\S]*?<\/details>/)?.[0]).not.toContain('faq-discovered');
    expect(html.match(/<details /g)?.length).toBe(html.match(/<\/details>/g)?.length);
  });

  it('explains Discovered against curated mints in English and Spanish: found on Nostr, public checks only, never sats, warning to check first', () => {
    expect(MESSAGES.en.faqDiscoveredQ).toMatch(/Discovered/);
    expect(MESSAGES.es.faqDiscoveredQ).toMatch(/Descubierto/);
    const en = plainText(MESSAGES.en.faqDiscoveredA).toLowerCase();
    const es = plainText(MESSAGES.es.faqDiscoveredA).toLowerCase();
    for (const pattern of [/curated/, /by hand/, /nostr/, /nip-87/, /public checks/, /never.*sats/, /offline/, /yourself|your own/]) expect(en, String(pattern)).toMatch(pattern);
    for (const pattern of [/curad/, /a mano/, /nostr/, /nip-87/, /chequeos públicos/, /nunca.*sats/, /sin conexión/, /por tu cuenta/]) expect(es, String(pattern)).toMatch(pattern);
  });

  it('links its answer to the public checks and the score with the same link tokens as the rest of the FAQ', () => {
    for (const lang of ['en', 'es'] as const) {
      const text = MESSAGES[lang].faqDiscoveredA;
      expect(text, lang).toMatch(/\[faq-checks\][^[]+\[\/faq-checks\]/);
      expect(text, lang).toMatch(/\[faq-score\][^[]+\[\/faq-score\]/);
      for (const id of [...text.matchAll(/\[(faq-[a-z]+)\]/g)].map((m) => m[1])) expect(html, id).toContain(`<details id="${id}">`);
    }
  });

});

  it('mentions the tag in the v0.2.0 notes, and that icons are checked for format and size', () => {
    expect(MESSAGES.en.whatsNewDiscovery).toMatch(/“Discovered”/);
    expect(MESSAGES.es.whatsNewDiscovery).toMatch(/«Descubierto»/);
    expect(MESSAGES.en.whatsNewIcons.toLowerCase()).toMatch(/format and size/);
    expect(MESSAGES.es.whatsNewIcons.toLowerCase()).toMatch(/formato y tamaño/);
  });

describe('FAQ link tokens in the UI', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const hrefs = { 'faq-limits': '#faq-limits' } as const;

  const markedKeys = (messages: typeof MESSAGES) => {
    const keys = new Set<string>();
    for (const lang of ['en', 'es'] as const) {
      for (const [key, value] of Object.entries(messages[lang])) {
        if (typeof value === 'string' && parseLinkedText(value).some((part) => part.type === 'link')) keys.add(key);
      }
    }
    return [...keys].sort();
  };

  /** A minimal DOM so we can assert the real <a href> that appendLinked would produce from a label. */
  const paint = (text: string, links: Record<string, string>) => {
    const kids: Array<{ tag?: string; href?: string; text: string }> = [];
    for (const part of parseLinkedText(text)) {
      const href = part.type === 'link' ? links[part.id] : undefined;
      kids.push(href ? { tag: 'a', href, text: part.value } : { text: part.value });
    }
    return { text: kids.map((k) => k.text).join(''), links: kids.filter((k) => k.tag === 'a') };
  };

  it('renders Deposit limit and Withdrawal limit, and the Spanish labels, as links to #faq-limits, never as raw [faq-limits] markers', () => {
    const cases = [
      ['en', 'limitMint', 'Deposit limit'],
      ['en', 'limitMelt', 'Withdrawal limit'],
      ['es', 'limitMint', 'Límite de carga'],
      ['es', 'limitMelt', 'Límite de retiro'],
    ] as const;
    for (const [lang, key, label] of cases) {
      const painted = paint(MESSAGES[lang][key], hrefs);
      expect(painted.text, `${lang}.${key}`).toBe(label);
      expect(painted.text, `${lang}.${key}`).not.toMatch(/\[faq-/);
      expect(painted.links, `${lang}.${key}`).toEqual([{ tag: 'a', href: '#faq-limits', text: label }]);
    }
    // The card peek, the touch detail and the dialog all build these rows with metaItem / metaItems.
    const metaItem = app.match(/function metaItem\([\s\S]*?\n\}/)?.[0] ?? '';
    const metaItems = app.match(/const metaItems =[\s\S]*?\n\};/)?.[0] ?? '';
    expect(metaItem).toMatch(/appendLinked\(el\('span'\), label, FAQ_HREFS\)/);
    expect(metaItem).not.toMatch(/el\('span',\s*label\)/);
    expect(metaItems).toMatch(/appendLinked\(el\('span'\), t\(key\), FAQ_HREFS\)/);
    expect(metaItems).not.toMatch(/el\('span',\s*t\(key\)\)/);
  });

  it('never paints a [id]…[/id] i18n string raw: every marked key goes through appendLinked, or through plainText where a link cannot go', () => {
    const keys = markedKeys(MESSAGES);
    expect(keys.length).toBeGreaterThan(0);
    const htmlKeys = new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]));
    // data-i18n is filled with appendLinked in applyStatic; attributes cannot hold a link.
    for (const attr of ['data-i18n-aria', 'data-i18n-title', 'data-i18n-placeholder'] as const) {
      for (const key of [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, 'g'))].map((m) => m[1])) {
        expect(keys, `${attr}=${key}`).not.toContain(key);
      }
    }
    expect(app).toMatch(/querySelectorAll\('\[data-i18n\]'\)\) appendLinked\(node, t\(node\.dataset\.i18n\), FAQ_HREFS\)/);
    const calls = (fn: string) => {
      const found: string[] = [];
      for (let from = 0; ;) {
        const at = app.indexOf(`${fn}(`, from);
        if (at < 0) break;
        let i = at + fn.length + 1, depth = 1;
        while (i < app.length && depth) {
          if (app[i] === '(') depth += 1;
          else if (app[i] === ')') depth -= 1;
          i += 1;
        }
        found.push(app.slice(at, i));
        from = i;
      }
      return found;
    };
    const tKeys = (fn: string) => new Set(calls(fn).flatMap((c) => [...c.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1])));
    const viaAppendKeys = tKeys('appendLinked');
    const viaPlainKeys = tKeys('plainText');
    // Dynamic keys: part columns (t(labelKey)), check summaries (checks.text) and limit labels (t(key)).
    expect(app).toMatch(/appendLinked\(el\('span'\), t\(labelKey\), FAQ_HREFS\)/);
    expect(app).toMatch(/plainText\(t\(labelKey\)\)/);
    expect(app).toMatch(/appendLinked\(el\('span', '', `chip \$\{checks\.tier\}`\), checks\.text, FAQ_HREFS\)/);
    expect(app).toMatch(/plainText\(checks\.text\)/);
    expect(app).toMatch(/appendLinked\(el\('span'\), label, FAQ_HREFS\)/);
    expect(app).toMatch(/appendLinked\(el\('span'\), t\(key\), FAQ_HREFS\)/);
    const dynamic = new Set(['colAvailability', 'colNuts', 'colKeysets', 'colFees', 'colInfo', 'checksPassed', 'limitMint', 'limitMelt']);
    const leftovers = keys.filter((key) => !htmlKeys.has(key) && !viaAppendKeys.has(key) && !viaPlainKeys.has(key) && !dynamic.has(key));
    expect(leftovers, leftovers.join(', ')).toEqual([]);
    // Changelog items and fee captions are painted with el(..., t(key)), so they must stay free of tokens.
    for (const key of CHANGELOG_KEYS) expect(keys, key).not.toContain(key);
  });
});
