import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPermalink, encodePath, formatAnchor } from '../../link';

describe('formatAnchor', () => {
	it('formats a single line', () => {
		assert.equal(formatAnchor({ start: 7, end: 7 }), 'L7');
	});
	it('formats a line range', () => {
		assert.equal(formatAnchor({ start: 7, end: 12 }), 'L7-L12');
	});
	it('formats columns the way GitHub does', () => {
		assert.equal(formatAnchor({ start: 7, end: 7, startColumn: 3, endColumn: 9 }), 'L7C3-L7C9');
		assert.equal(formatAnchor({ start: 7, end: 12, startColumn: 3, endColumn: 9 }), 'L7C3-L12C9');
	});
});

describe('encodePath', () => {
	it('keeps slashes and encodes each segment', () => {
		assert.equal(encodePath('src/my file.ts'), 'src/my%20file.ts');
		assert.equal(encodePath('a#b/c?d&e.ts'), 'a%23b/c%3Fd%26e.ts');
		assert.equal(encodePath('src/über.ts'), 'src/%C3%BCber.ts');
	});
});

describe('buildPermalink', () => {
	it('builds a blob URL pinned to the commit', () => {
		const url = buildPermalink(
			{ host: 'github.com', owner: 'acme', repo: 'widgets' },
			'0123456789abcdef0123456789abcdef01234567',
			'src/app.ts',
			{ start: 3, end: 4 },
		);
		assert.equal(url, 'https://github.com/acme/widgets/blob/0123456789abcdef0123456789abcdef01234567/src/app.ts#L3-L4');
	});
	it('uses the enterprise host when given', () => {
		const url = buildPermalink({ host: 'github.example.com', owner: 'acme', repo: 'widgets' }, 'abc', 'README.md', { start: 1, end: 1 });
		assert.equal(url, 'https://github.example.com/acme/widgets/blob/abc/README.md#L1');
	});
});
