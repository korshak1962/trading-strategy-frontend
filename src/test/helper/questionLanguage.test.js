// guide_translation T1 / §3.3: the language of a Helper question decides the guide link's `lang`.
import { describe, expect, it } from 'vitest';
import {
  LAST_QUESTION_LANG_KEY, detectQuestionLanguage, guideLangForQuestion, lastQuestionLanguage,
  rememberQuestionLanguage, translateLanguages, translateOffered,
} from '../../helper/questionLanguage';

const STATUS = {
  available: true,
  translate: { available: true, reason: null, languages: [{ code: 'ru', name: 'Russian', nativeName: 'Русский' }] },
};

const memoryStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};

describe('detectQuestionLanguage', () => {
  it('Russian', () => {
    expect(detectQuestionLanguage('Как запустить оптимизацию?')).toBe('ru');
  });

  it('Russian with English UI labels in bold / code / URLs still Russian', () => {
    expect(detectQuestionLanguage('Почему кнопка **Run Optimization** серая, а `DAY` не выбирается?')).toBe('ru');
    expect(detectQuestionLanguage('Что значит https://example.com/very/long/english/path здесь')).toBe('ru');
  });

  it('mixed below 60 % Cyrillic → null', () => {
    expect(detectQuestionLanguage('How do I use the Optimize mode with SMA crossover, пожалуйста')).toBeNull();
  });

  it('a Cyrillic share of exactly 60 % counts', () => {
    expect(detectQuestionLanguage('абвгде abcd')).toBe('ru'); // 6 of 10 letters
    expect(detectQuestionLanguage('абвгд abcde')).toBeNull(); // 5 of 10
  });

  it('Ukrainian-only letters → uk', () => {
    expect(detectQuestionLanguage('Як запустити оптимізацію?')).toBe('uk');
    expect(detectQuestionLanguage('Що таке ґрати і є')).toBe('uk');
  });

  it('English, short or empty → null', () => {
    expect(detectQuestionLanguage('How do I run a backtest?')).toBeNull();
    expect(detectQuestionLanguage('Да?')).toBeNull();
    expect(detectQuestionLanguage('')).toBeNull();
    expect(detectQuestionLanguage(null)).toBeNull();
    expect(detectQuestionLanguage('**Кнопка** `код`')).toBeNull();
  });
});

describe('guideLangForQuestion', () => {
  it('a language on the allow-list goes into the link', () => {
    expect(guideLangForQuestion('Как запустить оптимизацию?', STATUS)).toBe('ru');
  });

  it('uk is not on the allow-list → null', () => {
    expect(guideLangForQuestion('Як запустити оптимізацію?', STATUS)).toBeNull();
  });

  it('no translate in status / disabled / guide missing → null; no API key still offered (cached sections)', () => {
    expect(guideLangForQuestion('Как запустить оптимизацию?', {})).toBeNull();
    expect(guideLangForQuestion('Как запустить оптимизацию?', null)).toBeNull();
    const t = (available, reason) => ({ translate: { ...STATUS.translate, available, reason } });
    expect(guideLangForQuestion('Как запустить оптимизацию?', t(false, 'DISABLED'))).toBeNull();
    expect(guideLangForQuestion('Как запустить оптимизацию?', t(false, 'GUIDE_MISSING'))).toBeNull();
    expect(guideLangForQuestion('Как запустить оптимизацию?', t(false, 'NO_API_KEY'))).toBe('ru');
  });

  it('translateLanguages / translateOffered', () => {
    expect(translateLanguages(STATUS).map((l) => l.code)).toEqual(['ru']);
    expect(translateLanguages({ translate: { languages: null } })).toEqual([]);
    expect(translateOffered({ translate: { available: true, languages: [] } })).toBe(false);
  });
});

describe('last question language', () => {
  it('is remembered and cleared', () => {
    const s = memoryStorage();
    rememberQuestionLanguage('Как запустить оптимизацию?', s);
    expect(s.getItem(LAST_QUESTION_LANG_KEY)).toBe('ru');
    expect(lastQuestionLanguage(s)).toBe('ru');
    rememberQuestionLanguage('How do I run it?', s);
    expect(lastQuestionLanguage(s)).toBeNull();
  });

  it('a throwing storage is ignored', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(() => rememberQuestionLanguage('Как запустить оптимизацию?', bad)).not.toThrow();
    expect(lastQuestionLanguage(bad)).toBeNull();
  });
});
