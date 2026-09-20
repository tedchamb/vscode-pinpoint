import * as vscode from 'vscode';
import type { API as GitAPI, GitExtension } from './git';
import { PinpointError, resolvePermalink, type Resolution, type ResolveOptions } from './resolve';

type Action = 'copy' | 'open';

/** Exposed from `activate()` so the integration tests can inspect resolutions directly. */
export interface PinpointApi {
	resolve(document: vscode.TextDocument, selection: vscode.Selection): Promise<Resolution>;
}

export function activate(context: vscode.ExtensionContext): PinpointApi {
	context.subscriptions.push(
		vscode.commands.registerCommand('pinpoint.copyLink', () => runLinkCommand('copy')),
		vscode.commands.registerCommand('pinpoint.openLink', () => runLinkCommand('open')),
	);

	return {
		resolve: async (document, selection) => resolvePermalink(await getGit(), document, selection, readOptions(document.uri)),
	};
}

export function deactivate(): void {
	// nothing to clean up
}

async function getGit(): Promise<GitAPI> {
	const extension = vscode.extensions.getExtension<GitExtension>('vscode.git');
	if (!extension) {
		throw new PinpointError('The built-in Git extension is not available.');
	}
	const exports = extension.isActive ? extension.exports : await extension.activate();
	if (!exports.enabled) {
		throw new PinpointError('The built-in Git extension is disabled (see the git.enabled setting).');
	}
	const git = exports.getAPI(1);
	if (git.state !== 'initialized') {
		await new Promise<void>(resolve => {
			const timer = setTimeout(finish, 10_000);
			const listener = git.onDidChangeState(state => state === 'initialized' && finish());
			function finish() {
				clearTimeout(timer);
				listener.dispose();
				resolve();
			}
		});
	}
	return git;
}

function readOptions(scope: vscode.Uri): ResolveOptions {
	const config = vscode.workspace.getConfiguration('pinpoint', scope);
	return {
		remote: config.get<string>('remote', '').trim(),
		includeColumns: config.get<boolean>('includeColumns', false),
		githubHosts: config.get<string[]>('githubHosts', []),
	};
}

async function runLinkCommand(action: Action): Promise<void> {
	const editor = vscode.window.activeTextEditor;
	if (!editor) {
		void vscode.window.showErrorMessage('Pinpoint: open a file in an editor first.');
		return;
	}

	try {
		const git = await getGit();
		const options = readOptions(editor.document.uri);
		const resolve = () => resolvePermalink(git, editor.document, editor.selection, options);
		const url = await confirmUrl(await resolve(), action, resolve);
		if (url) {
			await deliver(url, action);
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		void vscode.window.showErrorMessage(`Pinpoint: ${message}`);
	}
}

async function deliver(url: string, action: Action): Promise<void> {
	if (action === 'copy') {
		await vscode.env.clipboard.writeText(url);
		vscode.window.setStatusBarMessage('$(link) GitHub link copied to clipboard', 4000);
	} else {
		await vscode.env.openExternal(vscode.Uri.parse(url, true));
	}
}

/**
 * Returns the URL to use, after asking the user what to do when the selected
 * lines are not what GitHub would show. Returns `undefined` when cancelled.
 */
async function confirmUrl(result: Resolution, action: Action, retry: () => Promise<Resolution>): Promise<string | undefined> {
	if (result.kind === 'exact') {
		return result.url;
	}

	const anyway = action === 'copy' ? 'Copy Anyway' : 'Open Anyway';
	const push = 'Push and Retry';

	if (result.kind === 'unpushed') {
		const choice = await vscode.window.showWarningMessage(
			`Nothing from this branch has been pushed to "${result.remote}" yet, so there is nothing on GitHub to link to.`,
			{ modal: true, detail: 'Push the branch first, then try again.' },
			push,
		);
		return choice === push ? afterPush(result, action, retry) : undefined;
	}

	const short = result.sha.slice(0, 7);
	if (result.headPushed) {
		const choice = await vscode.window.showWarningMessage(
			'The selected lines have uncommitted changes.',
			{
				modal: true,
				detail: `The link points at commit ${short}, the latest one on "${result.remote}", where these lines look different. Commit and push to link to the current version.`,
			},
			anyway,
		);
		return choice === anyway ? result.url : undefined;
	}

	const choice = await vscode.window.showWarningMessage(
		'The selected lines have not been pushed to GitHub yet.',
		{
			modal: true,
			detail: `The nearest commit on "${result.remote}" is ${short}, where these lines look different. Push the branch to link to the current version, or link to ${short} anyway.`,
		},
		push,
		anyway,
	);
	if (choice === push) {
		return afterPush(result, action, retry);
	}
	return choice === anyway ? result.url : undefined;
}

async function afterPush(result: Resolution, action: Action, retry: () => Promise<Resolution>): Promise<string | undefined> {
	await vscode.commands.executeCommand('git.push', result.repository.rootUri);
	const pushed = await retry();
	if (pushed.kind === 'exact') {
		return pushed.url;
	}
	if (pushed.kind === 'stale') {
		const anyway = action === 'copy' ? 'Copy Anyway' : 'Open Anyway';
		const choice = await vscode.window.showWarningMessage(
			'The selected lines still are not on GitHub after pushing.',
			{ modal: true, detail: 'They may have uncommitted changes, or the push may not have completed.' },
			anyway,
		);
		return choice === anyway ? pushed.url : undefined;
	}
	void vscode.window.showErrorMessage('Pinpoint: the push does not seem to have reached GitHub. Check the Git output for errors and try again.');
	return undefined;
}
