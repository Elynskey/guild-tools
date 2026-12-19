import { describe, expect, it } from 'vitest';
import { parseCharacter } from './MythicPlusComp';

describe('parseCharacter', () => {
  it('reads a bare name as the guild realm', () => {
    expect(parseCharacter(' Narima ')).toEqual({ name: 'Narima', realm: null });
  });

  it('splits Name-Realm, and spaces out a realm written without spaces (as the calendar does)', () => {
    expect(parseCharacter('Odarn-ArgentDawn')).toEqual({ name: 'Odarn', realm: 'Argent Dawn' });
    expect(parseCharacter('Zakainu-Feathermoon')).toEqual({ name: 'Zakainu', realm: 'Feathermoon' });
    expect(parseCharacter('Devorn-The Scryers')).toEqual({ name: 'Devorn', realm: 'The Scryers' });
  });
});
