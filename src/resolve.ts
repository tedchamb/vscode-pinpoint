/**
 * The core of the extension: work out which commit a link should point at and
 * whether the lines the user sees are actually what GitHub will show.
 */
import * as path from 'path';
import type * as vscode from 'vscode';
import type { API as GitAPI, Remote, Repository } from './git';
import { buildPermalink, type LineRange } from './link';
import { parseGitHubRemote, type GitHubRepo } from './remote';
import { selectionToRange } from './selection';

export interface ResolveOptions {
	/** Remote name to use, or empty string for automatic selection. */
	readonly remote: string;
	readonly includeColumns: boolean;
	readonly githubHosts: readonly string[];
}

interface ResolutionBase {
	readonly remote: string;
	readonly repository: Repository;
	readonly relativePath: string;
	readonly range: LineRange;
}

export type Resolution =
	/** The selected lines are identical to what GitHub shows at `sha`. */
	| (ResolutionBase & { readonly kind: 'exact'; readonly url: string; readonly sha: string })
	/**
	 * No commit on the remote contains the selected lines as they appear in the
	 * editor. `url` points at the closest pushed commit, `headPushed` tells
	 * whether HEAD itself is on the remote (i.e. the difference is uncommitted
	 * work) or not (unpushed commits).
	 */
	| (ResolutionBase & { readonly kind: 'stale'; readonly url: string; readonly sha: string; readonly headPushed: boolean })
	/** Nothing reachable from HEAD exists on the remote at all. */
	| (ResolutionBase & { readonly kind: 'unpushed' });

/** An error with a message that is meant to be shown to the user as-is. */
export class PinpointError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PinpointError';
	}
}

export async function resolvePermalink(
	git: GitAPI,
	document: vscode.TextDocument,
	selection: vscode.Selection,
	options: ResolveOptions,
): Promise<Resolution> {
	const repository = git.getRepository(document.uri);
	if (!repository) {
		throw new PinpointError('This file is not inside a Git repository that VS Code has opened.');
	}

	const relativePath = toRepositoryPath(repository, document.uri.fsPath);
	const range = selectionToRange(selection.start, selection.end, {
		includeColumns: options.includeColumns,
		lineLength: line => document.lineAt(line).text.length,
	});

	const headSha = await getHeadSha(repository);
	const { remote, github, headPushed } = await chooseRemote(repository, headSha, options);

	const candidates = headPushed ? [headSha] : await findPushedBaseCommits(repository, headSha, remote);
	if (candidates.length === 0) {
		return { kind: 'unpushed', remote, repository, relativePath, range };
	}
	const selectedText = documentLines(document, range);

	for (const sha of candidates) {
		if (await linesMatchAtCommit(repository, sha, document.uri.fsPath, range, selectedText)) {
			return {
				kind: 'exact',
				url: buildPermalink(github, sha, relativePath, range),
				sha,
				remote,
				repository,
				relativePath,
				range,
			};
		}
	}

	const sha = candidates[0];
	return {
		kind: 'stale',
		url: buildPermalink(github, sha, relativePath, range),
		sha,
		headPushed,
		remote,
		repository,
		relativePath,
		range,
	};
}

function toRepositoryPath(repository: Repository, fsPath: string): string {
	const relative = path.relative(repository.rootUri.fsPath, fsPath);
	if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
		throw new PinpointError('This file is not inside the Git repository VS Code associated it with.');
	}
	return relative.split(path.sep).join('/');
}

async function getHeadSha(repository: Repository): Promise<string> {
	try {
		return (await repository.getCommit('HEAD')).hash;
	} catch {
		throw new PinpointError('This repository has no commits yet.');
	}
}

interface RemoteChoice {
	readonly remote: string;
	readonly github: GitHubRepo;
	/** Whether HEAD is reachable from a branch on this remote. */
	readonly headPushed: boolean;
}

/**
 * Picks the remote to link to and finds out whether HEAD has been pushed to it.
 *
 * With `options.remote` empty the candidates are, in order: the upstream
 * remote of the current branch, `origin`, then every other GitHub remote. The
 * first one that already contains HEAD wins; if none does, the first one is
 * used and the caller falls back to an older commit.
 */
