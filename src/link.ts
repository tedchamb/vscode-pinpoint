/**
 * Building GitHub permalink URLs. No `vscode` imports so it can be unit
 * tested with plain Node.
 */
import type { GitHubRepo } from './remote';

/** A 1-based, inclusive line range with optional 1-based columns. */
export interface LineRange {
	readonly start: number;
	readonly end: number;
	/** 1-based column of the first selected character. */
	readonly startColumn?: number;
	/** 1-based column just past the last selected character (GitHub treats the end column as exclusive). */
	readonly endColumn?: number;
}

/**
 * Formats the `#L…` fragment the way GitHub expects:
 * `L10`, `L10-L12`, or `L10C5-L12C20` when columns are present.
 */
export function formatAnchor(range: LineRange): string {
	const hasColumns = range.startColumn !== undefined && range.endColumn !== undefined;
	if (hasColumns) {
		return `L${range.start}C${range.startColumn}-L${range.end}C${range.endColumn}`;
	}
	return range.start === range.end ? `L${range.start}` : `L${range.start}-L${range.end}`;
}

/** Percent-encodes a repository-relative path one segment at a time, keeping the slashes. */
export function encodePath(relativePath: string): string {
	return relativePath
		.split('/')
		.map(segment => encodeURIComponent(segment))
		.join('/');
}

export function buildPermalink(repo: GitHubRepo, sha: string, relativePath: string, range: LineRange): string {
	return `https://${repo.host}/${repo.owner}/${repo.repo}/blob/${sha}/${encodePath(relativePath)}#${formatAnchor(range)}`;
}
