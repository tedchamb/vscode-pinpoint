/**
 * Converting an editor selection into the line range that goes into a link.
 * No `vscode` imports so it can be unit tested with plain Node; a
 * `vscode.Position` satisfies `Pos` structurally.
 */
import type { LineRange } from './link';

/** A 0-based position, shaped like `vscode.Position`. */
export interface Pos {
	readonly line: number;
	readonly character: number;
}

export interface SelectionOptions {
	/** Add `C<col>` markers so GitHub highlights the exact characters. */
	readonly includeColumns: boolean;
	/** Length of the given 0-based line, used when a selection ends at column 0 of the following line. */
	lineLength(line: number): number;
}

/**
 * `start`/`end` must already be ordered (as `vscode.Selection#start`/`#end` are).
 *
 * - An empty selection links to the cursor's line.
 * - A selection that ends at column 0 of a later line (the usual result of
 *   dragging across whole lines) does not include that empty trailing line.
 */
export function selectionToRange(start: Pos, end: Pos, options: SelectionOptions): LineRange {
	const isEmpty = start.line === end.line && start.character === end.character;
	if (isEmpty) {
		return { start: start.line + 1, end: end.line + 1 };
	}

	let endLine = end.line;
	let endCharacter = end.character;
	if (endLine > start.line && endCharacter === 0) {
		endLine -= 1;
		endCharacter = options.lineLength(endLine);
	}

	const range: LineRange = { start: start.line + 1, end: endLine + 1 };
	if (!options.includeColumns) {
		return range;
	}
	return { ...range, startColumn: start.character + 1, endColumn: endCharacter + 1 };
}
