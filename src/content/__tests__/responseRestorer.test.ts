// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { restoreTokensInContainer } from '../guard/responseRestorer';
import { GuardEngineClient } from '../guard/messaging';

function makeClient(mapping: Record<string, string>, hasSession = true): GuardEngineClient {
  return {
    scan: vi.fn(),
    apply: vi.fn(),
    restore: vi.fn(async (token: string) => ({
      restoredText: hasSession && mapping[token] ? mapping[token] : token,
      hasSession,
    })),
    reportHealth: vi.fn(),
  };
}

describe('Phase 4 ResponseRestorer (jsdom)', () => {
  it('restores repeated tokens with subtle underline and "Restored locally" tooltip', async () => {
    const container = document.createElement('div');
    const p = document.createElement('p');
    p.textContent = 'Hello <PERSON_1>, your trip to <LOCATION_1> is confirmed, <PERSON_1>.';
    container.appendChild(p);

    const client = makeClient({
      '<PERSON_1>': 'Rahul Sharma',
      '<LOCATION_1>': 'Bengaluru',
    });

    const count = await restoreTokensInContainer(container, client);
    expect(count).toBe(3);
    expect(container.textContent).toBe(
      'Hello Rahul Sharma, your trip to Bengaluru is confirmed, Rahul Sharma.'
    );

    const spans = container.querySelectorAll('[data-ps-restored="true"]');
    expect(spans).toHaveLength(3);
    expect(spans[0].getAttribute('title')).toBe('Restored locally');
  });

  it('handles tokens split across adjacent text nodes and nested elements', async () => {
    const container = document.createElement('div');

    // Split text nodes
    const p1 = document.createElement('p');
    p1.appendChild(document.createTextNode('Dear <PER'));
    p1.appendChild(document.createTextNode('SON_1>, welcome!'));
    container.appendChild(p1);

    // Nested elements
    const p2 = document.createElement('p');
    const s1 = document.createElement('span');
    s1.textContent = '<LOC';
    const b = document.createElement('b');
    b.textContent = 'ATION_1';
    const s2 = document.createElement('span');
    s2.textContent = '>';
    p2.appendChild(s1);
    p2.appendChild(b);
    p2.appendChild(s2);
    container.appendChild(p2);

    const client = makeClient({
      '<PERSON_1>': 'Priya',
      '<LOCATION_1>': 'Pune',
    });

    const count = await restoreTokensInContainer(container, client);
    expect(count).toBe(2);
    expect(p1.textContent).toBe('Dear Priya, welcome!');
    expect(p2.textContent).toBe('Pune');
  });

  it('handles HTML-escaped (&lt;PERSON_1&gt;), markdown-escaped (\\<PERSON\\_1\\>), and [[TYPE_N]] wire tokens', async () => {
    const container = document.createElement('div');
    const p = document.createElement('p');
    p.textContent = 'Escaped &lt;PERSON_1&gt;, markdown \\<PERSON\\_1\\>, wire [[PERSON_1]] at [[ADDRESS_1]] and \\[\\[PERSON\\_1\\]\\].';
    container.appendChild(p);

    const client = makeClient({ '<PERSON_1>': 'Rahul Sharma', '<ADDRESS_1>': '42 MG Road' });
    const count = await restoreTokensInContainer(container, client);
    expect(count).toBe(5);
    expect(p.textContent).toBe(
      'Escaped Rahul Sharma, markdown Rahul Sharma, wire Rahul Sharma at 42 MG Road and Rahul Sharma.'
    );
  });

  it('ignores partial tokens and degrades gracefully when mapping is empty or lost', async () => {
    const container = document.createElement('div');
    const p = document.createElement('p');
    p.textContent = 'Partial <PERSON_ and unknown <PERSON_1>.';
    container.appendChild(p);

    const emptyClient = makeClient({}, false);
    const count = await restoreTokensInContainer(container, emptyClient);
    expect(count).toBe(0);
    expect(p.textContent).toBe('Partial <PERSON_ and unknown <PERSON_1>.');
  });

  it('never uses innerHTML in responseRestorer.ts', () => {
    const code = fs.readFileSync(path.resolve('src/content/guard/responseRestorer.ts'), 'utf-8');
    expect(code).not.toMatch(/\.innerHTML\b/);
  });
});
