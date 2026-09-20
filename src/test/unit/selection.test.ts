import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { selectionToRange } from '../../selection';

const lineLength = (line: number) => 10 + line; // line 0 is 10 chars, line 1 is 11, ...

describe('selectionToRange', () => {
	it('links the cursor line for an empty selection', () => {
		assert.deepEqual(selectionToRange({ line: 4, character: 3 }, { line: 4, character: 3 }, { includeColumns: false, lineLength }), { start: 5, end: 5 });
	});

	it('does not add columns to an empty selection even when asked', () => {
		assert.deepEqual(selectionToRange({ line: 4, character: 3 }, { line: 4, character: 3 }, { includeColumns: true, lineLength }), { start: 5, end: 5 });
	});

	it('converts 0-based lines to 1-based inclusive lines', () => {
		assert.deepEqual(selectionToRange({ line: 2, character: 0 }, { line: 3, character: 4 }, { includeColumns: false, lineLength }), { start: 3, end: 4 });
	});

	it('drops the trailing line when the selection ends at column 0', () => {
		assert.deepEqual(selectionToRange({ line: 0, character: 0 }, { line: 2, character: 0 }, { includeColumns: false, lineLength }), { start: 1, end: 2 });
	});

	it('keeps a single-line selection that ends at column 0 of the same line', () => {
		assert.deepEqual(selectionToRange({ line: 0, character: 0 }, { line: 0, character: 0 }, { includeColumns: false, lineLength }), { start: 1, end: 1 });
	});

	it('adds 1-based columns with an exclusive end', () => {
		assert.deepEqual(selectionToRange({ line: 2, character: 2 }, { line: 3, character: 4 }, { includeColumns: true, lineLength }), {
			start: 3,
			end: 4,
			startColumn: 3,
			endColumn: 5,
		});
	});

	it('ends columns at the end of the previous line when the selection ends at column 0', () => {
		assert.deepEqual(selectionToRange({ line: 0, character: 0 }, { line: 2, character: 0 }, { includeColumns: true, lineLength }), {
			start: 1,
			end: 2,
			startColumn: 1,
			endColumn: 12, // line index 1 is 11 characters long
		});
	});
});