async function chooseRemote(repository: Repository, headSha: string, options: ResolveOptions): Promise<RemoteChoice> {
	const remotes = repository.state.remotes;
	if (remotes.length === 0) {
		throw new PinpointError('This repository has no Git remotes, so there is nothing on GitHub to link to.');
	}

	const parse = (remote: Remote): GitHubRepo | undefined => {
		const url = remote.fetchUrl ?? remote.pushUrl;
		return url ? parseGitHubRemote(url, options.githubHosts) : undefined;
	};

	let ordered: Remote[];
	if (options.remote) {
		const named = remotes.find(r => r.name === options.remote);
		if (!named) {
			throw new PinpointError(`Remote "${options.remote}" (from the pinpoint.remote setting) does not exist in this repository.`);
		}
		if (!parse(named)) {
			throw new PinpointError(`Remote "${options.remote}" does not point at GitHub (${named.fetchUrl ?? named.pushUrl ?? 'no URL'}). If it is GitHub Enterprise, add its hostname to the pinpoint.githubHosts setting.`);
		}
		ordered = [named];
	} else {
		const upstreamRemote = repository.state.HEAD?.upstream?.remote;
		const priority = (r: Remote) => (r.name === upstreamRemote ? 0 : r.name === 'origin' ? 1 : 2);
		ordered = [...remotes].sort((a, b) => priority(a) - priority(b)).filter(r => parse(r) !== undefined);
		if (ordered.length === 0) {
			const described = remotes.map(r => `${r.name} (${r.fetchUrl ?? r.pushUrl ?? 'no URL'})`).join(', ');
			throw new PinpointError(`None of this repository's remotes point at GitHub: ${described}. If one of them is GitHub Enterprise, add its hostname to the pinpoint.githubHosts setting.`);
		}
	}

	// With an explicit remote, a single matching tracking ref settles the question.
	const containingHead = await repository.getBranches({
		remote: true,
		contains: headSha,
		...(options.remote ? { pattern: `refs/remotes/${options.remote}/`, count: 1 } : {}),
	});
	for (const remote of ordered) {
		if (containingHead.some(ref => ref.remote === remote.name || ref.name?.startsWith(`${remote.name}/`))) {
			return { remote: remote.name, github: parse(remote)!, headPushed: true };
		}
	}
	return { remote: ordered[0].name, github: parse(ordered[0])!, headPushed: false };
}

/**
 * When HEAD is not on the remote, the best candidates are the merge base of
 * HEAD with the branch it tracks (what the unpushed work is built on) and the
 * tip of that branch. Without an upstream, the remote's default branch is tried.
 */
async function findPushedBaseCommits(repository: Repository, headSha: string, remote: string): Promise<string[]> {
	const upstream = repository.state.HEAD?.upstream;
	const baseNames: string[] = [];
	if (upstream && upstream.remote === remote) {
		baseNames.push(`${remote}/${upstream.name}`);
	}
	baseNames.push(`${remote}/HEAD`, `${remote}/main`, `${remote}/master`);

	for (const name of baseNames) {
		const tip = await repository.getBranch(name).then(b => b.commit, () => undefined);
		if (!tip) {
			continue;
		}
		const mergeBase = await repository.getMergeBase(headSha, tip).catch(() => undefined);
		return [...new Set([mergeBase, tip].filter((sha): sha is string => !!sha))];
	}
	return [];
}

function documentLines(document: vscode.TextDocument, range: LineRange): string[] {
	const lines: string[] = [];
	for (let line = range.start; line <= range.end; line++) {
		lines.push(document.lineAt(line - 1).text);
	}
	return lines;
}

async function linesMatchAtCommit(
	repository: Repository,
	sha: string,
	fsPath: string,
	range: LineRange,
	expected: readonly string[],
): Promise<boolean> {
	let content: string;
	try {
		content = await repository.show(sha, fsPath);
	} catch {
		return false; // the file does not exist at that commit
	}
	return matchesLines(content, range.start, expected);
}

/** Compare whole lines starting at a 1-based line without splitting the entire blob. */
export function matchesLines(content: string, startLine: number, expected: readonly string[]): boolean {
	const newline = /[\r\n]/g;
	// VS Code keeps a leading byte-order mark out of the document text.
	let start = content.charCodeAt(0) === 0xFEFF ? 1 : 0;
	for (let line = 1; line < startLine + expected.length; line++) {
		newline.lastIndex = start;
		const end = newline.test(content) ? newline.lastIndex - 1 : content.length;
		if (line >= startLine) {
			const text = expected[line - startLine];
			if (end - start !== text.length || !content.startsWith(text, start)) {
				return false;
			}
		}
		if (end === content.length) {
			return line === startLine + expected.length - 1;
		}
		start = end + (content.startsWith('\r\n', end) ? 2 : 1);
	}
	return true;
}
