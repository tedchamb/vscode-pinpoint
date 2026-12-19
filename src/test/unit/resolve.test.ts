import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchesLines } from '../../resolve';

describe('matchesLines', () => {
	it('handles mixed line endings and only ignores a BOM at the start of the file', () => {
		const content = '\uFEFFfirst\r\nsecond\rthird\n\uFEFFfourth';
		assert.ok(matchesLines(content, 1, ['first']));
		assert.ok(matchesLines(content, 2, ['second', 'third']));
		assert.ok(matchesLines(content, 4, ['\uFEFFfourth']));
		assert.ok(!matchesLines(content, 4, ['fourth']));
	});

	it('distinguishes empty lines from lines beyond the file', () => {
		assert.ok(matchesLines('', 1, ['']));
		assert.ok(matchesLines('a\r\n\n', 2, ['', '']));
		assert.ok(!matchesLines('a\r\n', 2, ['', '']));
		assert.ok(!matchesLines('a', 2, ['']));
	});

	it('matches complete lines, not prefixes or shifted content', () => {
		assert.ok(!matchesLines('one\ntwo', 1, ['one', 'tw']));
		assert.ok(!matchesLines('one\ntwo', 1, ['two']));
		assert.ok(!matchesLines('one\ntwo', 2, ['two!']));
	});
});
