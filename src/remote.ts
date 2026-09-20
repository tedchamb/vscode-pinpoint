/**
 * Parsing of Git remote URLs into GitHub coordinates.
 *
 * This module is intentionally free of any `vscode` imports so it can be unit
 * tested with plain Node.
 */

export interface GitHubRepo {
	/** Hostname to build links against, e.g. `github.com` or `github.example.com`. */
	readonly host: string;
	readonly owner: string;
	readonly repo: string;
}

/** `scheme://[user@]host[:port]/path` */
const URL_WITH_SCHEME = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i;
/** `[user@]host:path` (scp-like syntax used by SSH remotes) */
const SCP_LIKE = /^(?:[^@/]+@)?([^:/]+):(?!\/\/)(.+)$/;

/**
 * Splits a remote URL into its host and path. Returns `undefined` for local
 * paths and anything else that does not look like a remote URL.
 */
export function parseRemoteUrl(url: string): { host: string; path: string } | undefined {
	const trimmed = url.trim();
	const match = URL_WITH_SCHEME.exec(trimmed) ?? SCP_LIKE.exec(trimmed);
	if (!match) {
		return undefined;
	}
	return { host: normalizeHost(match[1]), path: match[2] };
}

/**
 * Maps the hostnames that appear in remote URLs onto the hostname used for
 * web links. Covers GitHub's SSH-over-HTTPS host and the common
 * `github.com-<account>` SSH config alias pattern.
 */
export function normalizeHost(host: string): string {
	const lower = host.toLowerCase();
	if (lower === 'ssh.github.com' || /^github\.com[-_.]/.test(lower)) {
		return 'github.com';
	}
	return lower;
}

export function isGitHubHost(host: string, extraHosts: readonly string[] = []): boolean {
	const lower = host.toLowerCase();
	if (lower === 'github.com' || lower.endsWith('.github.com') || lower.endsWith('.ghe.com')) {
		return true;
	}
	return extraHosts.some(h => h.trim().toLowerCase() === lower);
}

/**
 * Parses a remote URL into GitHub coordinates. Returns `undefined` when the
 * URL is not a GitHub remote (unknown host, or not an `owner/repo` path).
 */
export function parseGitHubRemote(url: string, extraHosts: readonly string[] = []): GitHubRepo | undefined {
	const parsed = parseRemoteUrl(url);
	if (!parsed || !isGitHubHost(parsed.host, extraHosts)) {
		return undefined;
	}
	const segments = parsed.path
		.replace(/\/+$/, '')
		.replace(/\.git$/i, '')
		.split('/')
		.filter(s => s.length > 0);
	if (segments.length !== 2) {
		return undefined;
	}
	const [owner, repo] = segments;
	return { host: parsed.host, owner, repo };
}
